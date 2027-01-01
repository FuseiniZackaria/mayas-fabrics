import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { onlyLocal } from './only-local.ts'

/**
 * A fake Paystack for local work and tests. No money, no internet. It answers like the documented Paystack API
 * (paystack.com/docs, January 2027) and signs its messages the same way.
 * It works by catching calls to api.paystack.co inside this one local process. The real server code has no switch for it.
 */
export type Txn = { id: number | string; domain: string; status: string; reference: string; amount: number; currency: string; channel: string; paid_at: string | null; created_at: string; code: string; email: string; callback: string; metadata: unknown; channels: string[]; requested_amount: number; sent: Record<string, unknown> }
type Answer = 'normal' | 'down' | 'slow' | 'html' | 'empty' | 'error' | 'other-page'

export class FakePaystack {
  txns = new Map<string, Txn>()
  calls: { method: string; path: string; body: unknown }[] = []
  /** How each call behaves, to copy a bad day */
  start: Answer = 'normal'
  check: Answer = 'normal'
  key: string
  webhookSecret: string
  mode: string
  constructor(key: string, webhookSecret: string) { onlyLocal(); this.key = key; this.webhookSecret = webhookSecret; this.mode = key.includes('live') ? 'live' : 'test' }

  /** Catches calls to Paystack. Everything else goes through. Returns a function that puts things back. */
  install() {
    const real = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (!/(^|\.)paystack\.(co|com)$/.test(url.hostname)) return real(input, init)
      if (url.hostname !== 'api.paystack.co') throw new TypeError('The fake Paystack never lets a call reach the real one')
      return this.answer(new Request(input, init), init?.signal ?? undefined)
    }) as typeof fetch
    return () => { globalThis.fetch = real }
  }

  private async bad(how: Answer, signal?: AbortSignal): Promise<Response | null> {
    if (how === 'down') throw new TypeError('fetch failed')
    if (how === 'slow') return new Promise((_, no) => { const stop = () => no(new DOMException('timed out', 'TimeoutError')); if (signal?.aborted) stop(); signal?.addEventListener('abort', stop) })
    if (how === 'html') return new Response('<html>502 Bad Gateway</html>', { status: 502 })
    if (how === 'empty') return Response.json({ status: true, message: 'ok', data: null })
    if (how === 'error') return Response.json({ status: false, message: 'Something went wrong' }, { status: 500 })
    return null
  }

  async answer(req: Request, signal?: AbortSignal): Promise<Response> {
    const path = new URL(req.url).pathname, body = req.method === 'POST' ? JSON.parse(await req.text()) : null
    this.calls.push({ method: req.method, path, body })
    if (req.headers.get('authorization') !== `Bearer ${this.key}`) return Response.json({ status: false, message: 'Invalid key' }, { status: 401 })
    if (req.method === 'POST' && path === '/transaction/initialize') {
      const b = await this.bad(this.start, signal)
      if (b) return b
      if (this.txns.has(body.reference)) return Response.json({ status: false, message: 'Duplicate Transaction Reference', code: 'duplicate_reference' }, { status: 400 })
      const code = randomBytes(8).toString('hex')
      this.txns.set(body.reference, {
        id: randomInt(4_000_000_000, 5_000_000_000), domain: this.mode, status: 'abandoned', reference: body.reference, amount: Number(body.amount), requested_amount: Number(body.amount), currency: body.currency, sent: body,
        channel: '', channels: body.channels, paid_at: null, created_at: new Date().toISOString(), code, email: body.email, callback: body.callback_url, metadata: body.metadata,
      })
      const host = this.start === 'other-page' ? 'https://paystack.example.net' : 'https://checkout.paystack.com'
      return Response.json({ status: true, message: 'Authorization URL created', data: { authorization_url: `${host}/${code}`, access_code: code, reference: body.reference } })
    }
    const ref = path.match(/^\/transaction\/verify\/(.+)$/)?.[1]
    if (req.method === 'GET' && ref) {
      const b = await this.bad(this.check, signal)
      if (b) return b
      const t = this.txns.get(decodeURIComponent(ref))
      if (!t) return Response.json({ status: false, message: 'Transaction reference not found.', code: 'transaction_not_found' }, { status: 400 })
      const answer = JSON.stringify({ status: true, message: 'Verification successful', data: this.data(t) }).replace(/"id":"(\d+)"/, '"id":$1')
      return new Response(answer, { headers: { 'content-type': 'application/json' } })
    }
    return Response.json({ status: false, message: 'Not in the fake Paystack' }, { status: 404 })
  }

  /** The documented answer, including the card details that our site must never keep */
  data(t: Txn) {
    return {
      id: t.id, domain: t.domain, status: t.status, reference: t.reference, receipt_number: null, amount: t.amount, message: null, gateway_response: t.status === 'success' ? 'Successful' : 'Declined',
      paid_at: t.paid_at, created_at: t.created_at, channel: t.channel, currency: t.currency, ip_address: '127.0.0.1', metadata: t.metadata, fees: Math.round(t.amount * 0.0195),
      authorization: { authorization_code: 'AUTH_fake_never_store', bin: '408408', last4: '4081', exp_month: '12', exp_year: '2030', channel: t.channel, card_type: 'visa', reusable: true },
      customer: { id: 1, email: t.email, customer_code: 'CUS_fake', phone: null }, requested_amount: t.requested_amount,
    }
  }

  byCode(code: string) { return [...this.txns.values()].find((t) => t.code === code) }
  last() { return [...this.txns.values()].at(-1)! }
  pay(reference: string, change: Partial<Txn> = {}) { return Object.assign(this.txns.get(reference)!, { status: 'success', channel: 'mobile_money', paid_at: new Date().toISOString() }, change) }
  fail(reference: string) { return Object.assign(this.txns.get(reference)!, { status: 'failed', channel: 'card' }) }

  /** A signed message, as Paystack sends it. Returns the exact text and headers. */
  message(event: string, data: unknown, o: { at?: number; secret?: string } = {}) {
    const raw = JSON.stringify({ event, data }), t = Math.floor((o.at ?? Date.now()) / 1000)
    const v1 = createHmac('sha512', o.secret ?? this.webhookSecret).update(`${t}.${raw}`).digest('hex')
    return { raw, headers: { 'content-type': 'application/json', 'paystack-signature': `t=${t},v1=whk_fake0001:${v1}` } as Record<string, string> }
  }
  paid(reference: string, o: { at?: number; secret?: string } = {}) { return this.message('charge.success', this.data(this.txns.get(reference)!), o) }
}
