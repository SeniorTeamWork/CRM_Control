-- =====================================================================
-- 1 QURILMA REJIMI + SUPER ADMIN PAROL ESLATMASI
-- Qayta ishga tushirsa ham xato bermaydi. Ma'lumotlarga tegmaydi.
-- =====================================================================

-- A) HAR BIR DO'KON LOYIHASIDA (asosiy loyiha va Suzangaron kabi har bir do'kon loyihasi):
--    xodimning hozir qaysi qurilmada kirgani (1 qurilma rejimi shu bilan tekshiriladi).
alter table public.xodimlar add column if not exists faol_sessiya text;

-- B) FAQAT ASOSIY LOYIHADA (SeniorTeamWork's Project):
--    Super Admin do'kon xodimlariga bergan parollar. Sayt kaliti (anon) bilan o'qib/yozib bo'lmaydi —
--    faqat Edge Function (smooth-task) Super Admin tokeni bilan ishlaydi.
create table if not exists public.dokon_parollari (
  dokon_id uuid not null references public.dokonlar(id) on delete cascade,
  xodim text not null,              -- 'director' yoki xodimning ilova_id si
  login text,
  parol text not null,
  yangilangan_at timestamptz not null default now(),
  primary key (dokon_id, xodim)
);
alter table public.dokon_parollari enable row level security;
revoke all on public.dokon_parollari from anon, authenticated;
