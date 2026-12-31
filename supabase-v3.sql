-- =====================================================================
-- مسابقة غريب القرآن — التحديث الثالث: فتح وإغلاق «وضع الجهاز الواحد (للباص)»
-- الصقه في SQL Editor ← New query ← Run  (مرة واحدة، بعد supabase-v2.sql)
-- آمن إذا شُغّل أكثر من مرة، ولا يحذف أي بيانات.
-- =====================================================================

alter table public.quiz_settings add column if not exists bus_open boolean not null default true;

-- حالة المسابقة ووضع الباص ومجموعات الأسئلة المتاحة
create or replace function public.quiz_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'open', (select open from quiz_settings where id = 1),
    'bus_open', (select bus_open from quiz_settings where id = 1),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'count', jsonb_array_length(questions)) order by sort, id)
                        from quiz_sets where active and jsonb_array_length(questions) > 0), '[]'))
$$;

create or replace function public.quiz_admin_login(p_pass text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then perform pg_sleep(0.6); return null; end if;
  return (select jsonb_build_object('open', open, 'bus_open', bus_open) from quiz_settings where id = 1);
end $$;

create or replace function public.quiz_admin_set_bus(p_pass text, p_open boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not quiz_is_admin(p_pass) then raise exception 'not admin'; end if;
  update quiz_settings set bus_open = p_open where id = 1;
  return p_open;
end $$;

grant execute on function public.quiz_info() to anon, authenticated;
grant execute on function public.quiz_admin_login(text) to anon, authenticated;
grant execute on function public.quiz_admin_set_bus(text, boolean) to anon, authenticated;
