-- 0002: activity log. Database triggers record who changed what and when, so nothing can skip it.
-- Safe for existing data: only adds a table and triggers. Run after 0001.
-- To undo: see the end of this file.

begin;

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,                         -- null means an automatic change by the server ("system")
  actor_label text not null,          -- 'system', 'customer', or the team member's email
  action text not null check (action in ('insert', 'update', 'delete')),
  entity text not null,               -- products, orders, settings, admins
  entity_id text,
  old_values jsonb,
  new_values jsonb
);
create index if not exists activity_log_at on public.activity_log (at desc);

-- Order secrets and customer contact details never go into the log.
create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  hide text[] := array['token', 'callback_token', 'order_key', 'cart_hash', 'checkout_url',
                       'customer_name', 'phone', 'address', 'area', 'note'];
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - hide end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - hide end;
  k text;
  who uuid;
  label text;
begin
  if tg_op = 'UPDATE' then
    -- Keep only the values that changed.
    for k in select jsonb_object_keys(to_jsonb(new) - hide) loop
      if o->k is not distinct from n->k then o := o - k; n := n - k; end if;
    end loop;
    if n = '{}'::jsonb then return null; end if;
  end if;
  -- A signed-in person, or a server function acting for one (it sets app.actor), or else the system.
  who := coalesce((select auth.uid()), nullif(current_setting('app.actor', true), '')::uuid);
  label := case
    when who is null then 'system'
    when exists (select 1 from public.admins a where a.user_id = who) then coalesce((select u.email from auth.users u where u.id = who), 'team member')
    else 'customer'
  end;
  insert into public.activity_log (actor, actor_label, action, entity, entity_id, old_values, new_values)
  values (who, label, lower(tg_op), tg_table_name,
          coalesce(n->>'id', o->>'id', n->>'user_id', o->>'user_id'), o, n);
  return null;
end $$;
revoke execute on function public.log_change() from public, anon, authenticated;

drop trigger if exists log_products on public.products;
create trigger log_products after insert or update or delete on public.products for each row execute function public.log_change();
drop trigger if exists log_orders on public.orders;
create trigger log_orders after insert or update or delete on public.orders for each row execute function public.log_change();
drop trigger if exists log_settings on public.settings;
create trigger log_settings after insert or update or delete on public.settings for each row execute function public.log_change();
drop trigger if exists log_admins on public.admins;
create trigger log_admins after insert or update or delete on public.admins for each row execute function public.log_change();

-- Entries cannot be changed or removed through the site. (The project owner can still manage the table in the dashboard.)
create or replace function public.activity_log_is_read_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception 'The activity log cannot be changed.' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke execute on function public.activity_log_is_read_only() from public, anon, authenticated;
drop trigger if exists activity_log_read_only on public.activity_log;
create trigger activity_log_read_only before update or delete on public.activity_log
  for each row execute function public.activity_log_is_read_only();

alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated, service_role;
grant select on public.activity_log to authenticated, service_role;
drop policy if exists "owner reads the log" on public.activity_log;
create policy "owner reads the log" on public.activity_log for select to authenticated using ((select public.is_owner()));

commit;

-- Undo:
-- drop trigger if exists log_products on public.products; drop trigger if exists log_orders on public.orders;
-- drop trigger if exists log_settings on public.settings; drop trigger if exists log_admins on public.admins;
-- drop function if exists public.log_change();
-- (Keep the activity_log table unless you are sure you no longer need its history.)
