-- =====================================================================
-- QOLDIQ QAYTIB QOLISH XATOSINI TUZATISH
-- Muammo: tovar sotilib qoldig'i minimumdan tushganda (yoki 0 bo'lganda)
-- "mahsulot_kamaydi" trigger do'kon bildirishnomasini yozmoqchi bo'ladi.
-- Trigger xato bersa, qoldiq yangilanishi ham bekor bo'ladi va bir necha
-- soniyadan keyin eski qoldiq ilovaga qaytib keladi.
-- Yechim: bildirishnoma yozilmasa ham qoldiq albatta saqlanadi.
--
-- Qayerda ishlatiladi: har bir Supabase loyihasida (asosiy loyiha va
-- do'konlarning alohida loyihalari) bir martadan:
-- Supabase -> SQL Editor -> New query -> shu faylni qo'ying -> Run.
-- Qayta ishga tushirsa ham xato bermaydi.
-- =====================================================================
create or replace function public.kam_qoldiq_bildirishnomasi()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.holat in ('low', 'out') and new.holat is distinct from old.holat then
    begin
      update public.dokonlar
         set bildirishnomalar = coalesce(bildirishnomalar, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
               'id', (extract(epoch from clock_timestamp()) * 1000)::bigint,
               'turi', 'warning',
               'sarlavha', 'Omborda mahsulot kamaydi',
               'matn', new.nomi || ' — ' || new.qoldiq || ' dona qoldi (minimum: ' || new.min_qoldiq || ')',
               'oqilgan', false,
               'yaratilgan_at', now(),
               'malumot', '{}'::jsonb))
       where id = new.dokon_id;
    exception when others then
      -- Bildirishnoma yozilmasa ham mahsulot qoldig'i saqlanishi shart.
      raise warning 'kam_qoldiq_bildirishnomasi: %', sqlerrm;
    end;
  end if;
  return new;
end $$;

drop trigger if exists mahsulot_kamaydi on public.mahsulotlar;
create trigger mahsulot_kamaydi after update of qoldiq on public.mahsulotlar
  for each row execute function public.kam_qoldiq_bildirishnomasi();
