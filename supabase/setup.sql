-- Maya's Fabrics: run this once in Supabase > SQL Editor.

create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  category text not null,
  type text not null default '',
  description text not null default '',
  price numeric(10,2) check (price is null or price > 0),
  was_price numeric(10,2) check (was_price is null or was_price > 0),
  unit text not null default 'yard' check (unit in ('yard','piece')),
  min_qty int not null default 1 check (min_qty > 0),
  stock int check (stock is null or stock >= 0),
  options jsonb not null default '[]',
  images jsonb not null default '[]',
  display text not null default '',
  sample boolean not null default false,
  featured boolean not null default false,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.settings (id int primary key check (id = 1), data jsonb not null);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null,
  token text not null,
  callback_token text not null,
  customer_name text not null,
  phone text not null,
  fulfilment text not null check (fulfilment in ('delivery','pickup')),
  area text not null default '',
  address text not null default '',
  note text not null default '',
  items jsonb not null,
  subtotal numeric(10,2) not null,
  delivery_fee numeric(10,2),
  total numeric(10,2) not null,
  payment_method text not null check (payment_method in ('hubtel','whatsapp')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','pending','paid','failed')),
  payment_note text not null default '',
  status text not null default 'new' check (status in ('new','confirmed','ready','completed','cancelled')),
  stock_taken boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.orders (created_at desc);

-- Stock goes down once when an order is confirmed or paid, and comes back if it is cancelled.
create or replace function public.sync_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hold boolean; line jsonb; sign int;
begin
  hold := new.status <> 'cancelled' and (new.status <> 'new' or new.payment_status = 'paid');
  if hold = new.stock_taken then return new; end if;
  sign := case when hold then -1 else 1 end;
  for line in select * from jsonb_array_elements(new.items) loop
    update public.products
       set stock = greatest(0, stock + sign * (line->>'qty')::int)
     where id = (line->>'product_id')::uuid and stock is not null;
  end loop;
  new.stock_taken := hold;
  return new;
end $$;
revoke execute on function public.sync_stock() from public, anon, authenticated;
create trigger orders_stock before update on public.orders for each row execute function public.sync_stock();

-- Who can do what
alter table public.admins   enable row level security;
alter table public.products enable row level security;
alter table public.settings enable row level security;
alter table public.orders   enable row level security;

revoke all on public.admins, public.products, public.settings, public.orders from anon, authenticated;
grant select on public.products, public.settings to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant insert, update on public.settings to authenticated;
grant select (id,ref,customer_name,phone,fulfilment,area,address,note,items,subtotal,delivery_fee,total,payment_method,payment_status,payment_note,status,created_at,user_id)
  on public.orders to authenticated;
grant update (status, payment_status) on public.orders to authenticated;
grant all on public.products, public.settings, public.orders, public.admins to service_role;
grant execute on function public.is_admin() to anon, authenticated;

create policy "shoppers see published products" on public.products for select using (published or (select public.is_admin()));
create policy "owner adds products"    on public.products for insert to authenticated with check ((select public.is_admin()));
create policy "owner changes products" on public.products for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "owner deletes products" on public.products for delete to authenticated using ((select public.is_admin()));
create policy "everyone reads shop details" on public.settings for select using (true);
create policy "owner adds shop details"     on public.settings for insert to authenticated with check ((select public.is_admin()));
create policy "owner changes shop details"  on public.settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "owner reads orders"   on public.orders for select to authenticated using ((select public.is_admin()));
create policy "customer reads own orders" on public.orders for select to authenticated using (user_id = (select auth.uid()));
create policy "owner updates orders" on public.orders for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Customer ratings
create table public.reviews (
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
create index on public.reviews (created_at desc);
-- One rating for each customer and product
create unique index reviews_once on public.reviews (product_id, user_id) where source = '';
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
-- Signed-in customers can send a rating, but only the owner can approve one or add one for a customer.
grant insert (product_id, name, stars, comment, source, approved) on public.reviews to authenticated;
grant update (approved), delete on public.reviews to authenticated;
grant all on public.reviews to service_role;
create policy "shoppers see approved ratings" on public.reviews for select using (approved or (select public.is_admin()));
create policy "customers send ratings" on public.reviews for insert to authenticated with check ((not approved and source = '' and user_id = (select auth.uid())) or (select public.is_admin()));
create policy "owner approves ratings" on public.reviews for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "owner deletes ratings" on public.reviews for delete to authenticated using ((select public.is_admin()));

-- Favourites
create table public.favourites (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.favourites enable row level security;
revoke all on public.favourites from anon, authenticated;
grant select, insert, delete on public.favourites to authenticated;
grant all on public.favourites to service_role;
create policy "customers read own favourites" on public.favourites for select to authenticated using (user_id = (select auth.uid()));
create policy "customers add own favourites" on public.favourites for insert to authenticated with check (user_id = (select auth.uid()));
create policy "customers remove own favourites" on public.favourites for delete to authenticated using (user_id = (select auth.uid()));

-- Product photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy "owner uploads photos" on storage.objects for insert to authenticated with check (bucket_id = 'products' and (select public.is_admin()));
create policy "owner deletes photos" on storage.objects for delete to authenticated using (bucket_id = 'products' and (select public.is_admin()));
