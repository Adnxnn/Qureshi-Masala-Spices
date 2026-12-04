-- ============================================
-- Custom pages built in Admin → Pages, shown at /p/<slug>.
-- A row holds the published version and the working draft. The website
-- reads published pages with the service role on the server, so the table
-- is admin-only here. Published versions are kept in site_config_versions
-- under the key 'page:<id>' for restore.
-- Run this once in the Supabase SQL Editor.
-- ============================================

create table if not exists public.pages (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  title            text not null check (char_length(title) between 1 and 120),
  description      text check (description is null or char_length(description) <= 300),
  blocks           jsonb not null default '[]'::jsonb,
  draft_title      text,
  draft_description text,
  draft_blocks     jsonb,
  draft_status     text check (draft_status is null or draft_status in ('draft', 'review')),
  is_published     boolean not null default false,
  published_at     timestamptz,
  updated_at       timestamptz not null default now(),
  updated_by_email text,
  created_at       timestamptz not null default now()
);

alter table public.pages enable row level security;
drop policy if exists "Admins can read pages" on public.pages;
create policy "Admins can read pages"
  on public.pages for select
  using (public.is_admin_user());
revoke insert, update, delete on public.pages from anon, authenticated;
