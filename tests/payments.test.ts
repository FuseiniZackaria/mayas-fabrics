/**
 * Online payment from start to finish: the real /api functions and the real database rules, with a fake Paystack.
 * NOT RUN HERE: real Paystack payments. There is no account yet (see docs/PAYSTACK-SWITCH-ON.md).
 */
import { after, afterEach, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { HOOK, KEY, LACE, LAST, openShop, settings, type Shop } from './setup/shop.ts'

let shop: Shop, a: string, b: string
const quiet = { error: console.error, warn: console.warn }, log: string[] = []
before(async () => { shop = await openShop(); a = (await shop.signIn('a')).token; b = (await shop.signIn('b')).token })
after(async () => { Object.assign(console, quiet); await shop.close() })
beforeEach(async () => {
  console.error = console.warn = (...x: unknown[]) => { log.push(x.join(' ')) }
  settings(); shop.paystack.start = shop.paystack.check = 'normal'; shop.paystack.calls = []
  await shop.sql('delete from orders'); await shop.sql('delete from payment_events'); await shop.sql('delete from rate_limits')
  await shop.sql('update products set stock = 10, price = 45.5 where id = $1', [LACE]); await shop.sql('update products set stock = 1 where id = $1', [LAST])
})
afterEach(() => Object.assign(console, quiet))
const check = (ref: string, token = a) => shop.call('/api/payment-check', { token, body: { ref } })

describe('payments that must work', () => {
  test('a successful payment marks the order paid and reduces stock once', async () => {
    const o = await shop.order(a)
    assert.match(o.url, /^https:\/\/checkout\.paystack\.com\//)
    assert.equal((await shop.look(o.ref)).payment_status, 'pending')
    shop.paystack.pay(o.reference)
    assert.equal((await shop.webhook(shop.paystack.paid(o.reference))).status, 200)
    const x = await shop.look(o.ref)
    assert.deepEqual([x.payment_status, x.status, x.needs_attention], ['paid', 'confirmed', ''])
    assert.equal(await shop.stock(), 9)
  })
  test('what Paystack is sent: amount in pesewas, GHS, our reference, the order page, two channels, the order number only', async () => {
    const o = await shop.order(a, { note: 'secret note', address: '5 Hidden Street', fulfilment: 'delivery' })
    const t = shop.paystack.last()
    assert.deepEqual(t.sent, { email: 'a@test.invalid', amount: '4550', currency: 'GHS', reference: o.reference, callback_url: `https://shop.test.invalid/order/${o.ref}`, channels: ['mobile_money', 'card'], metadata: JSON.stringify({ order: o.ref }) })
    assert.ok(!/0550000000|Hidden|secret note|Ama/.test(JSON.stringify(t.sent)))
  })
  test('the reference is saved before Paystack is called', async () => {
    let saved = 0
    const real = shop.paystack.answer.bind(shop.paystack)
    shop.paystack.answer = async (r, s) => { if (r.method === 'POST') saved = (await shop.sql(`select 1 from payment_attempts where status = 'starting'`)).length; return real(r, s) }
    await shop.order(a)
    shop.paystack.answer = real
    assert.equal(saved, 1)
  })
  for (const [cedis, pesewas] of [[0.01, 1], [45.5, 4550], [1234.56, 123456]] as const)
    test(`GH₵ ${cedis} is sent as ${pesewas}`, async () => {
      await shop.sql('update products set price = $2 where id = $1', [LACE, cedis])
      await shop.order(a)
      assert.equal(shop.paystack.last().sent.amount, String(pesewas))
    })
  test('every total from GH₵ 0.01 to GH₵ 3000 turns into exact pesewas', async () => {
    const [r] = await shop.sql<{ bad: string }>(`select count(*) as bad from generate_series(1, 300000) p where round((p::numeric / 100)::numeric(10,2) * 100)::bigint <> p`)
    assert.equal(Number(r.bad), 0)
  })
  test('the webhook arrives first, then the customer returns', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    await shop.webhook(shop.paystack.paid(o.reference)); await check(o.ref)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid'); assert.equal(await shop.stock(), 9)
  })
  test('the customer returns first, then the webhook arrives', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    assert.equal((await check(o.ref)).body.result, 'paid')
    assert.equal((await shop.webhook(shop.paystack.paid(o.reference))).status, 200)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid'); assert.equal(await shop.stock(), 9)
  })
  test('both arrive at the same moment, ten times over', async () => {
    for (let i = 0; i < 10; i++) {
      const o = await shop.order(a); shop.paystack.pay(o.reference)
      const m = shop.paystack.paid(o.reference)
      const r = await Promise.all([shop.webhook(m), check(o.ref), shop.webhook(m), check(o.ref)])
      assert.deepEqual(r.map((x) => x.status), [200, 200, 200, 200])
      const x = await shop.look(o.ref)
      assert.deepEqual([x.payment_status, x.status, x.needs_attention], ['paid', 'confirmed', ''])
      assert.equal(await shop.stock(), 9 - i)
    }
  })
  test('the same webhook five times changes things once', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    const m = shop.paystack.paid(o.reference)
    for (let i = 0; i < 5; i++) assert.equal((await shop.webhook(m)).status, 200)
    assert.equal(await shop.stock(), 9)
    assert.equal((await shop.sql('select 1 from payment_events')).length, 1)
    assert.equal((await shop.look(o.ref)).needs_attention, '')
  })
  test('the webhook never arrives, and the order page confirms the order', async () => {
    const o = await shop.order(a)
    assert.equal((await check(o.ref)).body.result, 'waiting')
    shop.paystack.pay(o.reference)
    assert.equal((await check(o.ref)).body.result, 'paid')
    assert.equal((await shop.look(o.ref)).status, 'confirmed')
  })
  test('the customer cancels, then pays successfully on the same payment page', async () => {
    const o = await shop.order(a)
    await check(o.ref)
    const again = await shop.call('/api/payment-start', { token: a, body: { ref: o.ref } })
    assert.equal(again.body.checkoutUrl, o.url)
    shop.paystack.pay(o.reference); await check(o.ref)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid')
    assert.equal(await shop.stock(), 9)
  })
  test('a failed try, then a new try that is paid', async () => {
    const o = await shop.order(a)
    shop.paystack.fail(o.reference); await check(o.ref)
    assert.equal((await shop.look(o.ref)).payment_status, 'failed')
    const again = await shop.call('/api/payment-start', { token: a, body: { ref: o.ref } })
    assert.notEqual(again.body.checkoutUrl, o.url)
    shop.paystack.pay(shop.paystack.last().reference); await check(o.ref)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid')
    // The old "failed" answer, asked for again, changes nothing
    await check(o.ref)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid')
    assert.equal(await shop.stock(), 9)
  })
  test('a double tap makes one order and one payment', async () => {
    const body = shop.cart()
    const r = await Promise.all([1, 2, 3].map(() => shop.call('/api/checkout', { token: a, body })))
    assert.deepEqual(r.map((x) => x.status), [200, 200, 200])
    assert.equal(new Set(r.map((x) => x.body.checkoutUrl)).size, 1)
    assert.equal((await shop.sql('select 1 from orders')).length, 1)
    assert.equal(shop.paystack.calls.filter((c) => c.method === 'POST').length, 1)
  })
  test('WhatsApp ordering works with online payment on and off', async () => {
    for (const on of ['true', 'false']) {
      settings({ VITE_PAYSTACK_ENABLED: on, ...(on === 'false' ? { PAYSTACK_SECRET_KEY: '', PAYSTACK_WEBHOOK_SECRET: '' } : {}) })
      const r = await shop.call('/api/checkout', { token: a, body: shop.cart({ payment_method: 'whatsapp' }) })
      assert.equal(r.status, 200); assert.match(r.body.ref, /^MF/); assert.equal(r.body.checkoutUrl, undefined)
    }
    assert.equal(shop.paystack.calls.length, 0)
  })
  test('old orders still open', async () => {
    await shop.sql(`insert into orders (ref, token, callback_token, customer_name, phone, fulfilment, items, subtotal, total, payment_method, payment_status, user_id)
      values ('MFOLD1', 'x', 'x', 'Old', '0550000000', 'pickup', '[]', 10, 10, 'hubtel', 'paid', $1)`, [shop.people.a])
    const r = await shop.call('/api/order?ref=MFOLD1', { token: a })
    assert.equal(r.status, 200); assert.equal(r.body.payment_status, 'paid')
    assert.equal((await check('MFOLD1')).status, 200)
  })
  test('a refund message flags the order, and keeps the newest news', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference); await check(o.ref)
    const refund = (state: string) => shop.webhook(shop.paystack.message(`refund.${state}`, { status: state, transaction_reference: o.reference, refund_reference: null, amount: '4550', currency: 'GHS', domain: 'test' }))
    for (const s of ['pending', 'pending', 'processed', 'processing']) assert.equal((await refund(s)).status, 200)
    const x = await shop.look(o.ref)
    assert.equal(x.needs_attention, `Refund processed: GH₵ 45.50, ${o.reference}.`)
    assert.equal((await shop.sql('select 1 from payment_events')).length, 3)
  })
  test('the older signature method works only when the account has no signing secret', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    const { raw } = shop.paystack.paid(o.reference), old = { 'x-paystack-signature': createHmac('sha512', KEY).update(raw).digest('hex') }
    assert.equal((await shop.webhook({ raw, headers: old })).status, 401)
    settings({ PAYSTACK_WEBHOOK_SECRET: KEY })
    assert.equal((await shop.webhook({ raw, headers: { 'x-paystack-signature': 'a'.repeat(128) } })).status, 401)
    assert.equal((await shop.webhook({ raw, headers: old })).status, 200)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid')
  })
  test('payments already on their way are still confirmed after the switch is turned off', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    settings({ VITE_PAYSTACK_ENABLED: 'false' })
    assert.equal((await shop.webhook(shop.paystack.paid(o.reference))).status, 200)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid')
    assert.equal((await shop.call('/api/payment-start', { token: a, body: { ref: o.ref } })).status, 503)
  })
  test('only allowed facts are kept: no card details, codes or emails', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference, { id: '18446744073709551615' }); await shop.webhook(shop.paystack.paid(o.reference))
    const kept = JSON.stringify([await shop.sql('select * from payment_attempts'), await shop.sql('select * from payment_events')])
    assert.ok(!/AUTH_|4081|408408|visa|@test/.test(kept))
    assert.equal((await shop.sql<{ transaction_id: string }>('select transaction_id from payment_attempts'))[0].transaction_id, '18446744073709551615')
  })
})

describe('payments that must fail safely', () => {
  test('no signature, wrong signature, altered body, old or future time, two times, wrong secret', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    const good = shop.paystack.paid(o.reference), sig = good.headers['paystack-signature']
    const tries: [string, { raw: string; headers: Record<string, string> }][] = [
      ['none', { raw: good.raw, headers: {} }],
      ['wrong', { raw: good.raw, headers: { 'paystack-signature': sig.replace(/.$/, (c) => (c === '0' ? '1' : '0')) } }],
      ['garbage', { raw: good.raw, headers: { 'paystack-signature': 't=abc,v1=x:y' } }],
      ['empty', { raw: good.raw, headers: { 'paystack-signature': '' } }],
      ['altered body', { raw: good.raw.replace('4550', '9999'), headers: good.headers }],
      ['one extra space', { raw: good.raw + ' ', headers: good.headers }],
      ['old', shop.paystack.paid(o.reference, { at: Date.now() - 301_000 })],
      ['future', shop.paystack.paid(o.reference, { at: Date.now() + 302_000 })],
      ['new time, old signature', { raw: good.raw, headers: { 'paystack-signature': sig.replace(/t=\d+/, `t=${Math.floor(Date.now() / 1000) + 1}`) } }],
      ['two times', { raw: good.raw, headers: { 'paystack-signature': `t=1,${sig}` } }],
      ['wrong secret', shop.paystack.paid(o.reference, { secret: 'whsec_other' })],
    ]
    for (const [name, m] of tries) assert.equal((await shop.webhook(m)).status, 401, name)
    assert.equal((await shop.look(o.ref)).payment_status, 'pending')
    assert.equal((await shop.sql('select 1 from payment_events')).length, 0)
  })
  test('two signatures during a secret change: either one is enough', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    const m = shop.paystack.paid(o.reference), [t, v1] = m.headers['paystack-signature'].split(',')
    assert.equal((await shop.webhook({ raw: m.raw, headers: { 'paystack-signature': `${t},v1=whk_old:${'b'.repeat(128)},${v1}` } })).status, 200)
  })
  test('a signed message is not enough: Paystack itself must say "success", not just status true', async () => {
    const o = await shop.order(a)
    shop.paystack.pay(o.reference); const m = shop.paystack.paid(o.reference)
    shop.paystack.fail(o.reference)
    await shop.webhook(m)
    assert.equal((await shop.look(o.ref)).payment_status, 'failed')
    assert.equal((await check(o.ref)).body.result, 'failed')
  })
  for (const [name, change, words] of [
    ['too little', { amount: 1 }, /GH₵ 0\.01, but the order is GH₵ 45\.50/], ['one pesewa less', { amount: 4549 }, /45\.49/], ['too much', { amount: 4640 }, /46\.40/],
    ['wrong currency', { currency: 'NGN' }, /paid in NGN/], ['money returned', { status: 'reversed' }, /returned/],
  ] as const)
    test(`${name}: saved, not paid, and marked "Needs checking"`, async () => {
      const o = await shop.order(a); shop.paystack.pay(o.reference, change)
      await shop.webhook(shop.paystack.paid(o.reference)); await check(o.ref)
      const x = await shop.look(o.ref)
      assert.equal(x.payment_status, 'pending'); assert.match(x.needs_attention, /^Needs checking: /); assert.match(x.needs_attention, words)
      assert.equal((await shop.sql('select paid_amount from payment_attempts where status = $1', ['needs_checking'])).length, 1)
      // The customer is not asked to pay again, and is told nothing internal
      assert.equal((await shop.call('/api/payment-start', { token: a, body: { ref: o.ref } })).body.checkoutUrl, undefined)
      assert.equal((await shop.call(`/api/order?ref=${o.ref}`, { token: a })).body.needs_attention, 'We are checking this order.')
    })
  test('a second payment for the same order is saved and flagged', async () => {
    const o = await shop.order(a)
    shop.paystack.fail(o.reference); await check(o.ref)
    await shop.call('/api/payment-start', { token: a, body: { ref: o.ref } })
    const second = shop.paystack.last().reference
    shop.paystack.pay(o.reference); shop.paystack.pay(second)
    await shop.webhook(shop.paystack.paid(second)); await shop.webhook(shop.paystack.paid(o.reference))
    const x = await shop.look(o.ref)
    assert.equal(x.payment_status, 'paid'); assert.match(x.needs_attention, /^Needs checking: this order was paid twice/)
    assert.equal(await shop.stock(), 9)
  })
  test('paid after the stock hold ended: stock still there, and stock gone', async () => {
    const late = async (productId: string) => {
      const o = await shop.order(a, { items: [{ productId, option: null, qty: 1 }] })
      await shop.sql(`update orders set hold_until = now() - interval '1 minute' where ref = $1`, [o.ref])
      await shop.sql('select release_expired_holds()')
      return o
    }
    const o1 = await late(LACE); assert.equal(await shop.stock(), 10)
    shop.paystack.pay(o1.reference); await shop.webhook(shop.paystack.paid(o1.reference))
    const x = await shop.look(o1.ref)
    assert.deepEqual([x.payment_status, x.status, x.stock_taken], ['paid', 'new', true]); assert.match(x.needs_attention, /^Needs checking: paid after the time to pay ended/)
    assert.equal(await shop.stock(), 9)

    const o2 = await late(LAST)
    await shop.order(b, { items: [{ productId: LAST, option: null, qty: 1 }] })
    shop.paystack.pay(o2.reference); await check(o2.ref)
    const y = await shop.look(o2.ref)
    assert.deepEqual([y.payment_status, y.stock_taken], ['paid', false]); assert.match(y.needs_attention, /not enough t-last left/)
    assert.equal(await shop.stock(LAST), 0)
  })
  test('paid a minute after the time ended, before the hold was tidied up, is flagged too', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference, { paid_at: new Date(Date.now() + 31 * 60_000).toISOString() }); await check(o.ref)
    assert.match((await shop.look(o.ref)).needs_attention, /^Needs checking: paid after/)
  })
  test('paid after the owner cancelled: flagged, stock not taken', async () => {
    const o = await shop.order(a), owner = await shop.signIn('owner', true)
    const { error } = await owner.client.rpc('set_order_status', { p_order: (await shop.look(o.ref)).id, p_status: 'cancelled' })
    assert.equal(error, null)
    shop.paystack.pay(o.reference); await shop.webhook(shop.paystack.paid(o.reference))
    const x = await shop.look(o.ref)
    assert.equal(x.status, 'cancelled'); assert.match(x.needs_attention, /already cancelled/); assert.equal(await shop.stock(), 10)
    // The owner can tick it off; nobody else can
    assert.ok((await (await shop.signIn('a')).client.rpc('clear_attention', { p_order: x.id })).error)
    assert.ok((await (await shop.signIn('staff', true)).client.rpc('clear_attention', { p_order: x.id })).error)
    assert.equal((await owner.client.rpc('clear_attention', { p_order: x.id })).error, null)
    assert.equal((await shop.look(o.ref)).needs_attention, '')
  })
  test('a payment for an unknown or another order changes no order, and is not hidden', async () => {
    const o1 = await shop.order(a), o2 = await shop.order(b)
    shop.paystack.pay(o2.reference); await check(o1.ref)
    assert.equal((await shop.look(o1.ref)).payment_status, 'pending')
    const ghost = { ...shop.paystack.data(shop.paystack.txns.get(o1.reference)!), reference: 'someone-elses-payment', status: 'success' }
    assert.equal((await shop.webhook(shop.paystack.message('charge.success', ghost))).status, 200)
    assert.equal((await shop.look(o1.ref)).payment_status, 'pending')
    const owner = await shop.signIn('owner', true)
    assert.equal((await shop.call('/api/payments?full=1', { token: owner.token })).body.unmatched, 1)
  })
  test('Paystack answers about a different reference: nothing is decided', async () => {
    const o = await shop.order(a), t = shop.paystack.pay(o.reference), real = shop.paystack.data.bind(shop.paystack)
    shop.paystack.data = (x) => ({ ...real(x), reference: 'other' })
    assert.equal((await check(o.ref)).body.result, 'unreachable')
    shop.paystack.data = real
    assert.equal((await shop.look(o.ref)).payment_status, 'pending'); assert.ok(t)
  })
  test('a test payment never pays a live order', async () => {
    const live = { PAYSTACK_MODE: 'live', PAYSTACK_SECRET_KEY: 'sk_live_fakekey0000' }
    settings(live); shop.paystack.key = 'sk_live_fakekey0000'; shop.paystack.mode = 'live'
    try {
      const o = await shop.order(a); shop.paystack.pay(o.reference, { domain: 'test' })
      assert.equal((await shop.webhook(shop.paystack.paid(o.reference))).status, 200)
      assert.equal((await shop.look(o.ref)).payment_status, 'pending')
      await check(o.ref)
      const x = await shop.look(o.ref)
      assert.equal(x.payment_status, 'pending'); assert.match(x.needs_attention, /test payment, but the shop asked for a live payment/)
    } finally { shop.paystack.key = KEY; shop.paystack.mode = 'test' }
  })
  test('a test key with live mode, or a live key with test mode, refuses online payment', async () => {
    for (const s of [{ PAYSTACK_MODE: 'live' }, { PAYSTACK_SECRET_KEY: 'sk_live_fakekey0000' }, { PAYSTACK_SECRET_KEY: 'rk_live_fakekey0000' }, { PAYSTACK_SECRET_KEY: 'pk_test_public00' }, { PAYSTACK_MODE: 'maybe' }, { PAYSTACK_WEBHOOK_SECRET: 'nonsense' }]) {
      settings(s as unknown as Record<string, string>); await shop.sql('delete from rate_limits')
      assert.equal((await shop.call('/api/payments')).body.available, false, JSON.stringify(s))
      assert.equal((await shop.call('/api/checkout', { token: a, body: shop.cart() })).status, 503)
    }
    assert.equal(shop.paystack.calls.length, 0)
  })
  test('customer A cannot check or pay customer B’s order, and a visitor cannot either', async () => {
    const o = await shop.order(b); shop.paystack.pay(o.reference); shop.paystack.calls = []
    for (const path of ['/api/payment-check', '/api/payment-start']) {
      const mine = await shop.call(path, { token: a, body: { ref: o.ref } }), none = await shop.call(path, { token: a, body: { ref: 'MFNOTHING1' } })
      assert.equal(mine.status, 404); assert.equal(mine.text, none.text)
      assert.ok([401, 404].includes((await shop.call(path, { body: { ref: o.ref } })).status))
    }
    assert.equal(shop.paystack.calls.length, 0)
    assert.equal((await shop.look(o.ref)).payment_status, 'pending')
  })
  test('a price, total, email, reference or status from the browser is ignored', async () => {
    const o = await shop.order(a, { total: 1, amount: 1, email: 'evil@test.invalid', reference: 'MINE', user_id: shop.people.b, status: 'paid', payment_status: 'paid', callback_url: 'https://evil.invalid',
      items: [{ productId: LACE, option: null, qty: 2, price: 0.01 }] })
    const s = shop.paystack.last().sent
    assert.deepEqual([s.email, s.amount, s.reference], ['a@test.invalid', '9100', o.reference])
    assert.ok(!JSON.stringify(s).includes('evil'))
    await shop.call('/api/payment-check', { token: a, body: { ref: o.ref, status: 'success', reference: 'x', amount: 9100 } })
    assert.equal((await shop.look(o.ref)).payment_status, 'pending')
    assert.equal((await shop.call('/api/checkout', { token: a, body: shop.cart({ expectedTotal: 1 }) })).body.code, 'price_changed')
  })
  for (const how of ['down', 'html', 'empty', 'error', 'other-page'] as const)
    test(`Paystack is "${how}" when a payment starts: clear message, stock returned, nothing charged`, async () => {
      shop.paystack.start = how; if (how === 'down') shop.paystack.check = how
      const r = await shop.call('/api/checkout', { token: a, body: shop.cart() })
      assert.equal(r.status, 502); assert.match(r.body.error, /nothing was charged/); assert.equal(r.body.checkoutUrl, undefined)
      assert.equal(await shop.stock(), 10)
      assert.equal((await shop.sql<{ status: string }>('select status from orders'))[0].status, 'cancelled')
      assert.ok(shop.paystack.calls.some((c) => c.path.startsWith('/transaction/verify/')), 'asked before giving the stock back')
    })
  test('Paystack is too slow: gives up, asks, and returns the stock', async () => {
    shop.paystack.start = 'slow'
    const from = Date.now(), r = await shop.call('/api/checkout', { token: a, body: shop.cart() })
    assert.equal(r.status, 502); assert.ok(Date.now() - from < 16_000); assert.equal(await shop.stock(), 10)
  })
  test('after a payment could not start, the same order key asks for a new order', async () => {
    shop.paystack.start = 'down'
    const body = shop.cart()
    await shop.call('/api/checkout', { token: a, body }); shop.paystack.start = 'normal'
    assert.equal((await shop.call('/api/checkout', { token: a, body })).body.code, 'order_closed')
    assert.equal((await shop.call('/api/checkout', { token: a, body: { ...body, orderKey: randomUUID() } })).status, 200)
  })
  test('Paystack is down or odd when we check: nothing is decided, and the webhook is asked for again', async () => {
    const o = await shop.order(a); shop.paystack.pay(o.reference)
    for (const how of ['down', 'html', 'empty', 'error'] as const) {
      shop.paystack.check = how
      assert.equal((await shop.webhook(shop.paystack.paid(o.reference))).status, 503, how)
      assert.equal((await check(o.ref)).body.result, 'unreachable', how)
      assert.equal((await shop.look(o.ref)).payment_status, 'pending')
    }
    shop.paystack.check = 'normal'
    assert.equal((await shop.webhook(shop.paystack.paid(o.reference))).status, 200)
    assert.equal((await shop.look(o.ref)).payment_status, 'paid')
  })
  test('the time to pay has ended: no new payment starts', async () => {
    const o = await shop.order(a)
    await shop.sql(`update orders set hold_until = now() - interval '1 second'`)
    const r = await shop.call('/api/payment-start', { token: a, body: { ref: o.ref } })
    assert.equal(r.status, 409); assert.match(r.body.error, /time to pay/)
  })
  test('the last piece, ordered by two customers at the same moment', async () => {
    const line = { items: [{ productId: LAST, option: null, qty: 1 }] }
    const r = await Promise.all([shop.call('/api/checkout', { token: a, body: shop.cart(line) }), shop.call('/api/checkout', { token: b, body: shop.cart(line) })])
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 400]); assert.equal(await shop.stock(LAST), 0)
  })
  test('signed messages with odd contents do no harm', async () => {
    for (const raw of ['not json', '[]', 'null', '{"event":"ping"}', '{"event":{"a":1}}', '{"event":"charge.success"}', '{"event":"charge.success","data":{"reference":{"x":1},"amount":"-5","id":null}}', '{"event":"refund.processed","data":{"amount":"abc"}}']) {
      const t = Math.floor(Date.now() / 1000), v = createHmac('sha512', HOOK).update(`${t}.${raw}`).digest('hex')
      const r = await shop.webhook({ raw, headers: { 'paystack-signature': `t=${t},v1=whk_x:${v}` } })
      assert.ok([200, 400].includes(r.status), `${raw}: ${r.status}`)
    }
    assert.equal((await shop.call('/api/paystack-webhook', { raw: 'x'.repeat(300_000) })).status, 413)
  })
})

describe('while online payment is off', () => {
  const offs: [string, Record<string, string>][] = [
    ['no keys, switch off (today)', { VITE_PAYSTACK_ENABLED: 'false', PAYSTACK_SECRET_KEY: '', PAYSTACK_WEBHOOK_SECRET: '', PAYSTACK_MODE: '' }],
    ['no keys, switch on', { PAYSTACK_SECRET_KEY: '', PAYSTACK_WEBHOOK_SECRET: '' }],
    ['one key missing', { PAYSTACK_WEBHOOK_SECRET: '' }],
  ]
  for (const [name, s] of offs)
    test(`${name}: every payment function says "not available yet" and Paystack is never contacted`, async () => {
      settings(s)
      const m = shop.paystack.message('charge.success', {})
      const r = [await shop.call('/api/checkout', { token: a, body: shop.cart() }), await shop.call('/api/payment-start', { token: a, body: { ref: 'MFTEST1' } }),
        await shop.call('/api/payment-check', { token: a, body: { ref: 'MFTEST1' } }), await shop.webhook(m), await shop.call('/api/payment-start', { body: {} })]
      for (const x of r) { assert.equal(x.status, 503); assert.match(x.body.error, /not available yet/) }
      assert.deepEqual((await shop.call('/api/payments')).body, { available: false })
      assert.equal(shop.paystack.calls.length, 0)
      assert.equal((await shop.sql('select 1 from orders')).length, 0)
    })
  test('the owner is told which setting is missing, by name only; others are told nothing', async () => {
    settings({ PAYSTACK_WEBHOOK_SECRET: '' })
    const full = async (who: string, mfa: boolean) => (await shop.call('/api/payments?full=1', { token: (await shop.signIn(who, mfa)).token })).body
    const o = await full('owner', true)
    assert.deepEqual(o.problems, ['PAYSTACK_WEBHOOK_SECRET is missing']); assert.ok(!JSON.stringify(o).includes(KEY))
    for (const [who, mfa] of [['owner', false], ['staff', true], ['a', false]] as const) assert.deepEqual(await full(who, mfa), { available: false })
  })
})

test('no secret, email, phone or address was written to the server log', () => {
  assert.ok(log.length > 0)
  const all = log.join('\n')
  for (const s of [KEY, HOOK, process.env.SUPABASE_SERVICE_ROLE_KEY!, '@test.invalid', '0550000000', 'Ama']) assert.ok(!all.includes(s), 'found private text in the log')
})
