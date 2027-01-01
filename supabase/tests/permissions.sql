-- Database permission and order tests.
-- Run ONLY on a separate test database (never the live shop), after setup.sql, seed.sql and every migration.
-- Everything happens inside one transaction that is rolled back at the end, so nothing is kept.
-- Each check prints "ok: ..." or stops with "FAIL: ...".

begin;

create schema if not exists t;
grant usage on schema t to anon, authenticated, service_role;

create function t.act(p_role text, p_user uuid default null, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims',
    case when p_role = 'postgres' then '{}' else json_build_object('sub', p_user, 'role', p_role, 'aal', p_aal,
      'user_metadata', json_build_object('role', 'owner'))::text end, true);
  if p_role <> 'postgres' then execute format('set local role %I', p_role); end if;
end $$;

create function t.refused(p_sql text, p_name text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute p_sql; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL (should be refused): %', p_name; end if;
  raise notice 'ok: %', p_name;
end $$;

create function t.check(p_ok boolean, p_name text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FAIL: %', p_name; end if;
  raise notice 'ok: %', p_name;
end $$;

create function t.n(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin execute 'select count(*) from (' || p_sql || ') q' into n; return n; end $$;

grant execute on all functions in schema t to anon, authenticated, service_role;

-- Fixtures -----------------------------------------------------------------------------------------------------------
create temporary table ids (k text primary key, v uuid);
grant select on ids to anon, authenticated, service_role;
insert into ids values ('a', gen_random_uuid()), ('b', gen_random_uuid()), ('o', gen_random_uuid()), ('s', gen_random_uuid()),
  ('u', gen_random_uuid()), ('p1', gen_random_uuid()), ('p2', gen_random_uuid()), ('p3', gen_random_uuid());
create function t.id(k text) returns uuid language sql stable as $$ select v from ids where ids.k = id.k $$;
grant execute on function t.id(text) to anon, authenticated, service_role;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.id('a'), 'a@test.invalid', now(), '{"name":"A","role":"owner"}'),
  (t.id('b'), 'b@test.invalid', now(), '{"name":"B"}'),
  (t.id('o'), 'owner@test.invalid', now(), '{"name":"Owner"}'),
  (t.id('s'), 'staff@test.invalid', now(), '{"name":"Staff"}'),
  (t.id('u'), 'unconfirmed@test.invalid', null, '{"name":"U"}');
insert into public.admins (user_id, role) values (t.id('o'), 'owner'), (t.id('s'), 'staff');
insert into public.products (id, slug, name, category, price, stock, unit, min_qty, published, options) values
  (t.id('p1'), 't-last-piece', 'Test last piece', 'Materials', 100, 1, 'yard', 1, true, '[]'),
  (t.id('p2'), 't-hidden', 'Test hidden', 'Materials', 50, 10, 'yard', 1, false, '[]'),
  (t.id('p3'), 't-colours', 'Test colours', 'Materials', 20, 5, 'yard', 1, true, '[{"name":"Red"},{"name":"Blue"}]');
update public.security_settings set require_admin_mfa = true where id = 1;

-- An order for B, made the server's way
select t.act('service_role');
select public.create_order(t.id('b'), gen_random_uuid(), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Red', 'qty', 1)),
  '{"payment_method":"whatsapp","fulfilment":"pickup","customer_name":"B","phone":"0551234567"}', null, 'MFTESTB', repeat('x', 36), repeat('y', 48));

-- Visitors --------------------------------------------------------------------------------------------------------------
select t.act('anon');
select t.refused('select * from public.orders', 'a visitor cannot read orders');
select t.refused('select * from public.admins', 'a visitor cannot read staff');
select t.refused('select * from public.activity_log', 'a visitor cannot read the activity log');
select t.refused('select public.my_role()', 'a visitor cannot ask for a role');
select t.check(t.n('select 1 from public.products where id = t.id(''p2'')') = 0, 'a visitor cannot see a hidden product');

-- Customer A ------------------------------------------------------------------------------------------------------------
select t.act('authenticated', t.id('a'));
select t.check(t.n('select 1 from public.orders where ref = ''MFTESTB''') = 0, 'customer A cannot read customer B''s order');
select t.check(public.my_role() is null, 'role: owner in user_metadata gives no role');
select t.check(not public.is_owner() and not public.is_team(), 'role: owner in user_metadata gives no access');
update public.products set price = 1, stock = 999 where id = t.id('p1');
select t.refused('update public.orders set status = ''completed'' where ref = ''MFTESTB''', 'a customer cannot change an order row');
select t.refused('update public.orders set payment_status = ''paid''', 'a customer cannot mark an order paid');
select t.refused('select public.set_order_status((select id from public.orders limit 1), ''completed'')', 'a customer cannot use the order status function');
select t.refused('insert into public.admins (user_id, role) values (t.id(''a''), ''owner'')', 'a customer cannot add themselves to admins');
select t.refused('select public.create_order(t.id(''a''), gen_random_uuid(), ''[]'', ''{}'', null, ''x'', ''x'', ''x'')', 'a customer cannot call create_order directly');
select t.refused('select public.settle_payment(''MFTESTB-0123456789'', ''success'', ''1'', 999, ''GHS'', ''card'', ''test'', now())', 'a customer cannot record a payment');
select t.refused('select public.begin_payment((select id from public.orders limit 1), ''MFTESTB-0123456789'', ''test'')', 'a customer cannot start a payment in the database');
select t.refused('select public.payment_not_started(''MFTESTB-0123456789'')', 'a customer cannot close a payment in the database');
select t.refused('select public.record_refund(''MFTESTB-0123456789'', ''e'', ''processed'', 1)', 'a customer cannot record a refund');
select t.refused('select public.clear_attention((select id from public.orders limit 1))', 'a customer cannot clear a "Needs checking" note');
select t.refused('insert into public.payment_attempts (reference) values (''x'')', 'a customer cannot add a payment');
select t.check(t.n('select 1 from public.payment_attempts') = 0, 'a customer cannot read payments');
select t.refused('select user_id from public.reviews', 'nobody can read which account wrote a rating');
select t.refused('select public.hit_rate_limit(''x'', 1, 60)', 'a customer cannot touch the rate limiter');
select t.check(t.n('select 1 from public.activity_log') = 0, 'a customer cannot read the activity log');
select t.act('postgres');
select t.check((select price = 100 and stock = 1 from public.products where id = t.id('p1')), 'a customer cannot change a price or stock');
select t.check((select status = 'new' and payment_status = 'unpaid' from public.orders where ref = 'MFTESTB'), 'order status and payment unchanged');

-- Owner with only a password (aal1) --------------------------------------------------------------------------------------
select t.act('authenticated', t.id('o'), 'aal1');
select t.check(public.my_role() = 'owner', 'my_role works before MFA');
select t.check(t.n('select 1 from public.orders') = 0, 'owner without MFA sees no orders');
select t.check(t.n('select 1 from public.activity_log') = 0, 'owner without MFA sees no activity log');
update public.products set price = 5 where id = t.id('p1');
select t.refused('select public.set_order_status((select id from public.orders where ref = ''MFTESTB''), ''confirmed'')', 'owner without MFA cannot change an order');
select t.act('postgres');
select t.check((select price = 100 from public.products where id = t.id('p1')), 'owner without MFA cannot change a price');

-- Staff with MFA -------------------------------------------------------------------------------------------------------------
select t.act('authenticated', t.id('s'), 'aal2');
select t.check(t.n('select 1 from public.orders') >= 1, 'staff with MFA can read orders');
select t.check(t.n('select 1 from public.products where id = t.id(''p2'')') = 1, 'staff can read hidden products');
update public.products set price = 1 where id = t.id('p1');
update public.settings set data = '{}' where id = 1;
select t.refused('select public.set_order_status((select id from public.orders where ref = ''MFTESTB''), null, ''paid'')', 'staff cannot mark an order paid');
select t.refused('select public.set_order_status((select id from public.orders where ref = ''MFTESTB''), ''cancelled'')', 'staff cannot cancel an order');
select t.refused('insert into public.admins (user_id) values (t.id(''a''))', 'staff cannot add staff');
select t.refused('select public.add_team_member(t.id(''a''), t.id(''s''))', 'staff cannot call the add-staff function');
select t.check(t.n('select 1 from public.activity_log') = 0, 'staff cannot read the activity log');
select public.set_order_status((select id from public.orders where ref = 'MFTESTB'), 'confirmed');
select t.act('postgres');
select t.check((select price = 100 from public.products where id = t.id('p1')), 'staff cannot change a price');
select t.check((select data <> '{}'::jsonb from public.settings where id = 1), 'staff cannot change shop details');
select t.check((select status = 'confirmed' from public.orders where ref = 'MFTESTB'), 'staff can move an order to confirmed');

-- Removing staff ends access at once ----------------------------------------------------------------------------------------
select t.act('service_role');
select t.check(public.remove_team_member(t.id('s'), t.id('o')) = 'removed', 'owner removes staff');
select t.act('authenticated', t.id('s'), 'aal2');
select t.check(t.n('select 1 from public.orders') = 0, 'removed staff with an old session sees no orders');
select t.check(public.my_role() is null, 'removed staff has no role');

-- The last owner ---------------------------------------------------------------------------------------------------------------
select t.act('service_role');
select t.refused('delete from public.admins where user_id = t.id(''o'')', 'the last owner cannot be removed');
select t.refused('update public.admins set role = ''staff'' where user_id = t.id(''o'')', 'the last owner cannot be demoted');
select t.act('postgres');
select t.refused('delete from auth.users where id = t.id(''o'')', 'the last owner cannot delete her account');

-- Owner with MFA ------------------------------------------------------------------------------------------------------------------
select t.act('authenticated', t.id('o'), 'aal2');
select t.check(t.n('select 1 from public.orders') >= 1, 'owner with MFA reads orders');
select t.check(t.n('select 1 from public.activity_log') >= 1, 'owner with MFA reads the activity log');
select t.refused('update public.activity_log set actor_label = ''x''', 'nobody can edit the activity log');
select t.refused('delete from public.activity_log', 'nobody can delete the activity log');
select t.check(t.n('select 1 from public.activity_log where entity = ''orders'' and (new_values ? ''token'' or new_values ? ''phone'' or new_values ? ''callback_token'')') = 0,
  'the activity log holds no order keys or phone numbers');
select t.check(t.n('select 1 from public.activity_log where entity = ''orders'' and actor_label = ''staff@test.invalid''') >= 1, 'the activity log names the staff member');

-- Checkout rules (the server calls create_order) ---------------------------------------------------------------------------------
select t.act('postgres');
create function t.order_for(p_user uuid, p_cart jsonb, p_method text default 'whatsapp', p_key uuid default gen_random_uuid(), p_total numeric default null)
returns jsonb language sql as $$
  select public.create_order(p_user, p_key, p_cart,
    jsonb_build_object('payment_method', p_method, 'fulfilment', 'pickup', 'customer_name', 'Test', 'phone', '0551234567'),
    p_total, 'MF' || upper(substr(md5(random()::text), 1, 10)), repeat('x', 36), repeat('y', 48))
$$;
grant execute on function t.order_for(uuid, jsonb, text, uuid, numeric) to service_role;
create temporary table k (v uuid); insert into k values (gen_random_uuid()); grant select on k to service_role;
create temporary table pay (ref text); grant all on pay to service_role;
select t.act('service_role');

select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', -1)))$q$, 'a negative quantity is refused');
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 0.5)))$q$, 'a part quantity is refused');
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p2'), 'qty', 1)))$q$, 'an unpublished product is refused');
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)), 'whatsapp', gen_random_uuid(), 1)$q$, 'a false total is refused');
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1, 'price', 1)), 'bitcoin')$q$, 'an unknown payment method is refused');
select t.refused($q$select t.order_for(t.id('u'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)))$q$, 'an unconfirmed customer cannot order');
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'qty', 1)))$q$, 'an option must be chosen');

-- Several lines of one product share its stock
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Red', 'qty', 3),
  jsonb_build_object('productId', t.id('p3'), 'option', 'Blue', 'qty', 2)))$q$, 'lines of one product share one stock count');

-- The last piece: only one of two customers gets it (one after the other here; row locks handle the same moment)
select t.check((t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)))->>'ref') is not null, 'customer A buys the last piece');
select t.refused($q$select t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)))$q$, 'customer B cannot buy the same last piece');
select t.check((select stock = 0 from public.products where id = t.id('p1')), 'stock is held at once');

-- A double tap makes one order
select t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Blue', 'qty', 1)), 'whatsapp', (select v from k));
select t.check((t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Blue', 'qty', 1)), 'whatsapp', (select v from k))->>'repeat')::boolean,
  'the same key returns the first order');
select t.check(t.n('select 1 from public.orders where order_key = (select v from k)') = 1, 'a double tap creates one order');
select t.check((select stock = 3 from public.products where id = t.id('p3')), 'a double tap takes stock once');
select t.refused($q$select t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Red', 'qty', 2)), 'whatsapp', (select v from k))$q$,
  'the same key with a different cart is refused');

-- At most 3 unpaid orders holding stock (B now has 1 held; the first was confirmed, which made its hold permanent)
select t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Red', 'qty', 1)));
select t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Red', 'qty', 1)));
select t.check(t.n('select 1 from public.orders where user_id = t.id(''b'') and stock_taken and hold_until is not null') = 3, 'customer B has 3 unpaid holds');
select t.refused($q$select t.order_for(t.id('b'), jsonb_build_array(jsonb_build_object('productId', t.id('p3'), 'option', 'Red', 'qty', 1)))$q$, 'a 4th unpaid order is refused');

-- Payments ------------------------------------------------------------------------------------------------------------------------
select t.act('postgres');
update public.products set stock = 2 where id = t.id('p1');
create function t.oid() returns uuid language sql as $$ select id from public.orders where ref = (select ref from pay) $$;
grant execute on function t.oid() to service_role;
select t.act('service_role');
select t.refused($q$select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)), 'hubtel')$q$, 'the old payment company cannot be used for a new order');
insert into pay select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)), 'paystack')->>'ref';
select t.check((select stock = 1 from public.products where id = t.id('p1')), 'an online order holds stock');
select t.check(public.begin_payment(t.oid(), 'MFPAY1-0000000001', 'test')->>'state' = 'new', 'a payment is saved before it starts');
select t.check((select amount = 10000 from public.payment_attempts where reference = 'MFPAY1-0000000001'), 'the amount is whole pesewas');
select t.check(public.settle_payment('NOSUCH', 'success', '777', 10000, 'GHS', 'card', 'test', now()) = 'no_attempt', 'a wrong reference marks nothing paid');
select t.check(public.settle_payment('MFPAY1-0000000001', 'failed', '777', 10000, 'GHS', 'card', 'test', null) = 'failed', 'a failed payment leaves the order unpaid');
select t.check(public.settle_payment('MFPAY1-0000000001', 'success', '777', 10000, 'GHS', 'card', 'test', now()) = 'paid', 'a good payment marks paid, even after a failed try');
select t.check(public.settle_payment('MFPAY1-0000000001', 'success', '777', 10000, 'GHS', 'card', 'test', now()) = 'already', 'the same payment twice is processed once');
select t.check(public.settle_payment('MFPAY1-0000000001', 'failed', '777', 10000, 'GHS', 'card', 'test', null) = 'already', 'a late failed message never undoes a payment');
select t.check((select payment_status = 'paid' and status = 'confirmed' from public.orders where id = t.oid()), 'the order stays paid');
select t.check((select stock = 1 from public.products where id = t.id('p1')), 'stock changed once');

-- Anything odd is saved for the owner and never marks an order paid
select t.act('postgres');
create function t.odd(p_ref text, p_amount bigint, p_currency text, p_mode text) returns boolean language plpgsql as $$
declare v uuid; r text; x record;
begin
  v := (t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)), 'paystack')->>'id')::uuid;
  perform public.begin_payment(v, p_ref, 'live');
  r := public.settle_payment(p_ref, 'success', '778' || right(p_ref, 1), p_amount, p_currency, 'card', p_mode, now());
  select * into x from public.orders where id = v;
  update public.orders set status = 'cancelled', stock_taken = false, hold_until = null where id = v;
  update public.products set stock = 1 where id = t.id('p1');
  return r = 'needs_checking' and x.payment_status <> 'paid' and x.needs_attention like 'Needs checking: %';
end $$;
select t.check(t.odd('MFODD1-0000000001', 1, 'GHS', 'live'), 'a low amount does not mark paid');
select t.check(t.odd('MFODD2-0000000002', 9999, 'GHS', 'live'), 'one pesewa less does not mark paid');
select t.check(t.odd('MFODD3-0000000003', null, 'GHS', 'live'), 'no amount does not mark paid');
select t.check(t.odd('MFODD4-0000000004', 10000, 'NGN', 'live'), 'another currency does not mark paid');
select t.check(t.odd('MFODD5-0000000005', 10000, null, 'live'), 'no currency does not mark paid');
select t.check(t.odd('MFODD6-0000000006', 10000, 'GHS', 'test'), 'a test payment does not pay a live order');
select t.check(t.odd('MFODD7-0000000007', 10000, 'GHS', null), 'a payment of unknown kind does not mark paid');
select t.act('service_role');

-- Holds end once ------------------------------------------------------------------------------------------------------------------
delete from pay;
insert into pay select t.order_for(t.id('a'), jsonb_build_array(jsonb_build_object('productId', t.id('p1'), 'qty', 1)), 'paystack')->>'ref';
select public.begin_payment(t.oid(), 'MFPAY2-0000000002', 'test');
select t.check((select stock = 0 from public.products where id = t.id('p1')), 'second online order holds the last piece');
select t.act('postgres');
update public.orders set hold_until = now() - interval '1 minute' where ref = (select ref from pay);
select t.act('service_role');
select public.release_expired_holds();
select public.release_expired_holds();
select t.check((select stock = 1 from public.products where id = t.id('p1')), 'an expired hold returns stock once');
select t.refused($q$select public.settle_payment('MFPAY2-0000000002', 'success', '777', 10000, 'GHS', 'card', 'test', now())$q$, 'one Paystack payment cannot pay for two orders');
-- Money arrives after the hold ended, and the stock is still there: it is taken again, and the owner is told
select t.check(public.settle_payment('MFPAY2-0000000002', 'success', '779', 10000, 'GHS', 'card', 'test', now()) = 'needs_checking', 'a late payment takes the stock again and is flagged');
select t.check((select stock = 0 from public.products where id = t.id('p1')), 'stock taken once for the late payment');
select t.check((select needs_attention like 'Needs checking: %' from public.orders where id = t.oid()), 'a late payment is shown to the owner');
select t.act('authenticated', t.id('s'), 'aal2');
select t.refused('select public.clear_attention((select id from public.orders limit 1))', 'removed staff cannot clear a "Needs checking" note');
select t.act('authenticated', t.id('o'), 'aal1');
select t.check(t.n('select 1 from public.payment_attempts') = 0, 'the owner cannot read payments before the authenticator code');
select t.act('authenticated', t.id('o'), 'aal2');
select t.check(t.n('select 1 from public.payment_attempts') > 0, 'the owner can read payments');

-- Cost prices: the owner only ---------------------------------------------------------------------------------------------------
select t.act('anon');
select t.refused('select * from public.product_costs', 'a visitor cannot read costs');
select t.act('authenticated', t.id('o'), 'aal2');
insert into public.product_costs (product_id, cost) values (t.id('p1'), 60);
select t.check(t.n('select 1 from public.product_costs') = 1, 'the owner can add and read a cost');
select t.act('authenticated', t.id('o'), 'aal1');
select t.check(t.n('select 1 from public.product_costs') = 0, 'the owner cannot read costs before the authenticator code');
select t.act('authenticated', t.id('s'), 'aal2');
select t.check(t.n('select 1 from public.product_costs') = 0, 'staff cannot read costs');
select t.refused('insert into public.product_costs (product_id, cost) values (t.id(''p2''), 1)', 'staff cannot add costs');
select t.act('authenticated', t.id('a'));
select t.check(t.n('select 1 from public.product_costs') = 0, 'a customer cannot read costs');
select t.act('service_role');

-- The rate limiter -----------------------------------------------------------------------------------------------------------------
select t.check(public.hit_rate_limit('test:x', 2, 600) = 0 and public.hit_rate_limit('test:x', 2, 600) = 0, 'the rate limiter allows up to the limit');
select t.check(public.hit_rate_limit('test:x', 2, 600) > 0, 'the rate limiter refuses past the limit');

select t.act('postgres');
rollback;
