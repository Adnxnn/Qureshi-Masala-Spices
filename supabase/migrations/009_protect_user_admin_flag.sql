-- ============================================
-- SECURITY: customers must not be able to change is_admin (or id/email)
-- on their own profile. The "Users can update own profile" RLS policy
-- limits WHICH rows a user can update, but not WHICH columns, so restrict
-- the writable columns with column-level privileges.
-- Run this once in the Supabase SQL Editor.
-- ============================================

revoke insert, update on public.users from anon, authenticated;

grant update (full_name, phone, address, city, pincode)
  on public.users to authenticated;
