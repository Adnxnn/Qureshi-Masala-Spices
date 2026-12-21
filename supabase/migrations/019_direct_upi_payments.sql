-- ============================================
-- Direct UPI payments (replaces Cashfree).
-- - orders.payment_reference stores the UTR the customer enters
-- - a UTR can be used for one order only
-- - new payment_status 'verifying': customer says they paid, owner checks
-- - unpaid-order sweep no longer cancels orders that are being verified
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- 1. UTR column ---------------------------------------------------------------
alter table public.orders
  add column if not exists payment_reference text;

create unique index if not exists orders_payment_reference_key
  on public.orders (payment_reference)
  where payment_reference is not null;

-- 2. 'verifying' payment status -------------------------------------------------
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in (
    'not_required', 'awaiting', 'verifying', 'paid', 'failed', 'expired', 'refund_pending', 'refunded'
  ));

-- 3. Sweep: keep orders the owner still has to check -----------------------------
create or replace function public.release_expired_unpaid_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.orders
    where status = 'awaiting_payment'
      and payment_status <> 'verifying'
      and coalesce(payment_expires_at, created_at + interval '30 minutes')
          < now() - interval '5 minutes'
  loop
    if public.release_unpaid_order(v_id, 'expired') then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.release_expired_unpaid_orders() from public, anon, authenticated;
grant execute on function public.release_expired_unpaid_orders() to service_role;
