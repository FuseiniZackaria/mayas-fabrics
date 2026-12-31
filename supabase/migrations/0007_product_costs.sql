-- 0007: what the shop pays for each product, for the cost and profit boxes on the owner's dashboard.
-- Kept in its own table, because shoppers can read the products table. Only the owner can read or change costs.
-- Each cost starts on a date, so a new cost never changes the profit on older sales.
-- Safe for existing data: only adds a table. Run after 0004. Running it again does no harm.
-- To undo: see the end of this file.

begin;

create table if not exists public.product_costs (
  product_id uuid not null,           -- no link to products, so past profit survives when a product is deleted
  since date not null default ((now() at time zone 'utc')::date),
  cost numeric(10,2) check (cost >= 0),  -- GH₵ for one yard or piece. null means not known from this date.
  primary key (product_id, since)
);

alter table public.product_costs enable row level security;
revoke all on public.product_costs from anon, authenticated;
grant select, insert, update on public.product_costs to authenticated;
grant all on public.product_costs to service_role;
drop policy if exists "owner reads costs" on public.product_costs;
create policy "owner reads costs" on public.product_costs for select to authenticated using ((select public.is_owner()));
drop policy if exists "owner adds costs" on public.product_costs;
create policy "owner adds costs" on public.product_costs for insert to authenticated with check ((select public.is_owner()));
drop policy if exists "owner changes costs" on public.product_costs;
create policy "owner changes costs" on public.product_costs for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

drop trigger if exists log_costs on public.product_costs;
create trigger log_costs after insert or update or delete on public.product_costs for each row execute function public.log_change();

commit;

-- Lets the site see the new table straight away
notify pgrst, 'reload schema';

-- Undo (this deletes every cost you typed in):
-- drop table if exists public.product_costs;
