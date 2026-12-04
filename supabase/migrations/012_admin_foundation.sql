-- ============================================
-- Admin foundation:
-- - admin roles (owner / manager / editor / orders)
-- - activity log of every admin change
-- - site config engine: published values, drafts (with review status)
--   and version history for rollback
-- Writes to these tables happen only from server code with the service
-- role after permission checks; admins can read them.
-- Run this once in the Supabase SQL Editor.
-- ============================================

-- 1. Admin roles ---------------------------------------------------------------
alter table public.users
  add column if not exists admin_role text;

alter table public.users drop constraint if exists users_admin_role_check;
alter table public.users add constraint users_admin_role_check
  check (admin_role is null or admin_role in ('owner', 'manager', 'editor', 'orders'));

-- Existing admins become owners.
update public.users set admin_role = 'owner' where is_admin and admin_role is null;

-- Customers can't change their own role (column grants from 009 already
-- exclude it; this keeps it explicit).
revoke update (admin_role) on public.users from anon, authenticated;

-- 2. Activity log ----------------------------------------------------------------
create table if not exists public.admin_activity (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  actor_id     uuid,
  actor_email  text,
  actor_role   text,
  action       text not null,
  entity_type  text not null,
  entity_id    text,
  summary      text not null,
  before_value jsonb,
  after_value  jsonb
);

create index if not exists admin_activity_created_idx on public.admin_activity (created_at desc);
create index if not exists admin_activity_entity_idx on public.admin_activity (entity_type, entity_id);

alter table public.admin_activity enable row level security;
drop policy if exists "Admins can read activity" on public.admin_activity;
create policy "Admins can read activity"
  on public.admin_activity for select
  using (public.is_admin_user());
revoke insert, update, delete on public.admin_activity from anon, authenticated;

-- 3. Site config engine ----------------------------------------------------------
-- Published values are public (they drive the storefront).
create table if not exists public.site_config (
  key          text primary key,
  value        jsonb not null,
  published_at timestamptz not null default now(),
  published_by uuid
);

alter table public.site_config enable row level security;
drop policy if exists "Anyone can read published config" on public.site_config;
create policy "Anyone can read published config"
  on public.site_config for select
  using (true);
revoke insert, update, delete on public.site_config from anon, authenticated;

-- Drafts are admin-only. status 'review' = sent for approval.
create table if not exists public.site_config_drafts (
  key          text primary key,
  value        jsonb not null,
  status       text not null default 'draft' check (status in ('draft', 'review')),
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  updated_by_email text
);

alter table public.site_config_drafts enable row level security;
drop policy if exists "Admins can read drafts" on public.site_config_drafts;
create policy "Admins can read drafts"
  on public.site_config_drafts for select
  using (public.is_admin_user());
revoke insert, update, delete on public.site_config_drafts from anon, authenticated;

-- Every publish is stored here, so any earlier version can be restored.
create table if not exists public.site_config_versions (
  id           bigint generated always as identity primary key,
  key          text not null,
  value        jsonb not null,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  created_by_email text,
  note         text
);

create index if not exists site_config_versions_key_idx on public.site_config_versions (key, created_at desc);

alter table public.site_config_versions enable row level security;
drop policy if exists "Admins can read versions" on public.site_config_versions;
create policy "Admins can read versions"
  on public.site_config_versions for select
  using (public.is_admin_user());
revoke insert, update, delete on public.site_config_versions from anon, authenticated;
