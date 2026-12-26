-- Only if you ran an older setup.sql. Brings the database up to date from any earlier version. Safe to run again.
-- Run this, then seed.sql (which adds new starting products and changes nothing that is already there).
alter table public.products add column if not exists display text not null default '';
alter table public.products add column if not exists sample boolean not null default false;
alter table public.products add column if not exists was_price numeric(10,2) check (was_price is null or was_price > 0);
-- Single products that were replaced by one product for each scent
update public.products set published = false where slug in ('loris-reed-diffuser', 'tres-bien-perfume-black-cap', 'tres-bien-perfume-clear-cap',
  'body-splash', 'quescent-reed-diffuser', 'eyfel-reed-diffuser', 'tesla-reed-diffuser', 'ikeda-reed-diffuser', 'eyfel-room-spray');

-- Orders belong to a customer account
alter table public.orders add column if not exists user_id uuid references auth.users(id) on delete set null;
grant select (user_id) on public.orders to authenticated;
drop policy if exists "customer reads own orders" on public.orders;
create policy "customer reads own orders" on public.orders for select to authenticated using (user_id = (select auth.uid()));

-- Customer ratings
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40),
  stars int not null check (stars between 1 and 5),
  comment text not null default '' check (length(comment) <= 500),
  approved boolean not null default false,
  -- Filled in when the shop typed the rating in for a customer
  source text not null default '' check (length(source) <= 40),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.reviews add column if not exists source text not null default '' check (length(source) <= 40);
alter table public.reviews add column if not exists user_id uuid default auth.uid() references auth.users(id) on delete set null;
drop policy if exists "shoppers send ratings" on public.reviews;
create index if not exists reviews_new on public.reviews (created_at desc);
-- One rating for each customer and product
create unique index if not exists reviews_once on public.reviews (product_id, user_id) where source = '';
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
-- Signed-in customers can send a rating, but only the owner can approve one or add one for a customer.
grant insert (product_id, name, stars, comment, source, approved) on public.reviews to authenticated;
grant update (approved), delete on public.reviews to authenticated;
grant all on public.reviews to service_role;
drop policy if exists "shoppers see approved ratings" on public.reviews;
create policy "shoppers see approved ratings" on public.reviews for select using (approved or (select public.is_admin()));
drop policy if exists "customers send ratings" on public.reviews;
create policy "customers send ratings" on public.reviews for insert to authenticated with check ((not approved and source = '' and user_id = (select auth.uid())) or (select public.is_admin()));
drop policy if exists "owner approves ratings" on public.reviews;
create policy "owner approves ratings" on public.reviews for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "owner deletes ratings" on public.reviews;
create policy "owner deletes ratings" on public.reviews for delete to authenticated using ((select public.is_admin()));

-- Favourites
create table if not exists public.favourites (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.favourites enable row level security;
revoke all on public.favourites from anon, authenticated;
grant select, insert, delete on public.favourites to authenticated;
grant all on public.favourites to service_role;
drop policy if exists "customers read own favourites" on public.favourites;
create policy "customers read own favourites" on public.favourites for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "customers add own favourites" on public.favourites;
create policy "customers add own favourites" on public.favourites for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "customers remove own favourites" on public.favourites;
create policy "customers remove own favourites" on public.favourites for delete to authenticated using (user_id = (select auth.uid()));

