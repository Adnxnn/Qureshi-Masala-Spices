-- ============================================
-- WhatsApp support requests:
-- one row per customer request from the QMS WhatsApp menu (order confirmation,
-- tracking, payment, delivery, product, return, talk to the team, place an order).
-- Follow-up messages are added to the same row (messages), so there are no
-- duplicate requests. Admin-only (service role); customers can't read it.
-- Run this once in the Supabase SQL Editor.
-- ============================================

create table if not exists public.support_requests (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  channel        text not null default 'whatsapp',
  phone          text not null,
  customer_name  text,
  topic          text not null check (topic in ('order', 'track', 'confirm', 'payment', 'delivery', 'product', 'return', 'team')),
  order_number   integer,
  order_id       uuid references public.orders(id) on delete set null,
  details        text,
  messages       jsonb not null default '[]'::jsonb,
  status         text not null default 'open' check (status in ('open', 'resolved')),
  team_notified  boolean not null default false,
  resolved_at    timestamptz
);
create index if not exists support_requests_open_idx on public.support_requests (status, created_at desc);
create index if not exists support_requests_phone_idx on public.support_requests (phone, created_at desc);
alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon, authenticated;
