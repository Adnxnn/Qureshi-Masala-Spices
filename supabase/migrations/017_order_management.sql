-- ============================================
-- Order management:
-- - readable order numbers (QMS-1001, …), existing orders numbered by date
-- - admin notes, cancellation reason, stock-restored marker
-- - admin_cancel_order: cancel + return stock + give back offer uses (once)
-- - admin_update_order_item: change quantities on unpaid, unpacked orders
-- - order_returns: return / exchange requests
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- 1. Order numbers ----------------------------------------------------------------
create sequence if not exists public.order_number_seq start 1001;

alter table public.orders
  add column if not exists order_number      bigint,
  add column if not exists admin_notes       text,
  add column if not exists cancel_reason     text,
  add column if not exists stock_restored_at timestamptz,
  add column if not exists edited_at         timestamptz;

-- Number existing orders oldest first
with numbered as (
  select id, row_number() over (order by created_at, id) as n
  from public.orders
  where order_number is null
)
update public.orders o
set order_number = (select coalesce(max(order_number), 1000) from public.orders where order_number is not null) + numbered.n
from numbered
where o.id = numbered.id;

select setval('public.order_number_seq', greatest((select coalesce(max(order_number), 1000) from public.orders), 1000));

alter table public.orders alter column order_number set default nextval('public.order_number_seq');
alter table public.orders alter column order_number set not null;
create unique index if not exists orders_order_number_key on public.orders (order_number);

-- Orders already cancelled before this change never had stock returned
-- by an admin cancel; mark expired unpaid ones (which did) as restored.
update public.orders set stock_restored_at = coalesce(stock_restored_at, now())
where status = 'cancelled' and payment_status = 'expired';

-- 2. Cancel with stock and offer return (runs once per order) ------------------------
create or replace function public.admin_cancel_order(p_order_id uuid, p_reason text default null)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if v_order.status in ('shipped', 'in_transit', 'dispatched', 'delivered') then
    raise exception 'ORDER_ALREADY_SHIPPED: use a return instead';
  end if;

  if v_order.stock_restored_at is null and v_order.status <> 'cancelled' then
    perform public.restock_order_items(p_order_id);
    perform public.release_promotions(p_order_id);
    if v_order.promo_usage_id is not null then
      perform public.release_promo_code_redemption(v_order.promo_usage_id);
    end if;
  end if;

  update public.orders
  set status = 'cancelled',
      cancel_reason = coalesce(nullif(trim(p_reason), ''), cancel_reason),
      stock_restored_at = coalesce(stock_restored_at, now()),
      payment_session_id = null
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.admin_cancel_order(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_cancel_order(uuid, text) to service_role;

-- Expired unpaid orders also count as restored.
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
      payment_session_id = null,
      stock_restored_at = now()
  where id = p_order_id
    and status = 'awaiting_payment'
  returning * into v_order;

  if not found then
    return false;
  end if;

  perform public.restock_order_items(p_order_id);
  perform public.release_promotions(p_order_id);

  if v_order.promo_usage_id is not null then
    perform public.release_promo_code_redemption(v_order.promo_usage_id);
  end if;

  return true;
end;
$$;

revoke all on function public.release_unpaid_order(uuid, text) from public, anon, authenticated;
grant execute on function public.release_unpaid_order(uuid, text) to service_role;

-- 3. Edit item quantities (unpaid orders not yet packed) ----------------------------
create or replace function public.admin_update_order_item(p_order_item_id uuid, p_quantity integer)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item     public.order_items;
  v_order    public.orders;
  v_diff     integer;
  v_mode     text;
  v_variants jsonb;
  v_index    integer;
  v_stock    integer;
  v_lines    integer;
begin
  select * into v_item from public.order_items where id = p_order_item_id for update;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;

  select * into v_order from public.orders where id = v_item.order_id for update;
  if v_order.status not in ('pending', 'confirmed') or coalesce(v_order.payment_status, 'not_required') <> 'not_required' then
    raise exception 'ORDER_NOT_EDITABLE: only unpaid orders that are not packed yet can be changed';
  end if;
  if p_quantity < 0 or p_quantity > 1000 then raise exception 'INVALID_QUANTITY'; end if;

  if p_quantity = 0 then
    select count(*) into v_lines from public.order_items where order_id = v_order.id;
    if v_lines <= 1 then raise exception 'LAST_ITEM: cancel the order instead'; end if;
  end if;

  v_diff := p_quantity - v_item.quantity;   -- positive = needs more stock

  select stock_mode, variants into v_mode, v_variants from public.products where id = v_item.product_id for update;
  if v_mode = 'per_variant' then
    select (e.ord - 1)::integer into v_index
    from jsonb_array_elements(v_variants) with ordinality as e(v, ord)
    where (e.v->>'weight_grams')::integer = v_item.variant_weight_grams limit 1;
    v_stock := coalesce((v_variants -> v_index ->> 'stock_qty')::integer, 0);
    if v_index is null or v_stock < v_diff then raise exception 'INSUFFICIENT_STOCK'; end if;
    update public.products
    set variants = jsonb_set(variants, array[v_index::text, 'stock_qty'], to_jsonb(v_stock - v_diff)),
        stock_qty = greatest(stock_qty - v_diff, 0)
    where id = v_item.product_id;
  else
    update public.products set stock_qty = stock_qty - v_diff
    where id = v_item.product_id and stock_qty >= v_diff;
    if not found then raise exception 'INSUFFICIENT_STOCK'; end if;
  end if;

  if p_quantity = 0 then
    delete from public.order_items where id = p_order_item_id;
  else
    update public.order_items set quantity = p_quantity where id = p_order_item_id;
  end if;

  update public.orders o
  set subtotal_amount = s.subtotal,
      total_amount = greatest(s.subtotal - coalesce(o.discount_amount, 0), 0),
      edited_at = now()
  from (select sum(unit_price * quantity) as subtotal from public.order_items where order_id = v_order.id) s
  where o.id = v_order.id
  returning o.* into v_order;

  return v_order;
end;
$$;

revoke all on function public.admin_update_order_item(uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_update_order_item(uuid, integer) to service_role;

-- 4. Returns and exchanges ------------------------------------------------------------
create table if not exists public.order_returns (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders(id) on delete cascade,
  user_id       uuid,
  type          text not null check (type in ('return', 'exchange')),
  items         jsonb not null default '[]'::jsonb,   -- [{ order_item_id, product_name, variant_weight_grams, quantity, unit_price }]
  reason        text not null check (char_length(reason) between 3 and 1000),
  status        text not null default 'requested'
                check (status in ('requested', 'approved', 'rejected', 'received', 'refunded', 'completed')),
  refund_amount numeric,
  refund_status text,
  restocked_at  timestamptz,
  admin_notes   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists order_returns_order_idx on public.order_returns (order_id);

alter table public.order_returns enable row level security;
drop policy if exists "Customers read own returns" on public.order_returns;
create policy "Customers read own returns" on public.order_returns
  for select using (auth.uid() = user_id or public.is_admin_user());
revoke insert, update, delete on public.order_returns from anon, authenticated;

-- Put returned packs back into stock (once).
create or replace function public.restock_return(p_return_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_return   public.order_returns;
  v_item     jsonb;
  v_product  uuid;
  v_mode     text;
  v_variants jsonb;
  v_index    integer;
  v_qty      integer;
begin
  select * into v_return from public.order_returns where id = p_return_id for update;
  if not found or v_return.restocked_at is not null then return; end if;

  for v_item in select * from jsonb_array_elements(v_return.items)
  loop
    select product_id into v_product from public.order_items where id = (v_item->>'order_item_id')::uuid;
    if v_product is null then continue; end if;
    v_qty := (v_item->>'quantity')::integer;
    select stock_mode, variants into v_mode, v_variants from public.products where id = v_product for update;
    if v_mode = 'per_variant' then
      select (e.ord - 1)::integer into v_index
      from jsonb_array_elements(v_variants) with ordinality as e(v, ord)
      where (e.v->>'weight_grams')::integer = (v_item->>'variant_weight_grams')::integer limit 1;
      if v_index is not null then
        update public.products
        set variants = jsonb_set(variants, array[v_index::text, 'stock_qty'], to_jsonb(coalesce((variants -> v_index ->> 'stock_qty')::integer, 0) + v_qty)),
            stock_qty = stock_qty + v_qty
        where id = v_product;
      end if;
    else
      update public.products set stock_qty = stock_qty + v_qty where id = v_product;
    end if;
  end loop;

  update public.order_returns set restocked_at = now(), updated_at = now() where id = p_return_id;
end;
$$;

revoke all on function public.restock_return(uuid) from public, anon, authenticated;
grant execute on function public.restock_return(uuid) to service_role;

-- 5. Delivery date (return window starts here) -------------------------------------
alter table public.orders add column if not exists delivered_at timestamptz;
update public.orders set delivered_at = coalesce(updated_at, created_at) where status = 'delivered' and delivered_at is null;
