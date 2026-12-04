-- ============================================
-- Homepage features: deal of the day, bestsellers, "how we make it"
-- steps and customer reviews. All managed from Admin → Homepage.
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- Bestseller flag on products
alter table public.products
  add column if not exists is_bestseller boolean not null default false;

-- Deal of the day + process steps live on the single store_settings row
alter table public.store_settings
  add column if not exists deal_product_id       uuid references public.products(id) on delete set null,
  add column if not exists deal_discount_percent integer,
  add column if not exists deal_ends_at          timestamptz,
  add column if not exists deal_title            text,
  -- Empty until the admin writes the steps; the homepage section stays hidden until then.
  add column if not exists process_steps         jsonb not null default '[]'::jsonb;

alter table public.store_settings drop constraint if exists store_settings_deal_discount_check;
alter table public.store_settings add constraint store_settings_deal_discount_check
  check (deal_discount_percent is null or deal_discount_percent between 1 and 90);

-- Customer reviews (only published ones are public)
create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(customer_name) between 1 and 80),
  location      text check (location is null or char_length(location) <= 80),
  review_text   text not null check (char_length(review_text) between 5 and 600),
  rating        integer not null default 5 check (rating between 1 and 5),
  is_published  boolean not null default true,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now()
);

alter table public.reviews enable row level security;

drop policy if exists "Public can read published reviews" on public.reviews;
create policy "Public can read published reviews"
  on public.reviews for select
  using (is_published = true or public.is_admin_user());

drop policy if exists "Admin can manage reviews" on public.reviews;
create policy "Admin can manage reviews"
  on public.reviews for all
  using (public.is_admin_user())
  with check (public.is_admin_user());
