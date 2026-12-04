-- ============================================
-- Prepaid (Cashfree) payments.
-- - orders get payment fields and an 'awaiting_payment' status
-- - store_settings gets an online_payments_enabled switch (off by default)
-- - place_order can create orders directly in 'awaiting_payment'
-- - unpaid orders past their expiry are released every 5 minutes
--   (stock returned, promo code freed, order cancelled)
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- 1. Order payment fields -------------------------------------------------
alter table public.orders
  add column if not exists payment_status     text not null default 'not_required',
  add column if not exists payment_provider   text,
  add column if not exists cf_payment_id      text,
  add column if not exists payment_amount     numeric,
  add column if not exists payment_session_id text,
  add column if not exists payment_expires_at timestamptz,
  add column if not exists paid_at            timestamptz,
  add column if not exists refunded_at        timestamptz,
  add column if not exists promo_usage_id     uuid;

alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in (
    'not_required', 'awaiting', 'paid', 'failed', 'expired', 'refund_pending', 'refunded'
  ));

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in (
    'awaiting_payment', 'pending', 'confirmed', 'packed', 'shipped', 'in_transit',
    'dispatched', 'delivered', 'cancelled'
  ));

create index if not exists orders_awaiting_payment_idx
  on public.orders (payment_expires_at)
  where status = 'awaiting_payment';

-- 2. Store switch ------------------------------------------------------------
alter table public.store_settings
  add column if not exists online_payments_enabled boolean not null default false;

-- 3. place_order with an initial status ---------------------------------------
-- New signature adds p_status (default 'pending'), so existing callers keep working.
drop function if exists public.place_order(
  uuid, text, text, text, text, text, text, text, numeric, jsonb
);

create or replace function public.place_order(
  p_user_id           uuid,
  p_customer_name     text,
  p_customer_phone    text,
  p_customer_email    text,
  p_customer_address  text,
  p_customer_city     text,
  p_customer_pincode  text,
  p_notes             text,
  p_total_amount      numeric,
  p_items             jsonb,
  p_status            text default 'pending'
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order   public.orders;
  v_item    jsonb;
  v_updated integer;
begin
  if jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER: an order must contain at least one item';
  end if;

  if p_status not in ('pending', 'awaiting_payment') then
    raise exception 'INVALID_STATUS: %', p_status;
  end if;

  insert into public.orders (
    user_id, customer_name, customer_phone, customer_email,
    customer_address, customer_city, customer_pincode, notes,
    total_amount, status, payment_status
  ) values (
    p_user_id, p_customer_name, p_customer_phone, p_customer_email,
    p_customer_address, p_customer_city, p_customer_pincode, p_notes,
    p_total_amount, p_status,
    case when p_status = 'awaiting_payment' then 'awaiting' else 'not_required' end
  )
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    update public.products
    set stock_qty = stock_qty - (v_item->>'quantity')::integer
    where id = (v_item->>'product_id')::uuid
      and stock_qty >= (v_item->>'quantity')::integer;

    get diagnostics v_updated = row_count;

    if v_updated = 0 then
      raise exception 'INSUFFICIENT_STOCK: not enough stock for %', v_item->>'product_name';
    end if;

    insert into public.order_items (
      order_id, product_id, product_name, variant_weight_grams, quantity, unit_price
    ) values (
      v_order.id,
      (v_item->>'product_id')::uuid,
      v_item->>'product_name',
      (v_item->>'variant_weight_grams')::integer,
      (v_item->>'quantity')::integer,
      (v_item->>'unit_price')::numeric
    );
  end loop;

  return v_order;
end;
$$;

revoke all on function public.place_order(
  uuid, text, text, text, text, text, text, text, numeric, jsonb, text
) from public, anon, authenticated;
grant execute on function public.place_order(
  uuid, text, text, text, text, text, text, text, numeric, jsonb, text
) to service_role;

-- 4. Release an unpaid order (stock + promo back, order cancelled) -------------
create or replace function public.release_unpaid_order(
  p_order_id uuid,
  p_payment_status text default 'expired'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  update public.orders
  set status = 'cancelled',
      payment_status = p_payment_status,
      payment_session_id = null
  where id = p_order_id
    and status = 'awaiting_payment'
  returning * into v_order;

  if not found then
    return false;
  end if;

  update public.products p
  set stock_qty = p.stock_qty + items.qty
  from (
    select product_id, sum(quantity)::integer as qty
    from public.order_items
    where order_id = p_order_id
    group by product_id
  ) items
  where p.id = items.product_id;

  if v_order.promo_usage_id is not null then
    perform public.release_promo_code_redemption(v_order.promo_usage_id);
  end if;

  return true;
end;
$$;

revoke all on function public.release_unpaid_order(uuid, text) from public, anon, authenticated;
grant execute on function public.release_unpaid_order(uuid, text) to service_role;

-- 5. Sweep expired unpaid orders ------------------------------------------------
-- A 5 minute grace period after the Cashfree order expiry covers late webhooks.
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

create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'release-expired-unpaid-orders';
select cron.schedule(
  'release-expired-unpaid-orders',
  '*/5 * * * *',
  $$select public.release_expired_unpaid_orders()$$
);
