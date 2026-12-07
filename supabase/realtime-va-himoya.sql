-- =====================================================================
-- REALTIME + XAVFSIZLIK TUZATISHI
-- Qayerda ishlatiladi: 1) asosiy loyiha (SeniorTeamWork's Project)
--                      2) har bir do'konning o'z loyihasi (masalan, Suzangaron)
-- Supabase -> SQL Editor -> shu faylni to'liq qo'ying -> Run.
-- Qayta ishga tushirsa ham xato bermaydi. Ma'lumotlarga tegmaydi.
-- =====================================================================
begin;

-- 1. Realtime nashri bo'lmasa yaratiladi.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- 2. Sayt kuzatadigan jadvallar realtime'ga qo'shiladi: bir kassadagi o'zgarish
--    boshqa kompyuterlarga 20 soniya kutmasdan, darhol yetib boradi.
-- 3. Ochiq (anon) kalitdan keraksiz xavfli huquqlar olinadi:
--    TRUNCATE (jadvalni butunlay tozalash — RLS buni to'xtatmaydi), TRIGGER, REFERENCES.
--    Sayt faqat SELECT/INSERT/UPDATE/DELETE ishlatadi, ular joyida qoladi.
do $$
declare t text;
begin
  foreach t in array array['dokonlar', 'mahsulotlar', 'mijozlar', 'sotuvlar', 'buyurtmalar', 'qoralamalar',
                           'moliya', 'taminotchilar', 'taminot_kirimlari', 'xodimlar', 'ustalar'] loop
    continue when to_regclass('public.' || t) is null;
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- 4. Qolgan barcha jadval va ko'rinishlardan ham TRUNCATE/TRIGGER/REFERENCES olinadi.
do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

commit;

-- Tekshirish: realtime'dagi jadvallar va anon huquqlari.
select
  (select string_agg(tablename, ', ' order by tablename) from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public') as realtime_jadvallar,
  (select count(*) from information_schema.role_table_grants
    where grantee = 'anon' and table_schema = 'public' and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')) as qolgan_xavfli_huquqlar;
