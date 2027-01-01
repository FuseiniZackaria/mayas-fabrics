/**
 * Who can do what, tried directly against the database and the server functions, not through the pages.
 * Visitor, customer A, customer B, staff, owner without the authenticator code, owner with it.
 */
import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { HIDDEN, LACE, openShop, PASSWORD, type Shop } from './setup/shop.ts'

let shop: Shop
type Who = { client: SupabaseClient; token: string; id: string }
const who: Record<string, Who> = {}
let orderB: { ref: string; id: string }
const quiet = { error: console.error, warn: console.warn }
before(async () => {
  console.error = console.warn = () => {}
  shop = await openShop()
  who.visitor = { client: shop.visitor, token: '', id: '' }
  who.a = await shop.signIn('a'); who.b = await shop.signIn('b')
  who.staffNoCode = await shop.signIn('staff'); who.staff = await shop.signIn('staff', true)
  who.ownerNoCode = await shop.signIn('owner'); who.owner = await shop.signIn('owner', true)
  const o = await shop.order(who.b.token); shop.paystack.pay(o.reference); await shop.webhook(shop.paystack.paid(o.reference))
  orderB = { ref: o.ref, id: (await shop.look(o.ref)).id }
  await shop.sql(`insert into product_costs (product_id, cost) values ($1, 20)`, [LACE])
  await shop.sql(`insert into reviews (product_id, name, stars, approved, user_id) values ($1, 'B', 5, true, $2)`, [LACE, shop.people.b])
  await shop.sql(`insert into favourites (user_id, product_id) values ($1, $2)`, [shop.people.b, LACE])
})
after(async () => { Object.assign(console, quiet); await shop.close() })
beforeEach(() => shop.sql('delete from rate_limits'))

describe('reading the database directly', () => {
  /** How many rows each person may see: "some", "none" (refused or empty) */
  const may: Record<string, string[]> = {
    orders: ['b', 'staff', 'owner'], payment_attempts: ['owner'], payment_events: ['owner'], activity_log: ['owner'], product_costs: ['owner'],
    admins: [], rate_limits: [], security_settings: [], favourites: ['b'],
    products: ['visitor', 'a', 'b', 'staffNoCode', 'staff', 'ownerNoCode', 'owner'], settings: ['visitor', 'a', 'b', 'staffNoCode', 'staff', 'ownerNoCode', 'owner'],
  }
  const columns: Record<string, string> = { orders: 'id,ref,phone', favourites: 'product_id' }
  for (const [table, allowed] of Object.entries(may))
    test(`${table}: only ${allowed.join(', ') || 'the server'}`, async () => {
      await shop.sql(`insert into rate_limits select * from rate_limits limit 0`)
      for (const [name, w] of Object.entries(who)) {
        const { data } = await w.client.from(table).select(columns[table] ?? '*').limit(5)
        assert.equal(!!data?.length, allowed.includes(name), `${name} reading ${table}`)
      }
    })
  test('every table is in the list above, has row rules on, and no view goes around them', async () => {
    const t = await shop.sql<{ relname: string; relkind: string; relrowsecurity: boolean }>(`select relname, relkind, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v','m','p','f')`)
    assert.deepEqual(t.map((x) => x.relname).sort(), [...Object.keys(may), 'reviews'].sort())
    for (const x of t) assert.ok(x.relkind === 'r' && x.relrowsecurity, x.relname)
  })
  test('hidden products: only the team after the code', async () => {
    for (const [name, w] of Object.entries(who)) assert.equal((await w.client.from('products').select('id').eq('id', HIDDEN)).data?.length, ['staff', 'owner'].includes(name) ? 1 : 0, name)
  })
  test('ratings are public, but not which account wrote them', async () => {
    for (const [name, w] of Object.entries(who)) {
      assert.equal((await w.client.from('reviews').select('name,stars')).data?.length, 1, name)
      assert.ok((await w.client.from('reviews').select('user_id')).error, name)
      assert.ok((await w.client.from('reviews').select('*')).error, name)
    }
  })
  test('secret order keys cannot be read, even on your own order', async () => {
    for (const c of ['token', 'callback_token', 'order_key']) for (const n of ['b', 'owner']) assert.ok((await who[n].client.from('orders').select(c)).error, `${n} ${c}`)
  })
})

describe('changing things directly', () => {
  const outsiders = ['visitor', 'a', 'b', 'staffNoCode', 'staff', 'ownerNoCode']
  test('only the owner with the code can change prices, stock, shop details and costs', async () => {
    for (const n of outsiders) {
      await who[n].client.from('products').update({ price: 1, stock: 999, sample: false }).eq('id', LACE)
      await who[n].client.from('products').insert({ slug: `x-${n}`, name: 'x', category: 'Materials', price: 1 })
      await who[n].client.from('products').delete().eq('id', HIDDEN)
      await who[n].client.from('settings').update({ data: {} }).eq('id', 1)
      await who[n].client.from('product_costs').upsert({ product_id: LACE, cost: 1 })
    }
    const [p] = await shop.sql<{ price: string; stock: number; n: string }>('select price, stock, (select count(*) from products where slug like $2) as n from products where id = $1', [LACE, 'x-%'])
    assert.equal(Number(p.price), 45.5); assert.equal(p.stock, 9); assert.equal(Number(p.n), 0)
    assert.equal((await shop.sql('select 1 from products where id = $1', [HIDDEN])).length, 1)
    assert.equal((await shop.sql(`select 1 from settings where data = '{}'`)).length, 0)
    assert.equal(Number((await shop.sql<{ cost: string }>('select cost from product_costs'))[0].cost), 20)
    assert.equal((await who.owner.client.from('products').update({ price: 45.5 }).eq('id', LACE).select('id')).data?.length, 1)
  })
  test('nobody can change an order, a payment, a role or the log by writing to the table', async () => {
    const before = JSON.stringify(await shop.sql('select * from orders'))
    for (const [n, w] of Object.entries(who)) {
      for (const change of [{ payment_status: 'paid' }, { total: 1 }, { status: 'completed' }, { user_id: who.a.id }, { needs_attention: '' }]) assert.ok((await w.client.from('orders').update(change).eq('id', orderB.id)).error, n)
      assert.ok((await w.client.from('orders').delete().eq('id', orderB.id)).error, n)
      assert.ok((await w.client.from('admins').insert({ user_id: who.a.id, role: 'owner' })).error, n)
      assert.ok((await w.client.from('admins').update({ role: 'owner' }).eq('user_id', shop.people.staff)).error, n)
      assert.ok((await w.client.from('payment_attempts').update({ status: 'paid' }).eq('order_id', orderB.id)).error, n)
      assert.ok((await w.client.from('payment_events').insert({ event_id: 'x' })).error, n)
      assert.ok((await w.client.from('activity_log').delete().gt('id', 0)).error, n)
      assert.ok((await w.client.from('security_settings').update({ require_admin_mfa: false }).eq('id', 1)).error, n)
    }
    assert.equal(JSON.stringify(await shop.sql('select * from orders')), before)
  })
  test('only these database functions can be called from a browser', async () => {
    const r = await shop.sql<{ proname: string; anon: boolean; auth: boolean }>(`select proname, has_function_privilege('anon', oid, 'execute') anon, has_function_privilege('authenticated', oid, 'execute') auth from pg_proc where pronamespace = 'public'::regnamespace`)
    assert.deepEqual(r.filter((x) => x.anon).map((x) => x.proname).sort(), ['is_admin', 'is_owner', 'is_team'])
    assert.deepEqual(r.filter((x) => x.auth).map((x) => x.proname).sort(), ['clear_attention', 'is_admin', 'is_owner', 'is_team', 'my_role', 'set_order_status'])
  })
  test('every function that runs with extra rights has a fixed search path', async () => {
    assert.deepEqual(await shop.sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and not coalesce(proconfig::text, '') like '%search_path=%'`), [])
  })
  test('order status: staff may move an order on, only the owner may cancel, and nobody can mark an online order paid', async () => {
    for (const n of ['visitor', 'a', 'b', 'staffNoCode', 'ownerNoCode']) assert.ok((await who[n].client.rpc('set_order_status', { p_order: orderB.id, p_status: 'ready' })).error, n)
    assert.ok((await who.staff.client.rpc('set_order_status', { p_order: orderB.id, p_status: 'cancelled' })).error)
    for (const n of ['staff', 'owner']) assert.ok((await who[n].client.rpc('set_order_status', { p_order: orderB.id, p_payment: 'unpaid' })).error, n)
    assert.equal((await who.staff.client.rpc('set_order_status', { p_order: orderB.id, p_status: 'ready' })).error, null)
  })
  test('a rating cannot be approved, backdated to the shop, or written for someone else by a customer', async () => {
    for (const x of [{ approved: true }, { source: 'WhatsApp' }, { user_id: who.b.id }]) assert.ok((await who.a.client.from('reviews').insert({ product_id: LACE, name: 'A', stars: 5, comment: '', ...x })).error)
    assert.ok((await who.visitor.client.from('reviews').insert({ product_id: LACE, name: 'V', stars: 5, comment: '' })).error)
    assert.equal((await who.a.client.from('reviews').insert({ product_id: LACE, name: 'A', stars: 4, comment: '' })).error, null)
    assert.ok((await who.a.client.from('favourites').insert({ user_id: who.b.id, product_id: HIDDEN })).error)
  })
  test('photos: only the owner with the code can add or delete, only in the products folder', async () => {
    const put = async (w: Who, aal: string, bucket: string) => {
      const c = await shop.sb.pool.connect()
      try {
        await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: w.id || null, role: w.id ? 'authenticated' : 'anon', aal })])
        await c.query(`set local role ${w.id ? 'authenticated' : 'anon'}`); await c.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, 'x.jpg']); return true
      } catch { return false } finally { await c.query('rollback'); c.release() }
    }
    for (const [n, aal] of [['visitor', 'aal1'], ['a', 'aal1'], ['a', 'aal2'], ['staff', 'aal2'], ['owner', 'aal1']] as const) assert.equal(await put(who[n], aal, 'products'), false, n)
    assert.equal(await put(who.owner, 'aal2', 'products'), true); assert.equal(await put(who.owner, 'aal2', 'other').catch(() => false), false)
    const [b] = await shop.sql<{ file_size_limit: string; allowed_mime_types: string[] }>(`select * from storage.buckets where id = 'products'`)
    assert.equal(Number(b.file_size_limit), 5 * 1024 * 1024); assert.ok(b.allowed_mime_types.every((m) => ['image/jpeg', 'image/png', 'image/webp'].includes(m)), 'no SVG, which can hold scripts')
  })
})

describe('the server functions', () => {
  test('customer B’s order: only B and the team after the code', async () => {
    for (const [n, w] of Object.entries(who)) {
      const r = await shop.call(`/api/order?ref=${orderB.ref}`, { token: w.token || undefined })
      assert.equal(r.status, ['b', 'staff', 'owner'].includes(n) ? 200 : 404, n)
      if (r.status === 404) assert.ok(!r.text.includes('0550000000'))
    }
  })
  test('the staff list and staff changes: only the owner after the code', async () => {
    for (const [n, w] of Object.entries(who)) {
      const t = { token: w.token || undefined }
      if (n === 'owner') { assert.equal((await shop.call('/api/staff', t)).status, 200); continue }
      for (const r of [await shop.call('/api/staff', t), await shop.call('/api/staff', { ...t, body: { email: 'a@test.invalid' } }), await shop.call('/api/staff', { ...t, method: 'DELETE', body: { userId: shop.people.staff } })]) assert.ok([401, 403].includes(r.status), n)
    }
    assert.equal((await shop.sql('select 1 from admins')).length, 2)
  })
  test('a made-up, altered or unsigned pass is refused', async () => {
    const [h, p, s] = who.a.token.split('.'), claims = JSON.parse(Buffer.from(p, 'base64url').toString())
    const as = (c: object, head = h) => `${head}.${Buffer.from(JSON.stringify(c)).toString('base64url')}.${s}`
    for (const t of [as({ ...claims, sub: who.b.id }), as({ ...claims, role: 'service_role' }), as({ ...claims, sub: shop.people.owner, aal: 'aal2' }), `${Buffer.from('{"alg":"none"}').toString('base64url')}.${p}.x`, 'a.b.c', `${h}.${p}.`])
      assert.equal((await shop.call(`/api/order?ref=${orderB.ref}`, { token: t })).status, 404)
  })
  test('after signing out everywhere, the old pass no longer works', async () => {
    const x = await shop.signIn('b')
    assert.equal((await shop.call(`/api/order?ref=${orderB.ref}`, { token: x.token })).status, 200)
    await x.client.auth.signOut({ scope: 'global' }); who.b = await shop.signIn('b')
    assert.equal((await shop.call(`/api/order?ref=${orderB.ref}`, { token: x.token })).status, 404)
    assert.equal((await shop.call('/api/checkout', { token: x.token, body: shop.cart({ payment_method: 'whatsapp' }) })).status, 401)
  })
  test('wrong quantities, hidden products and injected text in an order', async () => {
    const line = (x: object) => ({ items: [{ productId: LACE, option: null, qty: 1, ...x }], payment_method: 'whatsapp' })
    const before = (await shop.sql('select 1 from orders')).length
    for (const x of [{ qty: -1 }, { qty: 0 }, { qty: 0.5 }, { qty: 1e9 }, { qty: '1; drop table orders' }, { qty: 11 }, { productId: HIDDEN }, { productId: "' or 1=1 --" }, { option: "x'); delete from products; --" }]) {
      await shop.sql('delete from rate_limits'); assert.equal((await shop.call('/api/checkout', { token: who.a.token, body: shop.cart(line(x)) })).status, 400, JSON.stringify(x))
    }
    assert.equal((await shop.sql('select 1 from orders')).length, before)
    await shop.sql('delete from rate_limits')
    const evil = `<script>alert(1)</script>'); drop table orders; --`
    const r = await shop.call('/api/checkout', { token: who.a.token, body: shop.cart({ ...line({}), customer_name: evil, note: evil }) })
    assert.equal(r.status, 200); assert.equal((await shop.sql<{ note: string }>('select note from orders where ref = $1', [r.body.ref]))[0].note, evil)      // kept as plain text
    for (const ref of ["MF' or '1'='1", 'MF%', '*', '../x', 'MFA,user_id.neq.0']) assert.equal((await shop.call(`/api/order?ref=${encodeURIComponent(ref)}`, { token: who.a.token })).status, 404)
  })
  test('another website cannot use a signed-in customer: no cookies, only JSON, and no permission for other sites', async () => {
    const body = shop.cart({ payment_method: 'whatsapp' })
    assert.equal((await shop.call('/api/checkout', { body, headers: { cookie: `sb-access-token=${who.a.token}`, origin: 'https://evil.invalid' } })).status, 401)
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) assert.equal((await shop.call('/api/checkout', { token: who.a.token, body, headers: { 'content-type': type } })).status, 415)
    const r = await shop.call(`/api/order?ref=${orderB.ref}`, { token: who.b.token, headers: { origin: 'https://evil.invalid' } })
    assert.equal(r.headers.get('access-control-allow-origin'), null); assert.equal(r.headers.get('cache-control'), 'no-store')
    for (const f of readdirSync('api')) assert.ok(!/access-control-allow|set-cookie/i.test(readFileSync(`api/${f}`, 'utf8')), f)
  })
  test('limits: checkout, order lookup, payment start and check, and staff changes', async () => {
    const until = async (max: number, f: () => Promise<{ status: number; headers: Headers }>) => { for (let i = 0; i < max; i++) assert.notEqual((await f()).status, 429, `number ${i + 1}`); const r = await f(); assert.equal(r.status, 429); assert.ok(Number(r.headers.get('retry-after')) > 0) }
    const t = { token: who.a.token }
    await until(5, () => shop.call('/api/checkout', { ...t, body: {} }))
    await until(60, () => shop.call('/api/order?ref=MFNOTHING1', t))
    await until(10, () => shop.call('/api/payment-start', { ...t, body: { ref: 'MFNOTHING1' } }))
    await until(30, () => shop.call('/api/payment-check', { ...t, body: { ref: 'MFNOTHING1' } }))
    await until(10, () => shop.call('/api/staff', { token: who.owner.token, body: { email: 'nobody@test.invalid' } }))
  })
})

test('removed staff lose access at once, even while still signed in', async () => {
  assert.ok((await who.staff.client.from('orders').select('id')).data?.length)
  assert.equal((await shop.call('/api/staff', { token: who.owner.token, method: 'DELETE', body: { userId: shop.people.staff } })).status, 200)
  assert.equal((await who.staff.client.from('orders').select('id')).data?.length, 0)
  assert.equal((await shop.call(`/api/order?ref=${orderB.ref}`, { token: who.staff.token })).status, 404)
})
test('passwords are never saved by our own tables or code', async () => {
  assert.deepEqual(await shop.sql(`select table_name, column_name from information_schema.columns where table_schema = 'public' and column_name ~* 'password|card|cvv|pin'`), [])
  assert.ok(!JSON.stringify(await shop.sql('select * from activity_log')).includes(PASSWORD))
})
