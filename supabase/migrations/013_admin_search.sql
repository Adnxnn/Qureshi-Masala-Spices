-- ============================================
-- Admin search: find orders by the short order number shown everywhere
-- (the first characters of the order id, e.g. "3F2A9C1B").
-- Runs with the caller's rights, so only admins (via RLS) see results.
-- Run this once in the Supabase SQL Editor.
-- ============================================

create or replace function public.admin_search_orders_by_id(p_prefix text)
returns setof public.orders
language sql
stable
security invoker
set search_path = public
as $$
  select *
  from public.orders
  where public.is_admin_user()
    and id::text like lower(p_prefix) || '%'
  order by created_at desc
  limit 10;
$$;

revoke all on function public.admin_search_orders_by_id(text) from public, anon;
grant execute on function public.admin_search_orders_by_id(text) to authenticated;
