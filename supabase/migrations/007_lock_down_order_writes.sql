-- ============================================
-- Lock down order writes.
-- Checkout runs through the service-role client calling place_order(),
-- so anonymous/authenticated users never need to insert into orders or
-- order_items directly, or to call place_order() themselves (it trusts
-- caller-supplied prices and totals).
-- Run this once in the Supabase SQL Editor.
-- ============================================

drop policy if exists "Anyone can place an order" on public.orders;
drop policy if exists "Anyone can insert order items" on public.order_items;

revoke execute on function public.place_order(
  uuid, text, text, text, text, text, text, text, numeric, jsonb
) from anon, authenticated;

grant execute on function public.place_order(
  uuid, text, text, text, text, text, text, text, numeric, jsonb
) to service_role;
