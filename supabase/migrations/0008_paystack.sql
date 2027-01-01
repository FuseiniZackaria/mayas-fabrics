-- 0008: Paystack payments.
--  * Orders can be paid with 'paystack'. Old orders that say 'hubtel' stay valid and still open, but no new ones can be made.
--  * Every try to pay is saved in payment_attempts BEFORE Paystack is called, and is settled only once.
--  * Only the server can record a payment, after asking Paystack directly.
--  * Anything unusual (wrong amount, paid twice, paid too late, refund) is saved and the order says "Needs checking".
-- Safe for existing data: only adds a table and replaces functions. No order, product or customer is changed.
-- Run after 0007. Running it again does no harm. It can be run before or after the new website code goes live.
-- To undo: see the end of this file.

begin;

-- 1. Payment methods ------------------------------------------------------------------------------------------------
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check check (payment_method in ('paystack', 'whatsapp', 'hubtel'));

-- 2. Every try to pay -------------------------------------------------------------------------------------------------
-- No card details, phone numbers or reusable payment codes are kept here.
create table if not exists public.payment_attempts (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  reference text not null unique check (reference ~ '^[A-Za-z0-9.=-]{8,60}$'),
  mode text not null check (mode in ('test', 'live')),
  amount bigint not null check (amount > 0),     -- what we asked for, in pesewas (GH₵ 1 = 100)
  currency text not null default 'GHS',
  status text not null default 'starting'
    check (status in ('starting', 'open', 'not_started', 'failed', 'paid', 'needs_checking')),
  url text,                                      -- Paystack's payment page
  transaction_id text,                           -- Paystack's own number. Text, because it can be a very large number.
  paid_amount bigint,
  paid_currency text,
  channel text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_attempts_order on public.payment_attempts (order_id, id desc);
create unique index if not exists payment_attempts_transaction on public.payment_attempts (mode, transaction_id) where transaction_id is not null;
alter table public.payment_attempts enable row level security;
revoke all on public.payment_attempts from anon, authenticated;
grant select on public.payment_attempts to authenticated;
grant all on public.payment_attempts to service_role;
drop policy if exists "owner reads payment attempts" on public.payment_attempts;
create policy "owner reads payment attempts" on public.payment_attempts for select to authenticated using ((select public.is_owner()));

-- 3. create_order: the same as in 0004, with Paystack in place of the old payment company -----------------------------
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
  if v_method is null or v_method not in ('paystack', 'whatsapp') then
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

  if v_method = 'paystack' and v_sample then
    raise exception 'We still have to confirm a price in your cart. Choose WhatsApp and we will do it with you.' using errcode = 'P0001', hint = 'customer';
  end if;
  if v_method = 'paystack' and v_unpriced then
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
          v_note, v_items, v_subtotal, v_fee, v_total, v_method, case when v_method = 'paystack' then 'pending' else 'unpaid' end, 'new', false,
          now() + case when v_method = 'paystack' then interval '30 minutes' else interval '24 hours' end)
  returning id into v_id;

  v_short := public._take_stock(v_id);
  if v_short is not null then
    raise exception '% is sold out.', v_short using errcode = 'P0001', hint = 'customer';
  end if;

  return jsonb_build_object('id', v_id, 'ref', p_ref, 'total', v_total, 'payment_method', v_method,
    'checkout_url', null, 'status', 'new', 'payment_status', case when v_method = 'paystack' then 'pending' else 'unpaid' end, 'repeat', false);
end $$;

-- 4. set_order_status: the same as in 0004, with a neutral message -----------------------------------------------------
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
      raise exception 'Online payments are updated by the payment company only. You can mark a WhatsApp order as paid.' using errcode = 'P0001';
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

-- 5. Small helpers -----------------------------------------------------------------------------------------------------
create or replace function public._cedis(p_pesewas bigint) returns text
language sql immutable set search_path = '' as $$ select 'GH₵ ' || to_char(p_pesewas / 100.0, 'FM999,999,999,990.00') $$;

-- Adds a message for the owner. Messages are kept side by side, so a new one never hides an older one.
-- p_replace: messages that start with this text are replaced (used for refund progress).
create or replace function public._flag_order(p_order uuid, p_text text, p_replace text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders o set needs_attention = left(array_to_string(array(
      select x from unnest(string_to_array(nullif(o.needs_attention, ''), ' | ')) x
       where x <> p_text and (p_replace is null or left(x, length(p_replace)) <> p_replace)
    ) || p_text, ' | '), 1000)
   where o.id = p_order;
end $$;

-- 6. Before Paystack is called -------------------------------------------------------------------------------------------
-- Gives the open payment page back if there is one, or saves a new attempt. Never two open attempts for one order.
create or replace function public.begin_payment(p_order uuid, p_reference text, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  a public.payment_attempts;
  v_amount bigint;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.payment_method <> 'paystack' then return jsonb_build_object('state', 'closed'); end if;
  if o.payment_status = 'paid' then return jsonb_build_object('state', 'paid'); end if;
  if o.needs_attention <> '' then return jsonb_build_object('state', 'checking'); end if;
  if o.status <> 'new' then return jsonb_build_object('state', 'closed'); end if;
  if not o.stock_taken or o.hold_ended_at is not null or o.hold_until is null or o.hold_until <= now() then
    return jsonb_build_object('state', 'ended');
  end if;

  select * into a from public.payment_attempts where order_id = p_order and mode = p_mode and status in ('starting', 'open') order by id desc limit 1;
  if found then
    if a.status = 'open' then return jsonb_build_object('state', 'open', 'reference', a.reference, 'url', a.url); end if;
    if a.created_at > now() - interval '30 seconds' then return jsonb_build_object('state', 'starting'); end if;
    update public.payment_attempts set status = 'not_started', updated_at = now() where id = a.id;   -- its request died half way
  end if;
  if (select count(*) from public.payment_attempts where order_id = p_order) >= 10 then return jsonb_build_object('state', 'closed'); end if;

  v_amount := round(o.total * 100)::bigint;      -- total has exactly 2 decimals, so this is exact
  insert into public.payment_attempts (order_id, reference, mode, amount) values (p_order, p_reference, p_mode, v_amount);
  update public.orders set payment_status = 'pending', payment_note = '' where id = p_order;
  return jsonb_build_object('state', 'new', 'reference', p_reference, 'amount', v_amount, 'currency', 'GHS');
end $$;

-- Paystack could not start the payment. If this was the order's only try, the order is cancelled and its stock returned.
create or replace function public.payment_not_started(p_reference text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
  o public.orders;
begin
  select order_id into v_order from public.payment_attempts where reference = p_reference;
  if not found then return 'no_attempt'; end if;
  select * into o from public.orders where id = v_order for update;
  update public.payment_attempts set status = 'not_started', updated_at = now() where reference = p_reference and status = 'starting';
  if not found then return 'kept'; end if;
  if o.status <> 'new' or o.payment_status = 'paid'
     or exists (select 1 from public.payment_attempts where order_id = v_order and status <> 'not_started') then return 'kept'; end if;
  perform public._return_stock(v_order);
  update public.orders set status = 'cancelled', payment_status = 'failed', hold_until = null,
         payment_note = 'Paystack could not start the payment. Nothing was charged.' where id = v_order;
  return 'cancelled';
end $$;

-- 7. After our server asked Paystack about one reference ------------------------------------------------------------------
-- The only place an online order becomes paid. The webhook and the order page both end here. The order row is locked
-- first, so two checks at the same moment wait for each other, and the second one finds the payment already settled.
create or replace function public.settle_payment(
  p_reference text, p_status text, p_transaction text, p_amount bigint, p_currency text, p_channel text, p_mode text, p_paid_at timestamptz
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
  o public.orders;
  a public.payment_attempts;
  v_wrong text;
  v_late boolean;
  v_short text;
  v_test text := case when p_mode = 'test' then 'TEST payment, no real money. ' else '' end;
begin
  select order_id into v_order from public.payment_attempts where reference = p_reference;
  if not found then return 'no_attempt'; end if;
  select * into o from public.orders where id = v_order for update;
  select * into a from public.payment_attempts where reference = p_reference for update;
  if a.status in ('paid', 'needs_checking') then return 'already'; end if;      -- settled once, for good

  if p_status in ('success', 'reversed') then
    update public.payment_attempts set transaction_id = left(p_transaction, 40), paid_amount = p_amount, paid_currency = left(upper(p_currency), 8),
           channel = left(p_channel, 40), paid_at = coalesce(p_paid_at, now()), updated_at = now() where id = a.id;

    v_wrong := case
      when p_status = 'reversed' then 'Paystack says this payment was paid and then returned'
      when p_mode is distinct from a.mode then 'this was a ' || coalesce(p_mode, 'unknown') || ' payment, but the shop asked for a ' || a.mode || ' payment'
      when upper(p_currency) is distinct from a.currency then 'paid in ' || coalesce(upper(left(p_currency, 8)), 'an unknown currency') || ', not GHS'
      when p_amount is distinct from a.amount then 'Paystack received ' || coalesce(public._cedis(p_amount), 'no amount') || ', but the order is ' || public._cedis(a.amount)
    end;
    if v_wrong is not null then
      update public.payment_attempts set status = 'needs_checking' where id = a.id;
      perform public._flag_order(o.id, 'Needs checking: ' || v_wrong || '. Payment ' || p_reference || '. Look at it in Paystack before sending anything.');
      update public.orders set payment_status = 'pending' where id = o.id and payment_status <> 'paid';
      return 'needs_checking';
    end if;

    if o.payment_status = 'paid' then
      update public.payment_attempts set status = 'needs_checking' where id = a.id;
      perform public._flag_order(o.id, 'Needs checking: this order was paid twice. Return the second payment of ' || public._cedis(p_amount) || ', ' || p_reference || ', in Paystack.');
      return 'needs_checking';
    end if;

    update public.payment_attempts set status = 'paid' where id = a.id;
    if o.status = 'cancelled' then
      update public.orders set payment_status = 'paid', payment_note = v_test || 'Paystack ' || p_reference where id = o.id;
      perform public._flag_order(o.id, 'Needs checking: paid, but this order was already cancelled. Return the money in Paystack or arrange the goods.');
      return 'needs_checking';
    end if;

    v_late := o.hold_ended_at is not null or (o.hold_until is not null and coalesce(p_paid_at, now()) > o.hold_until);
    v_short := public._take_stock(o.id);          -- does nothing when the stock is still held
    if v_late or v_short is not null then
      update public.orders set payment_status = 'paid', payment_note = v_test || 'Paystack ' || p_reference, hold_until = null where id = o.id;
      perform public._flag_order(o.id, case when v_short is not null
        then 'Needs checking: paid after the time to pay ended, and there is not enough ' || v_short || ' left. Return the money in Paystack or agree something else.'
        else 'Needs checking: paid after the time to pay ended. The stock was still there and is held again. Confirm the order if all is well.' end);
      return 'needs_checking';
    end if;
    update public.orders set payment_status = 'paid', payment_note = v_test || 'Paystack ' || p_reference, hold_until = null, hold_ended_at = null,
           status = case when status = 'new' then 'confirmed' else status end where id = o.id;
    return 'paid';
  end if;

  if p_status = 'failed' then
    -- The customer may still try again on the same Paystack page, so a failed attempt can become paid later.
    update public.payment_attempts set status = 'failed', updated_at = now() where id = a.id;
    if o.payment_status = 'pending' and o.needs_attention = ''
       and not exists (select 1 from public.payment_attempts where order_id = o.id and id > a.id and status in ('starting', 'open')) then
      update public.orders set payment_status = 'failed', payment_note = 'Paystack said the payment did not go through.' where id = o.id;
    end if;
    return 'failed';
  end if;
  return 'waiting';                               -- abandoned, ongoing, pending...: nothing is decided yet
end $$;

-- 8. Refund messages from Paystack. Each message is kept once, and the order shows the latest news.
create or replace function public.record_refund(p_reference text, p_event_id text, p_state text, p_amount bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
begin
  select order_id into v_order from public.payment_attempts where reference = p_reference;
  insert into public.payment_events (provider, event_id, ref, success, amount, note)
  values ('paystack', left(p_event_id, 200), left(coalesce(p_reference, ''), 60), p_state = 'processed', p_amount / 100.0,
          'Refund ' || p_state || case when v_order is null then '. No order matches this payment.' else '' end)
  on conflict (provider, event_id) do nothing;
  if not found then return 'duplicate'; end if;
  if v_order is null then return 'no_attempt'; end if;
  perform 1 from public.orders where id = v_order for update;
  -- An older "on its way" message that arrives late must not replace the final result.
  if p_state in ('pending', 'processing') and exists (select 1 from public.orders where id = v_order
       and (needs_attention like '%Refund processed: ' || public._cedis(p_amount) || '%' or needs_attention like '%Refund failed: ' || public._cedis(p_amount) || '%')) then return 'old'; end if;
  perform public._flag_order(v_order, 'Refund ' || p_state || ': ' || coalesce(public._cedis(p_amount), 'amount unknown') || ', ' || p_reference || '.', 'Refund ');
  return 'flagged';
end $$;

-- 9. The owner has looked at a "Needs checking" order --------------------------------------------------------------------
create or replace function public.clear_attention(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can do this.' using errcode = '42501'; end if;
  update public.orders set needs_attention = '' where id = p_order;
end $$;

-- 10. The old payment company's functions are no longer used ---------------------------------------------------------------
drop function if exists public.record_payment(text, text, boolean, numeric, boolean, text);
drop function if exists public.system_cancel_order(uuid, text);

-- 11. Who may call what ------------------------------------------------------------------------------------------------------
revoke execute on function public._cedis(bigint), public._flag_order(uuid, text, text), public.begin_payment(uuid, text, text),
  public.payment_not_started(text), public.settle_payment(text, text, text, bigint, text, text, text, timestamptz),
  public.record_refund(text, text, text, bigint), public.create_order(uuid, uuid, jsonb, jsonb, numeric, text, text, text)
  from public, anon, authenticated;
grant execute on function public._cedis(bigint), public._flag_order(uuid, text, text), public.begin_payment(uuid, text, text),
  public.payment_not_started(text), public.settle_payment(text, text, text, bigint, text, text, text, timestamptz),
  public.record_refund(text, text, text, bigint), public.create_order(uuid, uuid, jsonb, jsonb, numeric, text, text, text)
  to service_role;
revoke execute on function public.clear_attention(uuid), public.set_order_status(uuid, text, text) from public, anon;
grant execute on function public.clear_attention(uuid), public.set_order_status(uuid, text, text) to authenticated, service_role;

commit;

-- Lets the site see the new table and functions straight away
notify pgrst, 'reload schema';

-- Undo (only if you must, and only while no order has payment_method 'paystack'):
-- drop function public.begin_payment(uuid, text, text), public.payment_not_started(text),
--   public.settle_payment(text, text, text, bigint, text, text, text, timestamptz), public.record_refund(text, text, text, bigint),
--   public.clear_attention(uuid), public._flag_order(uuid, text, text), public._cedis(bigint);
-- drop table public.payment_attempts;
-- Then run 0004_orders_and_stock.sql again. It puts back the older create_order, set_order_status and payment functions.
