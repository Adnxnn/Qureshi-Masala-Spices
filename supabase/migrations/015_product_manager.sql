-- ============================================
-- Product manager:
-- - per-pack-size stock (products.stock_mode = 'per_variant'); existing
--   products stay 'shared' (one stock number for all sizes)
-- - gallery images, video, attributes, categories, scheduling, archive
-- - categories table with subcategories, seeded from the shop filters
-- - place_order / release_unpaid_order understand per-size stock
-- Variant JSON may now hold: weight_grams, price, original_price, label,
-- sku, stock_qty (used when stock_mode = 'per_variant').
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- 1. Product columns ---------------------------------------------------------------
alter table public.products
  add column if not exists stock_mode   text not null default 'shared',
  add column if not exists images       text[] not null default '{}',
  add column if not exists video_url    text,
  add column if not exists attributes   jsonb not null default '[]'::jsonb,
  add column if not exists category_ids uuid[] not null default '{}',
  add column if not exists publish_at   timestamptz,
  add column if not exists unpublish_at timestamptz,
  add column if not exists archived_at  timestamptz;

alter table public.products drop constraint if exists products_stock_mode_check;
alter table public.products add constraint products_stock_mode_check
  check (stock_mode in ('shared', 'per_variant'));

create index if not exists products_category_ids_idx on public.products using gin (category_ids);

-- 2. Categories -----------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  parent_id   uuid references public.categories(id) on delete set null,
  description text,
  image_url   text,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

alter table public.categories enable row level security;
drop policy if exists "Anyone can read active categories" on public.categories;
create policy "Anyone can read active categories"
  on public.categories for select
  using (is_active or public.is_admin_user());
revoke insert, update, delete on public.categories from anon, authenticated;

-- Seed from the existing shop filters (same slugs, so old links keep working)
insert into public.categories (name, slug, sort_order) values
  ('For chicken', 'chicken', 10),
  ('For seafood', 'seafood', 20),
  ('For vegetarian dishes', 'vegetarian', 30),
  ('For mutton', 'mutton', 40),
  ('Biryani & korma', 'biryani', 50),
  ('Pantry staples', 'pantry', 60)
on conflict (slug) do nothing;

-- Assign products with the same rules the shop filters used
update public.products p set category_ids = (
  select coalesce(array_agg(c.id), '{}') from public.categories c
  where (c.slug = 'chicken'    and (p.category = 'chicken' or lower(p.name) like '%chicken%' or 'chicken' = any(p.tags)))
     or (c.slug = 'seafood'    and (p.category = 'seafood' or lower(p.name) like '%fish%' or 'fish' = any(p.tags)))
     or (c.slug = 'vegetarian' and (p.category = 'vegetarian' or 'veg' = any(p.tags) or lower(p.name) like '%veg/non-veg%'))
     or (c.slug = 'mutton'     and (lower(p.name) like '%mutton%' or 'mutton' = any(p.tags)))
     or (c.slug = 'biryani'    and lower(p.name) ~ 'biryani|korma')
     or (c.slug = 'pantry'     and lower(p.name) ~ 'powder|garam masala|rasam|sambar')
)
where p.category_ids = '{}';

-- 3. place_order with per-size stock ------------------------------------------------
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
  v_order    public.orders;
  v_item     jsonb;
  v_updated  integer;
  v_mode     text;
  v_variants jsonb;
  v_index    integer;
  v_stock    integer;
  v_qty      integer;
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
    v_qty := (v_item->>'quantity')::integer;

    select stock_mode, variants into v_mode, v_variants
    from public.products
    where id = (v_item->>'product_id')::uuid
    for update;

    if v_mode = 'per_variant' then
      select (e.ord - 1)::integer into v_index
      from jsonb_array_elements(v_variants) with ordinality as e(v, ord)
      where (e.v->>'weight_grams')::integer = (v_item->>'variant_weight_grams')::integer
      limit 1;

      v_stock := coalesce((v_variants -> v_index ->> 'stock_qty')::integer, 0);
      if v_index is null or v_stock < v_qty then
        raise exception 'INSUFFICIENT_STOCK: not enough stock for %', v_item->>'product_name';
      end if;

      update public.products
      set variants = jsonb_set(variants, array[v_index::text, 'stock_qty'], to_jsonb(v_stock - v_qty)),
          stock_qty = greatest(stock_qty - v_qty, 0)
      where id = (v_item->>'product_id')::uuid;
    else
      update public.products
      set stock_qty = stock_qty - v_qty
      where id = (v_item->>'product_id')::uuid
        and stock_qty >= v_qty;

      get diagnostics v_updated = row_count;
      if v_updated = 0 then
        raise exception 'INSUFFICIENT_STOCK: not enough stock for %', v_item->>'product_name';
      end if;
    end if;

    insert into public.order_items (
      order_id, product_id, product_name, variant_weight_grams, quantity, unit_price
    ) values (
      v_order.id,
      (v_item->>'product_id')::uuid,
      v_item->>'product_name',
      (v_item->>'variant_weight_grams')::integer,
      v_qty,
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

-- 4. Return stock (shared or per size) ----------------------------------------------
create or replace function public.restock_order_items(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item     record;
  v_mode     text;
  v_variants jsonb;
  v_index    integer;
begin
  for v_item in
    select product_id, variant_weight_grams, sum(quantity)::integer as qty
    from public.order_items
    where order_id = p_order_id
    group by product_id, variant_weight_grams
  loop
    select stock_mode, variants into v_mode, v_variants
    from public.products where id = v_item.product_id for update;

    if v_mode = 'per_variant' then
      select (e.ord - 1)::integer into v_index
      from jsonb_array_elements(v_variants) with ordinality as e(v, ord)
      where (e.v->>'weight_grams')::integer = v_item.variant_weight_grams
      limit 1;

      if v_index is not null then
        update public.products
        set variants = jsonb_set(
              variants,
              array[v_index::text, 'stock_qty'],
              to_jsonb(coalesce((variants -> v_index ->> 'stock_qty')::integer, 0) + v_item.qty)
            ),
            stock_qty = stock_qty + v_item.qty
        where id = v_item.product_id;
      end if;
    else
      update public.products set stock_qty = stock_qty + v_item.qty where id = v_item.product_id;
    end if;
  end loop;
end;
$$;

revoke all on function public.restock_order_items(uuid) from public, anon, authenticated;
grant execute on function public.restock_order_items(uuid) to service_role;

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

  if v_order.promo_usage_id is not null then
    perform public.release_promo_code_redemption(v_order.promo_usage_id);
  end if;

  return true;
end;
$$;

revoke all on function public.release_unpaid_order(uuid, text) from public, anon, authenticated;
grant execute on function public.release_unpaid_order(uuid, text) to service_role;
