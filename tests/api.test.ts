/**
 * Tests the real /api handlers. Supabase and Hubtel are replaced by a fake fetch, so no network or real data is used.
 * Database rules themselves are tested in supabase/tests/permissions.sql.
 */
import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { judgeCallback, judgeStatus, parseCheckout } from '../api/_validate.ts'

const SUPA = 'https://test-project.supabase.invalid'
process.env.VITE_SUPABASE_URL = SUPA
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key-not-real'
process.env.RATE_LIMIT_SALT = 'test-salt'

type Call = { url: string; method: string; body: unknown }
let calls: Call[] = []
let routes: [RegExp, (c: Call) => Response | Promise<Response>][] = []
const real = globalThis.fetch
beforeEach(() => {
  calls = []; routes = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    const raw = init?.body ?? (input instanceof Request ? await input.clone().text() : undefined)
    let body: unknown = raw
    try { body = typeof raw === 'string' ? JSON.parse(raw) : raw } catch { /* keep text */ }
    const c = { url, method, body }
    calls.push(c)
    for (const [r, h] of routes) if (r.test(`${method} ${url}`)) return h(c)
    return new Response(JSON.stringify({ message: 'no fake for ' + url }), { status: 500 })
  }) as typeof fetch
})
afterEach(() => { globalThis.fetch = real })

const j = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const jwt = (claims: Record<string, unknown>) => `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`
const userA = { id: '11111111-1111-4111-8111-111111111111', email: 'a@test.invalid', email_confirmed_at: '2026-01-01T00:00:00Z' }
const P1 = '22222222-2222-4222-8222-222222222222'
const signedIn = (u: Record<string, unknown> = userA) => routes.push([/GET .*\/auth\/v1\/user/, () => j(u)])
const limits = (wait = 0) => routes.push([/POST .*\/rpc\/hit_rate_limit/, () => j(wait)])
const rpcCalls = (name: string) => calls.filter((c) => c.url.includes(`/rpc/${name}`))
const post = (path: string, body: unknown, token?: string, type = 'application/json') =>
  new Request(`http://localhost${path}`, { method: 'POST', headers: { 'content-type': type, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) })

const goodCart = () => ({
  orderKey: '33333333-3333-4333-8333-333333333333', items: [{ productId: P1, option: null, qty: 2 }],
  customer_name: 'Ama', phone: '0551234567', fulfilment: 'pickup', area: '', address: '', note: '', payment_method: 'whatsapp', expectedTotal: 200,
})

describe('checkout request checks', () => {
  test('false price, total and user id are never passed on', () => {
    const v = parseCheckout({ ...goodCart(), user_id: 'someone-else', total: 1, items: [{ productId: P1, option: null, qty: 2, price: 0.01, name: 'x' }] })
    assert.ok(!('error' in v))
    assert.deepEqual(v.items, [{ productId: P1, option: null, qty: 2 }])
    assert.ok(!JSON.stringify(v).includes('someone-else'))
    assert.ok(!JSON.stringify(v).includes('0.01'))
  })
  test('negative, zero, part and huge quantities are refused', () => {
    for (const qty of [-1, 0, 1.5, 1001, '2', null]) assert.ok('error' in parseCheckout({ ...goodCart(), items: [{ productId: P1, qty }] }), `qty ${qty}`)
  })
  test('bad ids, choices and lengths are refused', () => {
    assert.ok('error' in parseCheckout({ ...goodCart(), items: [{ productId: 'abc', qty: 1 }] }))
    assert.ok('error' in parseCheckout({ ...goodCart(), payment_method: 'cash' }))
    assert.ok('error' in parseCheckout({ ...goodCart(), fulfilment: 'drone' }))
    assert.ok('error' in parseCheckout({ ...goodCart(), phone: '12345' }))
    assert.ok('error' in parseCheckout({ ...goodCart(), note: 'x'.repeat(601) }))
    assert.ok('error' in parseCheckout({ ...goodCart(), customer_name: { a: 1 } }))
    assert.ok('error' in parseCheckout({ ...goodCart(), orderKey: 'not-a-key' }))
    assert.ok('error' in parseCheckout({ ...goodCart(), fulfilment: 'delivery', address: '' }))
    assert.ok('error' in parseCheckout({ ...goodCart(), items: Array(61).fill({ productId: P1, qty: 1 }) }))
    assert.ok('error' in parseCheckout([]))
  })
})

describe('POST /api/checkout', async () => {
  const { POST } = await import('../api/checkout.ts')
  test('refuses a visitor who is not signed in', async () => {
    const r = await POST(post('/api/checkout', goodCart()))
    assert.equal(r.status, 401)
    assert.equal(rpcCalls('create_order').length, 0)
  })
  test('refuses a customer whose email is not confirmed', async () => {
    signedIn({ ...userA, email_confirmed_at: null }); limits()
    const r = await POST(post('/api/checkout', goodCart(), jwt({ sub: userA.id })))
    assert.equal(r.status, 403)
    assert.equal(rpcCalls('create_order').length, 0)
  })
  test('accepts only JSON, and limits the size', async () => {
    assert.equal((await POST(post('/api/checkout', 'a=1', jwt({}), 'application/x-www-form-urlencoded'))).status, 415)
    assert.equal((await POST(post('/api/checkout', { pad: 'x'.repeat(40_000) }, jwt({})))).status, 413)
  })
  test('uses the signed-in user, not one from the request, and sends no prices', async () => {
    signedIn(); limits()
    routes.push([/rpc\/create_order/, () => j({ id: 'o1', ref: 'MFTEST1', total: 200, payment_method: 'whatsapp', checkout_url: null, payment_status: 'unpaid', repeat: false })])
    const r = await POST(post('/api/checkout', { ...goodCart(), user_id: 'evil', items: [{ productId: P1, option: null, qty: 2, price: 1 }] }, jwt({ sub: userA.id })))
    assert.equal(r.status, 200)
    const sent = rpcCalls('create_order')[0].body as Record<string, unknown>
    assert.equal(sent.p_user, userA.id)
    assert.deepEqual(sent.p_cart, [{ productId: P1, option: null, qty: 2 }])
    assert.equal(sent.p_expected_total, 200)
  })
  test('rate limit gives 429 with Retry-After', async () => {
    signedIn(); limits(321)
    const r = await POST(post('/api/checkout', goodCart(), jwt({ sub: userA.id })))
    assert.equal(r.status, 429)
    assert.equal(r.headers.get('retry-after'), '321')
    assert.equal(rpcCalls('create_order').length, 0)
  })
  test('a changed price asks the customer to confirm the new total', async () => {
    signedIn(); limits()
    routes.push([/rpc\/create_order/, () => j({ code: 'P0001', message: 'The price changed', hint: 'price_changed', details: '240' }, 400)])
    const r = await POST(post('/api/checkout', goodCart(), jwt({ sub: userA.id })))
    assert.equal(r.status, 409)
    const b = await r.json()
    assert.equal(b.code, 'price_changed'); assert.equal(b.total, 240)
  })
  test('database details stay in the server log, not in the reply', async () => {
    signedIn(); limits()
    routes.push([/rpc\/create_order/, () => j({ code: '23505', message: 'duplicate key value violates unique constraint "secret_index"', hint: null }, 409)])
    const orig = console.error; console.error = () => {}
    const r = await POST(post('/api/checkout', goodCart(), jwt({ sub: userA.id })))
    console.error = orig
    assert.equal(r.status, 500)
    assert.ok(!(await r.text()).includes('secret_index'))
  })
})

describe('POST /api/hubtel-callback', async () => {
  const { POST } = await import('../api/hubtel-callback.ts')
  const order = { id: 'o1', ref: 'MFREF123', total: 100, callback_token: 'k'.repeat(48) }
  const paid = (ref = 'MFREF123', amount = 100) => ({ ResponseCode: '0000', Status: 'Success', Data: { ClientReference: ref, Status: 'Success', Amount: amount, CheckoutId: 'c1', SalesInvoiceId: 's1' } })
  const setup = () => {
    routes.push([/rest\/v1\/orders/, () => j(order)])
    routes.push([/rpc\/record_payment/, () => j('paid')])
  }
  test('a wrong key marks nothing paid', async () => {
    setup()
    const r = await POST(post(`/api/hubtel-callback?ref=MFREF123&key=${'x'.repeat(48)}`, paid()))
    assert.equal(r.status, 404)
    assert.equal(rpcCalls('record_payment').length, 0)
  })
  test('a wrong reference marks nothing paid', async () => {
    setup()
    const r = await POST(post(`/api/hubtel-callback?ref=MFREF123&key=${order.callback_token}`, paid('MFOTHER9')))
    assert.equal(r.status, 400)
    assert.equal(rpcCalls('record_payment').length, 0)
  })
  test('a low amount is passed to the database as it is, which keeps the order unpaid', async () => {
    setup()
    const r = await POST(post(`/api/hubtel-callback?ref=MFREF123&key=${order.callback_token}`, paid('MFREF123', 1)))
    assert.equal(r.status, 200)
    const b = rpcCalls('record_payment')[0].body as Record<string, unknown>
    assert.equal(b.p_amount, 1); assert.equal(b.p_success, true)
  })
  test('the same message gives the same event id, so it is processed once', () => {
    const a = judgeCallback('MFREF123', paid(), 'h'), b = judgeCallback('MFREF123', paid(), 'h')
    assert.ok(!('error' in a) && !('error' in b) && a.eventId === b.eventId)
    const f = judgeCallback('MFREF123', { ...paid(), ResponseCode: '2001', Data: { ...paid().Data, Status: 'Failed' } }, 'h')
    assert.ok(!('error' in f) && !f.success && f.eventId !== (a as { eventId: string }).eventId)
  })
  test('the status check needs status, reference, amount and currency to agree', () => {
    const ok = { data: { status: 'Paid', clientReference: 'MFREF123', amount: 100, currencyCode: null } }
    assert.equal(judgeStatus('MFREF123', 100, ok), true)
    assert.equal(judgeStatus('MFREF123', 100, { data: { ...ok.data, status: 'Unpaid' } }), false)
    assert.equal(judgeStatus('MFREF123', 100, { data: { ...ok.data, clientReference: 'MFX' } }), false)
    assert.equal(judgeStatus('MFREF123', 100, { data: { ...ok.data, amount: 99 } }), false)
    assert.equal(judgeStatus('MFREF123', 100, { data: { ...ok.data, currencyCode: 'USD' } }), false)
    assert.equal(judgeStatus('MFREF123', 100, null), false)
  })
})

describe('GET /api/order', async () => {
  const { GET } = await import('../api/order.ts')
  const orderOfB = { id: 'o2', ref: 'MFBBB123', user_id: '99999999-9999-4999-8999-999999999999', total: 50, phone: '0550000000' }
  const get = (ref: string, token?: string) => new Request(`http://localhost/api/order?ref=${ref}`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  test('a visitor gets "not found"', async () => {
    limits()
    const r = await GET(get('MFBBB123'))
    assert.equal(r.status, 404)
  })
  test('customer A cannot read customer B’s order', async () => {
    signedIn(); limits()
    routes.push([/rest\/v1\/orders/, () => j(orderOfB)])
    routes.push([/rest\/v1\/admins/, () => j(null)])
    const r = await GET(get('MFBBB123', jwt({ sub: userA.id, aal: 'aal1' })))
    assert.equal(r.status, 404)
    assert.ok(!(await r.text()).includes('0550000000'))
  })
  test('a customer reads their own order', async () => {
    signedIn({ ...userA, id: orderOfB.user_id }); limits()
    routes.push([/rest\/v1\/orders/, () => j(orderOfB)])
    const r = await GET(get('MFBBB123', jwt({ sub: orderOfB.user_id })))
    assert.equal(r.status, 200)
    assert.equal((await r.json()).user_id, undefined)
  })
  test('a team member without MFA cannot read other orders', async () => {
    signedIn(); limits()
    routes.push([/rest\/v1\/orders/, () => j(orderOfB)])
    routes.push([/rest\/v1\/admins/, () => j({ role: 'owner' })])
    const r = await GET(get('MFBBB123', jwt({ sub: userA.id, aal: 'aal1' })))
    assert.equal(r.status, 404)
  })
})

describe('/api/staff', async () => {
  const { POST } = await import('../api/staff.ts')
  const now = Math.floor(Date.now() / 1000)
  test('staff cannot add staff', async () => {
    signedIn(); limits()
    routes.push([/rest\/v1\/admins/, () => j({ role: 'staff' })])
    const r = await POST(post('/api/staff', { email: 'x@test.invalid' }, jwt({ sub: userA.id, aal: 'aal2', amr: [{ method: 'totp', timestamp: now }] })))
    assert.equal(r.status, 403)
    assert.equal(rpcCalls('add_team_member').length, 0)
  })
  test('the owner needs a fresh authenticator code', async () => {
    signedIn(); limits()
    routes.push([/rest\/v1\/admins/, () => j({ role: 'owner' })])
    const r = await POST(post('/api/staff', { email: 'x@test.invalid' }, jwt({ sub: userA.id, aal: 'aal2', amr: [{ method: 'totp', timestamp: now - 3600 }] })))
    assert.equal(r.status, 403)
    assert.equal((await r.json()).code, 'fresh_mfa')
  })
  test('a role in user_metadata gives nothing', async () => {
    signedIn({ ...userA, user_metadata: { role: 'owner' }, app_metadata: { role: 'owner' } }); limits()
    routes.push([/rest\/v1\/admins/, () => j(null)])
    const r = await POST(post('/api/staff', { email: 'x@test.invalid' }, jwt({ sub: userA.id, aal: 'aal2', user_metadata: { role: 'owner' }, amr: [{ method: 'totp', timestamp: now }] })))
    assert.equal(r.status, 403)
  })
})
