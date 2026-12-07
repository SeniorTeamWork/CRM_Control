-- =====================================================================
-- FILIALLAR (bitta egasining bir nechta do'koni)
-- Qayerda ishlatiladi: faqat ASOSIY (markaziy) Supabase loyihasida, bir marta:
-- Supabase -> SQL Editor -> New query -> shu faylni qo'ying -> Run.
-- Qayta ishga tushirsa ham xato bermaydi.
--
-- Har bir filial — alohida do'kon (o'z Supabase loyihasi, o'z ma'lumotlari).
-- Bu jadval faqat "qaysi do'kon qaysi bosh do'konning filiali" ekanini yozadi.
-- Filialni direktor saytdan yaratadi (Sozlamalar -> Filiallar); yozishni faqat
-- Edge Function bajaradi (direktor paroli tekshirilgandan keyin).
-- =====================================================================
create table if not exists public.filiallar (
  filial_id      uuid primary key references public.dokonlar(id) on delete cascade,
  ota_id         uuid not null references public.dokonlar(id) on delete cascade,
  yaratilgan_at  timestamptz not null default now(),
  check (filial_id <> ota_id)
);
create index if not exists filiallar_ota_idx on public.filiallar (ota_id);
alter table public.filiallar enable row level security;
revoke all on public.filiallar from anon, authenticated;

-- Do'kon (bosh do'kon yoki filial) o'z guruhidagi barcha do'konlarni ko'radi.
-- Faqat to'g'ri taklif kodi bilan: begona do'kon ro'yxatni ko'ra olmaydi.
create or replace function public.dokon_filiallari(p_dokon uuid, p_taklif uuid)
returns table (
  id uuid, nomi text, taklif_kodi uuid, turi text, telefon text,
  holat text, supabase_url text, publishable_key text, yaratilgan_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  with men as (
    select d.id from public.dokonlar d where d.id = p_dokon and d.taklif_kodi = p_taklif
  ),
  ildiz as (
    select coalesce(
      (select f.ota_id from public.filiallar f where f.filial_id = (select id from men)),
      (select id from men)
    ) as id
  )
  select d.id, d.nomi, d.taklif_kodi,
         case when d.id = (select id from ildiz) then 'bosh' else 'filial' end as turi,
         d.telefon, m.holat, m.supabase_url, m.publishable_key, d.yaratilgan_at
  from public.dokonlar d
  left join public.mijoz_loyihalari m on m.dokon_id = d.id
  where (select id from men) is not null
    and (d.id = (select id from ildiz)
         or d.id in (select f.filial_id from public.filiallar f where f.ota_id = (select id from ildiz)))
  order by (d.id = (select id from ildiz)) desc, d.yaratilgan_at;
$$;

revoke all on function public.dokon_filiallari(uuid, uuid) from public;
grant execute on function public.dokon_filiallari(uuid, uuid) to anon, authenticated;
