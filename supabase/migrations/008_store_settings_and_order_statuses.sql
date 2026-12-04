-- ============================================
-- Store settings (accepting orders + available pack sizes)
-- and the full order status flow:
-- pending -> confirmed -> packed -> shipped -> in_transit -> delivered
-- Run this once in the Supabase SQL Editor.
-- ============================================

create table if not exists public.store_settings (
  id               integer primary key default 1 check (id = 1),
  accepting_orders boolean not null default true,
  closed_message   text,
  enabled_weights  integer[] not null default '{200,500,1000}',
  updated_at       timestamptz not null default now()
);

insert into public.store_settings (id) values (1)
on conflict (id) do nothing;

alter table public.store_settings enable row level security;

drop policy if exists "Public can read store settings" on public.store_settings;
create policy "Public can read store settings"
  on public.store_settings for select
  using (true);

drop policy if exists "Admin can update store settings" on public.store_settings;
create policy "Admin can update store settings"
  on public.store_settings for update
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- 'dispatched' stays allowed so older orders remain valid.
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in (
    'pending', 'confirmed', 'packed', 'shipped', 'in_transit',
    'dispatched', 'delivered', 'cancelled'
  ));
