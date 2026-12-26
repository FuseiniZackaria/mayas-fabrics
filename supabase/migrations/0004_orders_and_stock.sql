-- 0004: safe orders and stock.
--  * Orders are created by one database function, create_order, that only the server can call.
--  * Stock is held when an order is placed, so two people cannot buy the last piece.
--  * Holds end by themselves: 30 minutes for unpaid Hubtel orders, 24 hours for unconfirmed WhatsApp orders.
--  * Each payment message from Hubtel is processed once, and a late "failed" never undoes a paid order.
-- Safe for existing data: only adds columns, tables and functions, and replaces the old stock trigger.
-- Orders already in the table keep their stock state (stock_taken), so nothing is taken or returned twice.
-- Run after 0003. To undo: see the end of this file.

begin;

-- 1. New order columns --------------------------------------------------------------------------------------------
alter table public.orders add column if not exists order_key uuid;          -- one random key per checkout attempt
alter table public.orders add column if not exists cart_hash text;          -- what that key was used for
alter table public.orders add column if not exists hold_until timestamptz;  -- when a temporary stock hold ends
alter table public.orders add column if not exists hold_ended_at timestamptz;
alter table public.orders add column if not exists needs_attention text not null default '';
alter table public.orders add column if not exists checkout_url text;
create unique index if not exists orders_user_key on public.orders (user_id, order_key) where order_key is not null;
create index if not exists orders_open_holds on public.orders (hold_until) where stock_taken and hold_until is not null;
create index if not exists orders_user on public.orders (user_id, created_at desc);

-- 2. Payment messages, kept once each -----------------------------------------------------------------------------
create table if not exists public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  event_id text not null,
  ref text not null,
  success boolean not null,
  amount numeric(10,2),
  note text not null default '',
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);
alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;
grant all on public.payment_events to service_role;
grant select on public.payment_events to authenticated;
drop policy if exists "owner reads payment messages" on public.payment_events;
create policy "owner reads payment messages" on public.payment_events for select to authenticated using ((select public.is_owner()));

-- 3. The old trigger took stock when an order was confirmed and could silently stop at 0. It is replaced
--    by the functions below, which refuse instead.
drop trigger if exists orders_stock on public.orders;
drop function if exists public.sync_stock();

-- Takes the stock for an order once. Returns null when done, or the name of a product that is short (nothing is changed then).
create or replace function public._take_stock(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  short text;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.stock_taken then return null; end if;
  -- Lock the products in a fixed order, so two orders can never wait on each other.
  perform 1 from public.products p
   where p.id in (select (i->>'product_id')::uuid from jsonb_array_elements(o.items) i)
   order by p.id for update;
  select p.name into short
    from (select (i->>'product_id')::uuid as id, sum((i->>'qty')::int) as qty from jsonb_array_elements(o.items) i group by 1) x
    join public.products p on p.id = x.id
   where p.stock is not null and p.stock < x.qty
   order by p.id limit 1;
  if short is not null then return short; end if;
  update public.products p set stock = p.stock - x.qty
    from (select (i->>'product_id')::uuid as id, sum((i->>'qty')::int) as qty from jsonb_array_elements(o.items) i group by 1) x
   where p.id = x.id and p.stock is not null;
  update public.orders set stock_taken = true where id = p_order;
  return null;
end $$;

-- Puts an order's stock back once.
create or replace function public._return_stock(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or not o.stock_taken then return; end if;
  perform 1 from public.products p
   where p.id in (select (i->>'product_id')::uuid from jsonb_array_elements(o.items) i)
   order by p.id for update;
  update public.products p set stock = p.stock + x.qty
    from (select (i->>'product_id')::uuid as id, sum((i->>'qty')::int) as qty from jsonb_array_elements(o.items) i group by 1) x
   where p.id = x.id and p.stock is not null;
  update public.orders set stock_taken = false where id = p_order;
end $$;

-- Ends holds that ran out. Each order's stock comes back once. Returns how many holds ended.
create or replace function public.release_expired_holds() returns int
language plpgsql security definer set search_path = '' as $$
declare
  o record;
  n int := 0;
begin
  for o in
    select id from public.orders
     where stock_taken and hold_until is not null and hold_until < now()
       and status = 'new' and payment_status <> 'paid'
     order by id
     for update skip locked
  loop
    perform public._return_stock(o.id);
    update public.orders set hold_until = null, hold_ended_at = now() where id = o.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 4. create_order: everything is worked out again from the database, in one transaction ---------------------------
create or replace function public.create_order(
  p_user uuid, p_key uuid, p_cart jsonb, p_details jsonb, p_expected_total numeric,
  p_ref text, p_token text, p_callback_token text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_method text := p_details->>'payment_method';
  v_fulfil text := p_details->>'fulfilment';
  v_area text := coalesce(p_details->>'area', '');
  v_name text := btrim(coalesce(p_details->>'customer_name', ''));
  v_phone text := coalesce(p_details->>'phone', '');
  v_address text := btrim(coalesce(p_details->>'address', ''));
  v_note text := btrim(coalesce(p_details->>'note', ''));
  v_existing public.orders;
  v_settings jsonb;
  v_hash text;
  v_line jsonb;
  v_p public.products;
  v_qty numeric;
  v_opt text;
  v_items jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric;
  v_total numeric;
  v_unpriced boolean := false;
  v_sample boolean := false;
  v_short text;
  v_id uuid;
  r record;
begin
  -- Checks on the request itself
  if p_user is null or p_key is null or p_ref is null or p_token is null or p_callback_token is null then
    raise exception 'Missing order details.';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null) then
    raise exception 'Confirm your email address first, then place your order.' using errcode = 'P0001', hint = 'customer';
  end if;
  if v_method is null or v_method not in ('hubtel', 'whatsapp') then
    raise exception 'Choose how you want to pay.' using errcode = 'P0001', hint = 'customer';
  end if;
  if v_fulfil is null or v_fulfil not in ('delivery', 'pickup') then
    raise exception 'Choose delivery or pickup.' using errcode = 'P0001', hint = 'customer';
  end if;
  if length(v_name) not between 1 and 80 then raise exception 'Enter your name.' using errcode = 'P0001', hint = 'customer'; end if;
  if v_phone !~ '^(0[0-9]{9}|\+?233[0-9]{9})$' then
    raise exception 'Enter a Ghana phone number, like 0551234567.' using errcode = 'P0001', hint = 'customer';
  end if;
  if length(v_area) > 80 or length(v_address) > 300 or length(v_note) > 600 then
    raise exception 'Some details are too long. Shorten them and try again.' using errcode = 'P0001', hint = 'customer';
  end if;
  if v_fulfil = 'delivery' and v_address = '' then
    raise exception 'Enter your delivery address.' using errcode = 'P0001', hint = 'customer';
  end if;
  if jsonb_typeof(p_cart) is distinct from 'array' or jsonb_array_length(p_cart) not between 1 and 60 then
    raise exception 'Your cart is empty.' using errcode = 'P0001', hint = 'customer';
  end if;

  -- One checkout at a time for each customer: a double tap waits here, then finds the first order.
  perform pg_advisory_xact_lock(hashtextextended('orders:' || p_user::text, 0));

  -- The same key always means the same order. The cart is compared in a fixed order.
  select md5(coalesce(jsonb_agg(jsonb_build_object('p', l->>'productId', 'o', coalesce(l->>'option', ''), 'q', l->'qty')
                       order by l->>'productId', coalesce(l->>'option', ''), l->>'qty'), '[]'::jsonb)::text || '|' || v_method)
    into v_hash
    from jsonb_array_elements(p_cart) l;
  select * into v_existing from public.orders where user_id = p_user and order_key = p_key;
  if found then
    if v_existing.cart_hash is distinct from v_hash then
      raise exception 'This checkout was already used for a different cart. Refresh the page and try again.'
        using errcode = 'P0001', hint = 'key_reused';
    end if;
    return jsonb_build_object('id', v_existing.id, 'ref', v_existing.ref, 'total', v_existing.total,
      'payment_method', v_existing.payment_method, 'checkout_url', v_existing.checkout_url,
      'status', v_existing.status, 'payment_status', v_existing.payment_status, 'repeat', true);
  end if;

  -- Tidy up holds that ran out, so their stock is free again.
  perform public.release_expired_holds();

  if (select count(*) from public.orders
       where user_id = p_user and stock_taken and hold_until is not null and status = 'new' and payment_status <> 'paid') >= 3 then
    raise exception 'You already have 3 orders waiting for payment or confirmation. Finish one first, or message us on WhatsApp.'
      using errcode = 'P0001', hint = 'customer';
  end if;

  select s.data into v_settings from public.settings s where s.id = 1;
  v_settings := coalesce(v_settings, '{}'::jsonb);
  if v_fulfil = 'pickup' and not coalesce((v_settings->>'pickup')::boolean, true) then
    raise exception 'Pickup is not available right now. Choose delivery.' using errcode = 'P0001', hint = 'customer';
  end if;

  -- Each line must name a real product id before anything is locked.
  for v_line in select value from jsonb_array_elements(p_cart) loop
    if jsonb_typeof(v_line) is distinct from 'object'
       or coalesce(v_line->>'productId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Something in your cart is no longer in the shop. Remove it and try again.' using errcode = 'P0001', hint = 'customer';
    end if;
  end loop;

  -- Lock the products in a fixed order, so two orders can never wait on each other.
  perform 1 from public.products p
   where p.id in (select (l->>'productId')::uuid from jsonb_array_elements(p_cart) l)
   order by p.id for update;

  for v_line in select value from jsonb_array_elements(p_cart) loop
    select * into v_p from public.products p where p.id = (v_line->>'productId')::uuid and p.published;
    if not found then
      raise exception 'Something in your cart is no longer in the shop. Remove it and try again.' using errcode = 'P0001', hint = 'customer';
    end if;
    if jsonb_typeof(v_line->'qty') is distinct from 'number' then
      raise exception 'Check the quantity for %.', v_p.name using errcode = 'P0001', hint = 'customer';
    end if;
    v_qty := (v_line->>'qty')::numeric;
    if v_qty <> trunc(v_qty) or v_qty < v_p.min_qty or v_qty > 1000 then
      raise exception 'Check the quantity for %.', v_p.name using errcode = 'P0001', hint = 'customer';
    end if;
    v_opt := nullif(v_line->>'option', '');
    if v_opt is not null and length(v_opt) > 80 then v_opt := left(v_opt, 81); end if;
    if v_opt is not null and not exists (select 1 from jsonb_array_elements(v_p.options) o where o->>'name' = v_opt) then
      raise exception 'Choose an available option for %.', v_p.name using errcode = 'P0001', hint = 'customer';
    end if;
    if jsonb_array_length(v_p.options) > 0 and v_opt is null then
      raise exception 'Choose an option for %.', v_p.name using errcode = 'P0001', hint = 'customer';
    end if;
    if v_p.price is null then v_unpriced := true; else v_subtotal := v_subtotal + v_p.price * v_qty; end if;
    if v_p.sample then v_sample := true; end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_p.id, 'name', v_p.name, 'option', v_opt, 'qty', v_qty::int, 'unit', v_p.unit, 'price', v_p.price));
  end loop;

  -- Several lines of one product (different colours) share one stock number.
  for r in
    select (i->>'product_id')::uuid as id, sum((i->>'qty')::int) as qty from jsonb_array_elements(v_items) i group by 1 order by 1
  loop
    select * into v_p from public.products p where p.id = r.id;
    if v_p.stock is not null and r.qty > v_p.stock then
      if v_p.stock = 0 then
        raise exception '% is sold out.', v_p.name using errcode = 'P0001', hint = 'customer';
      end if;
      raise exception 'Only % left of %.', v_p.stock, v_p.name using errcode = 'P0001', hint = 'customer';
    end if;
  end loop;

  if v_method = 'hubtel' and v_sample then
    raise exception 'We still have to confirm a price in your cart. Choose WhatsApp and we will do it with you.' using errcode = 'P0001', hint = 'customer';
  end if;
  if v_method = 'hubtel' and v_unpriced then
    raise exception 'Some items still need a price. Choose WhatsApp and we will confirm it with you.' using errcode = 'P0001', hint = 'customer';
  end if;

  v_subtotal := round(v_subtotal, 2);
  if v_fulfil = 'pickup' then v_fee := 0;
  else
    select (z->>'fee')::numeric into v_fee from jsonb_array_elements(coalesce(v_settings->'zones', '[]'::jsonb)) z
     where z->>'name' = v_area limit 1;
  end if;
  v_total := round(v_subtotal + coalesce(v_fee, 0), 2);

  -- The customer must have seen this total. If prices changed, tell them first.
  if p_expected_total is not null and abs(p_expected_total - v_total) > 0.004 then
    raise exception 'The price changed since you added this to your cart.' using errcode = 'P0001', hint = 'price_changed', detail = v_total::text;
  end if;

  insert into public.orders (user_id, order_key, cart_hash, ref, token, callback_token, customer_name, phone, fulfilment, area, address,
                             note, items, subtotal, delivery_fee, total, payment_method, payment_status, status, stock_taken, hold_until)
  values (p_user, p_key, v_hash, p_ref, p_token, p_callback_token, v_name, v_phone, v_fulfil, v_area, v_address,
          v_note, v_items, v_subtotal, v_fee, v_total, v_method, case when v_method = 'hubtel' then 'pending' else 'unpaid' end, 'new', false,
          now() + case when v_method = 'hubtel' then interval '30 minutes' else interval '24 hours' end)
  returning id into v_id;

  v_short := public._take_stock(v_id);
  if v_short is not null then
    raise exception '% is sold out.', v_short using errcode = 'P0001', hint = 'customer';
  end if;

  return jsonb_build_object('id', v_id, 'ref', p_ref, 'total', v_total, 'payment_method', v_method,
    'checkout_url', null, 'status', 'new', 'payment_status', case when v_method = 'hubtel' then 'pending' else 'unpaid' end, 'repeat', false);
end $$;

-- 5. Team changes to an order go through this checked function only ----------------------------------------------
--    Staff: move an order through confirmed, ready and completed. Owner: also cancel, and mark a WhatsApp order paid.
create or replace function public.set_order_status(p_order uuid, p_status text default null, p_payment text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text := public.admin_role();
  o public.orders;
  v_short text;
begin
  if v_role is null then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  p_status := coalesce(p_status, o.status);
  p_payment := coalesce(p_payment, o.payment_status);
  if p_status not in ('new', 'confirmed', 'ready', 'completed', 'cancelled') or p_payment not in ('unpaid', 'pending', 'paid', 'failed') then
    raise exception 'Choose a valid status.' using errcode = 'P0001';
  end if;
  if o.status = 'cancelled' and p_status <> 'cancelled' then
    raise exception 'A cancelled order cannot be opened again. Ask the customer to order again.' using errcode = 'P0001';
  end if;
  if p_payment <> o.payment_status then
    if v_role <> 'owner' then raise exception 'Only the owner can change a payment.' using errcode = '42501'; end if;
    if o.payment_method <> 'whatsapp' or p_payment <> 'paid' then
      raise exception 'Online payments are updated by Hubtel only. You can mark a WhatsApp order as paid.' using errcode = 'P0001';
    end if;
  end if;
  if p_status <> o.status and v_role <> 'owner' and p_status not in ('confirmed', 'ready', 'completed') then
    raise exception 'Only the owner can cancel an order or move it back to new.' using errcode = '42501';
  end if;

  if p_status = 'cancelled' then
    perform public._return_stock(p_order);
    update public.orders set status = 'cancelled', hold_until = null where id = p_order;
    return;
  end if;
  -- Confirming or marking paid makes the hold permanent. If the hold had ended, take the stock again now.
  if p_status <> 'new' or p_payment = 'paid' then
    v_short := public._take_stock(p_order);
    if v_short is not null then
      raise exception 'There is not enough % in stock for this order. Change the stock count first.', v_short using errcode = 'P0001';
    end if;
    update public.orders set hold_until = null, hold_ended_at = null where id = p_order;
  end if;
  update public.orders
     set status = p_status,
         payment_status = p_payment,
         payment_note = case when p_payment = 'paid' and o.payment_status <> 'paid' then 'Marked as paid by the owner.' else payment_note end
   where id = p_order;
end $$;

-- 6. Payments: only the server calls this, after it has checked the Hubtel message ---------------------------------
create or replace function public.record_payment(
  p_ref text, p_event_id text, p_success boolean, p_amount numeric, p_verified boolean, p_note text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_short text;
  v_note text := left(coalesce(p_note, ''), 200);
begin
  insert into public.payment_events (provider, event_id, ref, success, amount, note)
  values ('hubtel', left(p_event_id, 200), left(p_ref, 40), p_success, p_amount, v_note)
  on conflict (provider, event_id) do nothing;
  if not found then return 'duplicate'; end if;

  select * into o from public.orders where ref = p_ref for update;
  if not found then return 'no_order'; end if;
  if o.payment_status = 'paid' then return 'already_paid'; end if;   -- a late "failed" never undoes a payment

  if not p_success then
    update public.orders set payment_status = 'failed', payment_note = 'Hubtel reported that the payment did not go through.' where id = o.id;
    return 'failed';
  end if;
  if p_amount is null or p_amount + 0.001 < o.total then
    update public.orders
       set payment_status = 'pending',
           needs_attention = format('Needs checking: Hubtel reported %s for a total of %s.', coalesce(p_amount::text, 'no amount'), o.total),
           payment_note = 'Check this payment in Hubtel before sending anything.'
     where id = o.id;
    return 'low_amount';
  end if;
  if not p_verified then
    update public.orders
       set payment_status = 'pending',
           needs_attention = 'Needs checking: Hubtel''s status check did not confirm this payment.',
           payment_note = 'Check this payment in Hubtel before sending anything.'
     where id = o.id;
    return 'unverified';
  end if;
  if o.status = 'cancelled' then
    update public.orders set payment_status = 'paid', payment_note = v_note,
           needs_attention = 'Paid, needs attention: this order was cancelled. Refund it or arrange the goods.'
     where id = o.id;
    return 'paid_attention';
  end if;
  -- If the hold ended before the money came, try to take the stock again.
  v_short := public._take_stock(o.id);
  if v_short is not null then
    update public.orders set payment_status = 'paid', payment_note = v_note, hold_until = null,
           needs_attention = format('Paid, needs attention: not enough %s left in stock.', v_short)
     where id = o.id;
    return 'paid_attention';
  end if;
  update public.orders
     set payment_status = 'paid', payment_note = v_note, hold_until = null, hold_ended_at = null, needs_attention = '',
         status = case when status = 'new' then 'confirmed' else status end
   where id = o.id;
  return 'paid';
end $$;

-- When Hubtel cannot start a payment, the server cancels the order and frees its stock.
create or replace function public.system_cancel_order(p_order uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._return_stock(p_order);
  update public.orders set status = 'cancelled', payment_status = 'failed', payment_note = left(coalesce(p_note, ''), 200), hold_until = null
   where id = p_order and payment_status <> 'paid';
end $$;

-- 7. Who may call what ---------------------------------------------------------------------------------------------
revoke execute on function public._take_stock(uuid), public._return_stock(uuid), public.release_expired_holds(),
  public.create_order(uuid, uuid, jsonb, jsonb, numeric, text, text, text),
  public.record_payment(text, text, boolean, numeric, boolean, text), public.system_cancel_order(uuid, text)
  from public, anon, authenticated;
grant execute on function public._take_stock(uuid), public._return_stock(uuid), public.release_expired_holds(),
  public.create_order(uuid, uuid, jsonb, jsonb, numeric, text, text, text),
  public.record_payment(text, text, boolean, numeric, boolean, text), public.system_cancel_order(uuid, text)
  to service_role;
revoke execute on function public.set_order_status(uuid, text, text) from public, anon;
grant execute on function public.set_order_status(uuid, text, text) to authenticated, service_role;

-- The team can no longer change order rows directly, only through set_order_status.
drop policy if exists "owner updates orders" on public.orders;
revoke update on public.orders from authenticated;
grant select (needs_attention, hold_until, hold_ended_at) on public.orders to authenticated;

commit;

-- 8. Every 5 minutes, end holds that ran out. Needs the pg_cron extension (Database > Extensions in the dashboard).
--    If pg_cron is off, this does nothing, and holds are still tidied up every time an order is placed.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('release-expired-holds', '*/5 * * * *', 'select public.release_expired_holds()');
  end if;
end $$;

-- Undo (only if you must):
-- select cron.unschedule('release-expired-holds');   -- if pg_cron was on
-- drop function public.create_order(uuid, uuid, jsonb, jsonb, numeric, text, text, text), public.set_order_status(uuid, text, text),
--   public.record_payment(text, text, boolean, numeric, boolean, text), public.system_cancel_order(uuid, text),
--   public.release_expired_holds(), public._take_stock(uuid), public._return_stock(uuid);
-- Then re-create sync_stock and the orders_stock trigger from setup.sql, and the "owner updates orders" policy with
-- grant update (status, payment_status) on public.orders to authenticated.
-- The new columns and payment_events can stay; they do no harm.
