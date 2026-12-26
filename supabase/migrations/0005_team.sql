-- 0005: functions the server uses to manage staff. Only the server (service role) can call them.
-- The server first checks that the caller is the owner and has just entered an MFA code.
-- Safe for existing data. Run after 0004. To undo: drop the four functions below.

begin;

create or replace function public.find_user_by_email(p_email text)
returns table (id uuid, email text, confirmed boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, u.email_confirmed_at is not null
    from auth.users u
   where lower(u.email) = lower(btrim(p_email))
   limit 1
$$;

create or replace function public.list_team()
returns table (user_id uuid, email text, role text, added_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.user_id, u.email::text, a.role, a.added_at
    from public.admins a join auth.users u on u.id = a.user_id
   order by a.role, u.email
$$;

-- p_actor is the owner who asked, so the activity log names her.
create or replace function public.add_team_member(p_user uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor', p_actor::text, true);
  insert into public.admins (user_id, role, added_by) values (p_user, 'staff', p_actor) on conflict (user_id) do nothing;
  if not found then return 'already'; end if;
  return 'added';
end $$;

-- Removes staff only. Owners are never removed here, and the database also refuses to remove the last owner.
create or replace function public.remove_team_member(p_user uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor', p_actor::text, true);
  delete from public.admins where user_id = p_user and role = 'staff';
  if not found then return 'not_staff'; end if;
  return 'removed';
end $$;

revoke execute on function public.find_user_by_email(text), public.list_team(),
  public.add_team_member(uuid, uuid), public.remove_team_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.find_user_by_email(text), public.list_team(),
  public.add_team_member(uuid, uuid), public.remove_team_member(uuid, uuid) to service_role;

commit;
