-- ============================================
-- Customers & inventory:
-- - customer_admin: private tags, notes and blocking per customer
-- - inventory_settings: cost price and low-stock level per stock line
-- - stock_movements: every stock change, with the reason, logged by a trigger
-- - admin_adjust_stock: manual stock changes with a reason
-- All three tables are admin-only (service role); customers can't read them.
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- 1. Private customer fields ---------------------------------------------------------
create table if not exists public.customer_admin (
  user_id    uuid primary key references public.users(id) on delete cascade,
  tags       text[] not null default '{}',
  notes      text,
  is_blocked boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.customer_admin enable row level security;
revoke all on public.customer_admin from anon, authenticated;

-- 2. Cost price and low-stock level per stock line ------------------------------------
-- weight_grams = 0 is the product's shared stock (one number for every pack size).
create table if not exists public.inventory_settings (
  product_id          uuid not null references public.products(id) on delete cascade,
  weight_grams        integer not null default 0 check (weight_grams >= 0),
  cost_price          numeric(10,2) check (cost_price is null or cost_price >= 0),
  low_stock_threshold integer check (low_stock_threshold is null or low_stock_threshold >= 0),
  updated_at          timestamptz not null default now(),
  primary key (product_id, weight_grams)
);
alter table public.inventory_settings enable row level security;
revoke all on public.inventory_settings from anon, authenticated;

-- 3. Stock history ---------------------------------------------------------------------
create table if not exists public.stock_movements (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  product_id   uuid references public.products(id) on delete set null,
  product_name text not null,
  weight_grams integer not null default 0,
  change       integer not null,
  stock_after  integer not null,
  reason       text not null,
  note         text,
  actor_email  text
);
create index if not exists stock_movements_created_idx on public.stock_movements (created_at desc);
create index if not exists stock_movements_product_idx on public.stock_movements (product_id, created_at desc);
alter table public.stock_movements enable row level security;
revoke all on public.stock_movements from anon, authenticated;

-- The reason comes from admin_adjust_stock when set; otherwise it is worked
-- out from the database function that changed the stock.
create or replace function public.log_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(current_setting('qms.stock_reason', true), '');
  v_note   text := nullif(current_setting('qms.stock_note', true), '');
  v_actor  text := nullif(current_setting('qms.stock_actor', true), '');
  v_query  text := coalesce(current_query(), '');
  v_item   jsonb;
  v_weight integer;
  v_before integer;
  v_after  integer;
  v_old_variants jsonb := '[]'::jsonb;
begin
  if tg_op = 'UPDATE'
     and new.stock_qty is not distinct from old.stock_qty
     and new.variants is not distinct from old.variants
     and new.stock_mode is not distinct from old.stock_mode then
    return new;
  end if;

  if v_reason is null then
    v_reason := case
      when tg_op = 'INSERT' then 'New product'
      when tg_op = 'UPDATE' and new.stock_mode is distinct from old.stock_mode then 'Stock type changed'
      when v_query ilike '%admin_cancel_order%' then 'Order cancelled'
      when v_query ilike '%admin_update_order_item%' then 'Order edited'
      when v_query ilike '%restock_return%' then 'Return restocked'
      when v_query ilike '%release_unpaid_order%' or v_query ilike '%release_expired_unpaid_orders%' then 'Unpaid order released'
      when v_query ilike '%restock_order_items%' then 'Order undone'
      when v_query ilike '%place_order%' then 'Order placed'
      else 'Product edited'
    end;
  end if;

  if new.stock_mode = 'per_variant' then
    if tg_op = 'UPDATE' and old.stock_mode = 'per_variant' then
      v_old_variants := coalesce(old.variants, '[]'::jsonb);
    end if;
    for v_item in select value from jsonb_array_elements(coalesce(new.variants, '[]'::jsonb))
    loop
      v_weight := coalesce((v_item->>'weight_grams')::integer, 0);
      v_after  := coalesce((v_item->>'stock_qty')::integer, 0);
      v_before := coalesce((
        select (e->>'stock_qty')::integer
        from jsonb_array_elements(v_old_variants) e
        where (e->>'weight_grams')::integer = v_weight
        limit 1
      ), 0);
      if v_after <> v_before then
        insert into public.stock_movements (product_id, product_name, weight_grams, change, stock_after, reason, note, actor_email)
        values (new.id, new.name, v_weight, v_after - v_before, v_after, v_reason, v_note, v_actor);
      end if;
    end loop;
  else
    v_before := case when tg_op = 'UPDATE' and old.stock_mode = 'shared' then coalesce(old.stock_qty, 0) else 0 end;
    v_after := coalesce(new.stock_qty, 0);
    if v_after <> v_before then
      insert into public.stock_movements (product_id, product_name, weight_grams, change, stock_after, reason, note, actor_email)
      values (new.id, new.name, 0, v_after - v_before, v_after, v_reason, v_note, v_actor);
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.log_stock_movement() from public, anon, authenticated;

drop trigger if exists products_log_stock on public.products;
create trigger products_log_stock
  after insert or update of stock_qty, variants, stock_mode on public.products
  for each row execute function public.log_stock_movement();

-- 4. Manual stock change with a reason -------------------------------------------------------
-- p_mode 'set' sets the stock to p_qty; 'add' adds p_qty (negative removes).
create or replace function public.admin_adjust_stock(
  p_product_id   uuid,
  p_weight_grams integer,
  p_mode         text,
  p_qty          integer,
  p_reason       text,
  p_note         text default null,
  p_actor_email  text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode     text;
  v_variants jsonb;
  v_stock    integer;
  v_index    integer;
  v_current  integer;
  v_new      integer;
begin
  if p_mode not in ('set', 'add') then
    raise exception 'BAD_MODE';
  end if;

  select stock_mode, variants, stock_qty into v_mode, v_variants, v_stock
  from public.products where id = p_product_id for update;
  if not found then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  perform set_config('qms.stock_reason', coalesce(nullif(trim(p_reason), ''), 'Manual adjustment'), true);
  perform set_config('qms.stock_note', coalesce(p_note, ''), true);
  perform set_config('qms.stock_actor', coalesce(p_actor_email, ''), true);

  if v_mode = 'per_variant' then
    select (e.ord - 1)::integer into v_index
    from jsonb_array_elements(v_variants) with ordinality as e(v, ord)
    where (e.v->>'weight_grams')::integer = p_weight_grams
    limit 1;
    if v_index is null then
      raise exception 'PACK_NOT_FOUND';
    end if;
    v_current := coalesce((v_variants -> v_index ->> 'stock_qty')::integer, 0);
    v_new := case when p_mode = 'set' then p_qty else v_current + p_qty end;
    if v_new < 0 then
      raise exception 'NEGATIVE_STOCK';
    end if;
    v_variants := jsonb_set(v_variants, array[v_index::text, 'stock_qty'], to_jsonb(v_new));
    update public.products
    set variants = v_variants,
        stock_qty = (select coalesce(sum(greatest(coalesce((e->>'stock_qty')::integer, 0), 0)), 0) from jsonb_array_elements(v_variants) e)
    where id = p_product_id;
  else
    v_new := case when p_mode = 'set' then p_qty else coalesce(v_stock, 0) + p_qty end;
    if v_new < 0 then
      raise exception 'NEGATIVE_STOCK';
    end if;
    update public.products set stock_qty = v_new where id = p_product_id;
  end if;

  perform set_config('qms.stock_reason', '', true);
  perform set_config('qms.stock_note', '', true);
  perform set_config('qms.stock_actor', '', true);
  return v_new;
end;
$$;

revoke execute on function public.admin_adjust_stock(uuid, integer, text, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_adjust_stock(uuid, integer, text, integer, text, text, text) to service_role;

-- 5. Starting point for the history: today's stock ------------------------------------------
insert into public.stock_movements (product_id, product_name, weight_grams, change, stock_after, reason)
select p.id, p.name, 0, 0, p.stock_qty, 'Starting stock'
from public.products p
where p.stock_mode = 'shared' and p.archived_at is null
  and not exists (select 1 from public.stock_movements m where m.product_id = p.id);

insert into public.stock_movements (product_id, product_name, weight_grams, change, stock_after, reason)
select p.id, p.name, coalesce((v->>'weight_grams')::integer, 0), 0, coalesce((v->>'stock_qty')::integer, 0), 'Starting stock'
from public.products p, jsonb_array_elements(p.variants) v
where p.stock_mode = 'per_variant' and p.archived_at is null
  and not exists (select 1 from public.stock_movements m where m.product_id = p.id);
