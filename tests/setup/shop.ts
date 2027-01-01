import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { createClient } from '@supabase/supabase-js'
import { connection } from '../../dev/local-db.ts'
import { startSupabase, totp } from '../../dev/local-supabase.ts'
import { FakePaystack } from '../../dev/fake-paystack.ts'

export const KEY = 'sk_test_fakekey0000', HOOK = 'whsec_fakesecret0000', SITE = 'https://shop.test.invalid'
export const LACE = randomUUID(), LAST = randomUUID(), HIDDEN = randomUUID()
export const PASSWORD = 'correct horse battery'

/** Turns online payment on or off, and sets the keys, as the Vercel settings would. */
export function settings(change: Record<string, string> = {}) {
  Object.assign(process.env, { VITE_PAYSTACK_ENABLED: 'true', PAYSTACK_MODE: 'test', PAYSTACK_SECRET_KEY: KEY, PAYSTACK_WEBHOOK_SECRET: HOOK, SITE_URL: SITE, ...change })
}

/** A copy of the shop's real database rules, the local stand-in for Supabase, the real /api functions and a fake Paystack. */
export async function openShop(empty = false) {
  const port = Number(process.env.TEST_DB_PORT), name = `t_${randomUUID().replaceAll('-', '')}`
  if (!port) throw new Error('Run the tests with: npm test')
  const admin = new pg.Client({ connectionString: connection(port, 'postgres') })
  await admin.connect()
  await admin.query('select pg_advisory_lock(1)')        // one copy at a time
  await admin.query(`create database ${name} template shop`)
  await admin.end()

  const sb = await startSupabase(connection(port, name))
  Object.assign(process.env, { VITE_SUPABASE_URL: sb.url, VITE_SUPABASE_ANON_KEY: sb.anonKey, SUPABASE_SERVICE_ROLE_KEY: sb.serviceKey, RATE_LIMIT_SALT: 'test' })
  settings()
  const paystack = new FakePaystack(KEY, HOOK), uninstall = paystack.install()
  const sql = async <T = Record<string, unknown>>(text: string, args: unknown[] = []) => (await sb.pool.query(text, args)).rows as T[]
  if (!empty) for (const [id, slug, price, stock, pub] of [[LACE, 't-lace', 45.5, 10, true], [LAST, 't-last', 100, 1, true], [HIDDEN, 't-hidden', 5, 5, false]] as const)
    await sql(`insert into products (id, slug, name, category, price, stock, published) values ($1,$2,$2,'Materials',$3,$4,$5)`, [id, slug, price, stock, pub])

  const people: Record<string, string> = {}
  if (!empty) for (const [who, role, confirmed] of [['a', undefined, true], ['b', undefined, true], ['staff', 'staff', true], ['owner', 'owner', true], ['new', undefined, false]] as const) {
    people[who] = await sb.addUser({ email: `${who}@test.invalid`, password: PASSWORD, name: who, role, confirmed })
    if (role) sb.addFactor(people[who])
  }
  /** Signs in like the website does. `mfa` also enters the authenticator code. */
  const signIn = async (who: string, mfa = false) => {
    const c = createClient(sb.url, sb.anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await c.auth.signInWithPassword({ email: `${who}@test.invalid`, password: PASSWORD })
    if (error) throw error
    let token = data.session.access_token
    if (mfa) {
      const r = await c.auth.mfa.challengeAndVerify({ factorId: data.user.factors![0].id, code: totp('JBSWY3DPEHPK3PXP') })
      if (r.error) throw r.error
      token = r.data.access_token
    }
    return { client: c, token, id: people[who] }
  }
  const visitor = createClient(sb.url, sb.anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const call = async (path: string, o: { method?: string; token?: string; body?: unknown; raw?: string; headers?: Record<string, string> } = {}) => {
    const file = path.match(/^\/api\/([a-z-]+)/)![1], mod = await import(`../../api/${file}.ts`) as Record<string, (r: Request) => Promise<Response>>
    const method = o.method ?? (o.body !== undefined || o.raw !== undefined ? 'POST' : 'GET')
    const res = await mod[method](new Request(SITE + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5', ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers }, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) }))
    const text = await res.text()
    return { status: res.status, headers: res.headers, text, body: JSON.parse(text || '{}') as Record<string, any> }
  }
  const cart = (change: Record<string, unknown> = {}) => ({
    orderKey: randomUUID(), items: [{ productId: LACE, option: null, qty: 1 }], customer_name: 'Ama Test', phone: '0550000000', fulfilment: 'pickup',
    area: '', address: '', note: '', payment_method: 'paystack', expectedTotal: null, ...change,
  })
  /** Places an online order and returns its number and our payment reference. */
  const order = async (token: string, change: Record<string, unknown> = {}) => {
    await sql('delete from rate_limits')
    const r = await call('/api/checkout', { token, body: cart(change) })
    if (r.status !== 200) throw new Error(`checkout: ${r.status} ${r.text}`)
    return { ref: r.body.ref as string, url: r.body.checkoutUrl as string, reference: r.body.checkoutUrl ? paystack.byCode(r.body.checkoutUrl.split('/').pop())!.reference : '' }
  }
  const webhook = (m: { raw: string; headers: Record<string, string> }) => call('/api/paystack-webhook', { raw: m.raw, headers: m.headers })
  const look = async (ref: string) => (await sql<{ id: string; payment_status: string; status: string; needs_attention: string; payment_note: string; stock_taken: boolean }>('select * from orders where ref = $1', [ref]))[0]
  const stock = async (id = LACE) => (await sql<{ stock: number }>('select stock from products where id = $1', [id]))[0].stock
  const close = async () => { uninstall(); await sb.stop() }
  return { sb, sql, paystack, people, signIn, visitor, call, cart, order, webhook, look, stock, close }
}
export type Shop = Awaited<ReturnType<typeof openShop>>
