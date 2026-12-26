-- 0001: owner and staff roles, and the rule that the shop manager needs an authenticator code (MFA).
-- Safe for existing data: nothing is deleted. Anyone already in public.admins becomes an owner.
-- Run once in Supabase > SQL Editor, after setup.sql. Running it again does no harm.
--
-- To undo: see the "Undo" block at the end of this file.

begin;

-- 1. Roles -------------------------------------------------------------------------------------------------------
alter table public.admins add column if not exists role text;
update public.admins set role = 'owner' where role is null;            -- existing rows become owners
alter table public.admins alter column role set default 'staff';
alter table public.admins alter column role set not null;
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner', 'staff'));
alter table public.admins add column if not exists added_at timestamptz not null default now();
alter table public.admins add column if not exists added_by uuid references auth.users(id) on delete set null;

-- 2. One switch for "the database requires an MFA code". Off until the owner has set up her authenticator app
--    (see migration 0005). Only the project owner can change it, in the SQL Editor.
create table if not exists public.security_settings (
  id int primary key check (id = 1),
  require_admin_mfa boolean not null default false
);
insert into public.security_settings (id) values (1) on conflict (id) do nothing;
alter table public.security_settings enable row level security;
revoke all on public.security_settings from anon, authenticated;
grant all on public.security_settings to service_role;

-- 3. Who is asking? These read the locked admins table, never user_metadata.

-- The caller's role, but only when the session has passed MFA (aal2), or the MFA rule is still off.
create or replace function public.admin_role() returns text
language sql stable security definer set search_path = '' as $$
  select a.role
    from public.admins a
   where a.user_id = (select auth.uid())
     and (
       coalesce((select auth.jwt()->>'aal'), '') = 'aal2'
       or not coalesce((select s.require_admin_mfa from public.security_settings s where s.id = 1), true)
     )
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(public.admin_role() = 'owner', false) $$;

-- Owner or staff
create or replace function public.is_team() returns boolean
language sql stable security definer set search_path = '' as $$ select public.admin_role() is not null $$;

-- Kept for anything older that still calls it. It now means "owner", the safest choice.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select public.is_owner() $$;

-- The caller's own role, even before MFA, so the screen knows whether to ask for a code. Returns nothing else.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select a.role from public.admins a where a.user_id = (select auth.uid())
$$;

revoke execute on function public.admin_role(), public.is_owner(), public.is_team(), public.is_admin(), public.my_role()
  from public, anon, authenticated;
-- Row rules run as the visitor, so the visitor must be able to call these. They only answer about the caller.
grant execute on function public.is_owner(), public.is_team(), public.is_admin() to anon, authenticated, service_role;
grant execute on function public.my_role() to authenticated, service_role;
grant execute on function public.admin_role() to service_role;

-- 4. The shop can never be left without an owner.
create or replace function public.keep_an_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One change to the team at a time, so two owners cannot remove each other at the same moment.
  perform pg_advisory_xact_lock(hashtext('public.admins:owners'));
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'A team member cannot be moved to another account.' using errcode = 'P0001';
  end if;
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role is distinct from 'owner') then
    if not exists (select 1 from public.admins a where a.role = 'owner' and a.user_id <> old.user_id) then
      raise exception 'The shop must always have at least one owner.' using errcode = 'P0001', hint = 'last_owner';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke execute on function public.keep_an_owner() from public, anon, authenticated;
drop trigger if exists admins_keep_owner on public.admins;
create trigger admins_keep_owner before update or delete on public.admins
  for each row execute function public.keep_an_owner();

-- 5. Row rules. Every old use of is_admin() is replaced with owner or team.
drop policy if exists "shoppers see published products" on public.products;
create policy "shoppers see published products" on public.products for select
  using (published or (select public.is_team()));
drop policy if exists "owner adds products" on public.products;
create policy "owner adds products" on public.products for insert to authenticated with check ((select public.is_owner()));
drop policy if exists "owner changes products" on public.products;
create policy "owner changes products" on public.products for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy if exists "owner deletes products" on public.products;
create policy "owner deletes products" on public.products for delete to authenticated using ((select public.is_owner()));

drop policy if exists "owner adds shop details" on public.settings;
create policy "owner adds shop details" on public.settings for insert to authenticated with check ((select public.is_owner()));
drop policy if exists "owner changes shop details" on public.settings;
create policy "owner changes shop details" on public.settings for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

drop policy if exists "owner reads orders" on public.orders;
drop policy if exists "team reads orders" on public.orders;
create policy "team reads orders" on public.orders for select to authenticated using ((select public.is_team()));
-- Direct order updates stay owner-only here. Migration 0004 replaces them with a checked function.
drop policy if exists "owner updates orders" on public.orders;
create policy "owner updates orders" on public.orders for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

drop policy if exists "shoppers see approved ratings" on public.reviews;
create policy "shoppers see approved ratings" on public.reviews for select using (approved or (select public.is_owner()));
drop policy if exists "customers send ratings" on public.reviews;
create policy "customers send ratings" on public.reviews for insert to authenticated
  with check ((not approved and source = '' and user_id = (select auth.uid())) or (select public.is_owner()));
drop policy if exists "owner approves ratings" on public.reviews;
create policy "owner approves ratings" on public.reviews for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy if exists "owner deletes ratings" on public.reviews;
create policy "owner deletes ratings" on public.reviews for delete to authenticated using ((select public.is_owner()));

drop policy if exists "owner uploads photos" on storage.objects;
create policy "owner uploads photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and (select public.is_owner()));
drop policy if exists "owner deletes photos" on storage.objects;
create policy "owner deletes photos" on storage.objects for delete to authenticated
  using (bucket_id = 'products' and (select public.is_owner()));

-- 6. The admins table stays locked: no visitor can read or change it. The server manages it.
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant all on public.admins to service_role;

commit;

-- Undo (only if you must; run in the SQL Editor):
-- begin;
-- drop trigger if exists admins_keep_owner on public.admins;
-- drop function if exists public.keep_an_owner();
-- create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = ''
--   as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
-- -- then re-create the policies from setup.sql, and: drop function public.my_role(), public.is_team(), public.is_owner(), public.admin_role();
-- -- drop table public.security_settings; alter table public.admins drop column role, drop column added_at, drop column added_by;
-- commit;
