-- ============================================
-- Promotions engine (Admin → Offers):
-- coupons and automatic offers, percentage / flat / buy-X-get-Y / bundle,
-- for the whole order, chosen products or categories, with minimums,
-- customer targeting, usage limits and schedules.
-- Existing promo codes are copied in with the same rules.
-- Customer lists are private, so the table is admin-only; the website
-- reads offers with the service role on the server.
-- Run this once in the Supabase SQL Editor.
-- ============================================

create table if not exists public.promotions (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 80),
  description        text,
  campaign           text,
  kind               text not null check (kind in ('coupon', 'automatic')),
  code               text unique check (code is null or code ~ '^[A-Z0-9_-]{3,32}$'),
  type               text not null check (type in ('percentage', 'fixed', 'bogo', 'bundle')),
  value              numeric not null default 0 check (value >= 0),
  scope              text not null default 'order' check (scope in ('order', 'products', 'categories')),
  product_ids        uuid[] not null default '{}',
  category_ids       uuid[] not null default '{}',
  min_subtotal       numeric not null default 0 check (min_subtotal >= 0),
  min_quantity       integer not null default 0 check (min_quantity >= 0),
  buy_qty            integer not null default 0 check (buy_qty >= 0),
  get_qty            integer not null default 0 check (get_qty >= 0),
  get_percent        numeric not null default 100 check (get_percent between 0 and 100),
  bundle_items       jsonb not null default '[]'::jsonb,
  bundle_price       numeric not null default 0 check (bundle_price >= 0),
  max_discount       numeric check (max_discount is null or max_discount >= 0),
  customer_emails    text[] not null default '{}',
  customer_phones    text[] not null default '{}',
  first_order_only   boolean not null default false,
  usage_limit        integer check (usage_limit is null or usage_limit >= 1),
  per_customer_limit integer check (per_customer_limit is null or per_customer_limit >= 1),
  used_count         integer not null default 0,
  stackable          boolean not null default false,
  is_active          boolean not null default true,
  starts_at          timestamptz,
  ends_at            timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (kind <> 'coupon' or code is not null)
);

create index if not exists promotions_active_idx on public.promotions (is_active, kind);

create table if not exists public.promotion_redemptions (
  id             uuid primary key default gen_random_uuid(),
  promotion_id   uuid not null references public.promotions(id) on delete cascade,
  order_id       uuid not null references public.orders(id) on delete cascade,
  user_id        uuid,
  customer_email text,
  customer_phone text,
  amount         numeric not null default 0,
  created_at     timestamptz not null default now(),
  unique (promotion_id, order_id)
);

create index if not exists promotion_redemptions_customer_idx
  on public.promotion_redemptions (promotion_id, user_id, customer_email, customer_phone);

alter table public.promotions enable row level security;
alter table public.promotion_redemptions enable row level security;
drop policy if exists "Admins can read promotions" on public.promotions;
create policy "Admins can read promotions" on public.promotions for select using (public.is_admin_user());
drop policy if exists "Admins can read redemptions" on public.promotion_redemptions;
create policy "Admins can read redemptions" on public.promotion_redemptions for select using (public.is_admin_user());
revoke insert, update, delete on public.promotions, public.promotion_redemptions from anon, authenticated;

-- Discount breakdown stored on each order
alter table public.orders
  add column if not exists subtotal_amount    numeric,
  add column if not exists discount_amount    numeric not null default 0,
  add column if not exists applied_promotions jsonb not null default '[]'::jsonb;

-- Copy the existing promo codes (each customer could use a code once)
insert into public.promotions (name, kind, code, type, value, scope, usage_limit, per_customer_limit, used_count, is_active, stackable)
select 'Promo code ' || upper(pc.code), 'coupon', upper(pc.code), pc.type, pc.discount, 'order', pc.usage_limit, 1, pc.used_count, pc.is_active, true
from public.promo_codes pc
on conflict (code) do nothing;

-- Record redemptions for an order. Locks each promotion, re-checks the
-- total and per-customer limits, then counts the use. Raises
-- PROMOTION_UNAVAILABLE if any offer can no longer be used.
create or replace function public.redeem_promotions(
  p_order_id uuid,
  p_promotions jsonb,          -- [{ "promotion_id": uuid, "amount": number }]
  p_user_id uuid,
  p_customer_email text,
  p_customer_phone text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item  jsonb;
  v_promo public.promotions;
  v_uses  integer;
  v_email text := lower(trim(coalesce(p_customer_email, '')));
  v_phone text := right(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g'), 10);
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_promotions, '[]'::jsonb))
  loop
    select * into v_promo from public.promotions
    where id = (v_item->>'promotion_id')::uuid
    for update;

    if not found or not v_promo.is_active
       or (v_promo.usage_limit is not null and v_promo.used_count >= v_promo.usage_limit) then
      raise exception 'PROMOTION_UNAVAILABLE: %', coalesce(v_promo.name, 'offer');
    end if;

    if v_promo.per_customer_limit is not null then
      -- Count uses in this engine plus uses of the same code in the old
      -- promo code system, so customers can't reuse a code they used before.
      select
        (select count(*) from public.promotion_redemptions r
          where r.promotion_id = v_promo.id
            and ((p_user_id is not null and r.user_id = p_user_id)
              or (v_email <> '' and r.customer_email = v_email)
              or (v_phone <> '' and r.customer_phone = v_phone)))
        +
        (select count(*) from public.promo_code_usages u
          join public.promo_codes pc on pc.id = u.promo_code_id
          where v_promo.code is not null and upper(pc.code) = v_promo.code
            and ((p_user_id is not null and u.user_id = p_user_id)
              or (v_email <> '' and u.customer_email = v_email)
              or (v_phone <> '' and right(u.customer_phone, 10) = v_phone)))
      into v_uses;
      if v_uses >= v_promo.per_customer_limit then
        raise exception 'PROMOTION_UNAVAILABLE: %', v_promo.name;
      end if;
    end if;

    insert into public.promotion_redemptions (promotion_id, order_id, user_id, customer_email, customer_phone, amount)
    values (v_promo.id, p_order_id, p_user_id, nullif(v_email, ''), nullif(v_phone, ''), coalesce((v_item->>'amount')::numeric, 0));

    update public.promotions set used_count = used_count + 1 where id = v_promo.id;
  end loop;
end;
$$;

revoke all on function public.redeem_promotions(uuid, jsonb, uuid, text, text) from public, anon, authenticated;
grant execute on function public.redeem_promotions(uuid, jsonb, uuid, text, text) to service_role;

-- Give the uses back (unpaid order released, or order failed to start).
create or replace function public.release_promotions(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.promotions p
  set used_count = greatest(p.used_count - 1, 0)
  from public.promotion_redemptions r
  where r.order_id = p_order_id and r.promotion_id = p.id;

  delete from public.promotion_redemptions where order_id = p_order_id;
end;
$$;

revoke all on function public.release_promotions(uuid) from public, anon, authenticated;
grant execute on function public.release_promotions(uuid) to service_role;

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
