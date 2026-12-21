-- FAQAT O'QISH: bazada hech narsani o'zgartirmaydi. Supabase -> SQL Editor -> shu matnni qo'ying -> Run.
-- Natijadagi bitta katakni (tahlil) to'liq nusxalab yuboring.
select jsonb_pretty(jsonb_build_object(
 'rls', (select jsonb_object_agg(c.relname, c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
 'policies', (select jsonb_object_agg(tablename, p) from (select tablename, jsonb_agg(policyname || ':' || cmd || ':' || array_to_string(roles, ',')) p from pg_policies where schemaname = 'public' group by tablename) x),
 'realtime', (select jsonb_agg(tablename) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'),
 'triggers', (select jsonb_object_agg(t, tr) from (select event_object_table t, jsonb_agg(distinct trigger_name) tr from information_schema.triggers where trigger_schema = 'public' group by 1) y),
 'id_defaults', (select jsonb_object_agg(table_name, coalesce(column_default, 'identity:' || is_identity)) from information_schema.columns
                 where table_schema = 'public' and column_name = 'id'
                   and table_name in ('buyurtmalar','dokonlar','mahsulotlar','mijozlar','moliya','qoralamalar','sotuvlar','taminot_kirimlari','taminotchilar','ustalar','xodimlar')),
 'uniq_dokon_ilova', (select jsonb_agg(indexname) from pg_indexes where schemaname = 'public' and indexdef ilike '%(dokon_id, ilova_id)%'),
 'grants_anon', (select jsonb_object_agg(table_name, privs) from (select table_name, string_agg(distinct privilege_type, ',') privs from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' group by 1) g),
 'views', (select jsonb_agg(table_name) from information_schema.views where table_schema = 'public'),
 'counts', (select jsonb_agg(jsonb_build_object('t', t, 'dokon', left(d, 8), 'n', n)) from (
    select 'buyurtmalar' t, dokon_id::text d, count(*) n from public.buyurtmalar group by 2 union all
    select 'mahsulotlar', dokon_id::text, count(*) from public.mahsulotlar group by 2 union all
    select 'mijozlar', dokon_id::text, count(*) from public.mijozlar group by 2 union all
    select 'moliya', dokon_id::text, count(*) from public.moliya group by 2 union all
    select 'qoralamalar', dokon_id::text, count(*) from public.qoralamalar group by 2 union all
    select 'sotuvlar', dokon_id::text, count(*) from public.sotuvlar group by 2 union all
    select 'taminot_kirimlari', dokon_id::text, count(*) from public.taminot_kirimlari group by 2 union all
    select 'taminotchilar', dokon_id::text, count(*) from public.taminotchilar group by 2 union all
    select 'ustalar', dokon_id::text, count(*) from public.ustalar group by 2 union all
    select 'xodimlar', dokon_id::text, count(*) from public.xodimlar group by 2) c),
 'last_write', (select jsonb_object_agg(t, m) from (
    select 'mahsulotlar' t, max(yangilangan_at) m from public.mahsulotlar union all
    select 'mijozlar', max(yangilangan_at) from public.mijozlar union all
    select 'sotuvlar', max(sana) from public.sotuvlar union all
    select 'moliya', max(yaratilgan_at) from public.moliya union all
    select 'buyurtmalar', max(yangilangan_at) from public.buyurtmalar union all
    select 'qoralamalar', max(yangilangan_at) from public.qoralamalar union all
    select 'taminot_kirimlari', max(yaratilgan_at) from public.taminot_kirimlari union all
    select 'taminotchilar', max(yangilangan_at) from public.taminotchilar union all
    select 'xodimlar', max(yangilangan_at) from public.xodimlar union all
    select 'ustalar', max(yangilangan_at) from public.ustalar) l),
 'dokonlar', (select jsonb_agg(jsonb_build_object('id', left(id::text, 8), 'nomi', nomi, 'asosiy', asosiy, 'oxirgi_faollik', oxirgi_faollik)) from public.dokonlar),
 'loyihalar', (select jsonb_agg(jsonb_build_object('dokon', left(dokon_id::text, 8), 'holat', holat, 'jadvallar', jadvallar_ornatildi, 'xato', xato)) from public.mijoz_loyihalari)
)) as tahlil;
