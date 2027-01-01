import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Talks to Paystack, and nothing else: settings, the signature on its messages, and the two calls we make.
 * Kept free of database code. Written against paystack.com/docs (read on 1 January 2027).
 */

const API = 'https://api.paystack.co'

export type Mode = 'test' | 'live'
export type PaymentSettings = {
  mode: Mode
  secretKey: string
  webhookSecret: string
  /** The switch, VITE_PAYSTACK_ENABLED */
  enabled: boolean
  /** Names of settings that are missing or do not fit together. Never their values. */
  problems: string[]
  /** Customers may start a new payment */
  canStart: boolean
  /** Payments that were already started can still be confirmed, even after the switch is turned off */
  canConfirm: boolean
}

/** Reads the settings fresh each time. Missing keys are a normal state, never an error. */
export function paymentSettings(env: Record<string, string | undefined> = process.env): PaymentSettings {
  const get = (k: string) => (env[k] ?? '').trim()
  const secretKey = get('PAYSTACK_SECRET_KEY'), webhookSecret = get('PAYSTACK_WEBHOOK_SECRET')
  const wanted = get('PAYSTACK_MODE').toLowerCase() || 'test'
  const mode: Mode = wanted === 'live' ? 'live' : 'test'
  const problems: string[] = []

  if (wanted !== 'live' && wanted !== 'test') problems.push('PAYSTACK_MODE must be test or live')
  const keyMode = secretKey.match(/^[sr]k_(test|live)_\w+$/)?.[1]
  if (!secretKey) problems.push('PAYSTACK_SECRET_KEY is missing')
  else if (!keyMode) problems.push('PAYSTACK_SECRET_KEY is not a Paystack secret key')
  else if (keyMode !== mode) problems.push(`PAYSTACK_SECRET_KEY is a ${keyMode} key, but PAYSTACK_MODE is ${mode}`)
  // Normally the signing secret (whsec_). An account that has no signing secret yet signs with its secret key instead.
  const old = webhookSecret.match(/^sk_(test|live)_\w+$/)?.[1]
  if (!webhookSecret) problems.push('PAYSTACK_WEBHOOK_SECRET is missing')
  else if (!/^whsec_\S+$/.test(webhookSecret) && !old) problems.push('PAYSTACK_WEBHOOK_SECRET is not a Paystack webhook signing secret')
  else if (old && old !== mode) problems.push(`PAYSTACK_WEBHOOK_SECRET is a ${old} key, but PAYSTACK_MODE is ${mode}`)
  if (mode === 'live' && !/^https:\/\//.test(get('SITE_URL'))) problems.push('SITE_URL is missing or does not start with https://')

  const enabled = get('VITE_PAYSTACK_ENABLED') === 'true', canConfirm = !problems.length
  return { mode, secretKey, webhookSecret, enabled, problems, canConfirm, canStart: enabled && canConfirm }
}

/* ---------- messages from Paystack ---------- */

const TOLERANCE_SECONDS = 300
const HEX = /^[0-9a-f]{128}$/
const same = (expected: Buffer, hex: string) => HEX.test(hex) && timingSafeEqual(expected, Buffer.from(hex, 'hex'))

/**
 * Is this message really from Paystack? Needs the exact bytes that arrived, before any JSON parsing.
 * Current method: "Paystack-Signature: t=<seconds>,v1=<key id>:<HMAC SHA512 of t.body>", at most 5 minutes old.
 * The older header has no time in it, so it is used only when the owner's account has no signing secret
 * (PAYSTACK_WEBHOOK_SECRET then holds the secret key). The two are never mixed.
 */
export function signatureOk(raw: Buffer, headers: Headers, secret: string, now = Date.now() / 1000): boolean {
  if (!secret) return false
  if (!secret.startsWith('whsec_'))
    return same(createHmac('sha512', secret).update(raw).digest(), headers.get('x-paystack-signature') ?? '')
  let t: string | null = null
  const given: string[] = []
  for (const part of (headers.get('paystack-signature') ?? '').slice(0, 4000).split(',')) {
    const i = part.indexOf('='), key = part.slice(0, i).trim(), value = part.slice(i + 1).trim()
    if (i < 1) continue
    if (key === 't') {
      if (t !== null || !/^\d{1,12}$/.test(value)) return false
      t = value
    } else if (key === 'v1' && value.includes(':')) given.push(value.slice(value.indexOf(':') + 1))
  }
  if (t === null || !given.length || Math.abs(now - Number(t)) > TOLERANCE_SECONDS) return false
  const expected = createHmac('sha512', secret).update(`${t}.`).update(raw).digest()
  return given.some((hex) => same(expected, hex))
}

/* ---------- calls to Paystack ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Transaction ids can be larger than JavaScript numbers hold exactly, so long ones are kept as text. */
export const parseExact = (text: string): unknown => JSON.parse(text.replace(/("id"\s*:\s*)(\d{16,})/g, '$1"$2"'))

async function call(s: PaymentSettings, path: string, init: RequestInit, ms: number): Promise<{ status: number; body: unknown } | null> {
  try {
    const res = await fetch(API + path, {
      ...init, redirect: 'error', signal: AbortSignal.timeout(ms),
      headers: { accept: 'application/json', authorization: `Bearer ${s.secretKey}`, ...init.headers },
    })
    const text = await res.text()
    let body: unknown = null
    try { body = parseExact(text) } catch { /* not JSON: an unexpected answer */ }
    return { status: res.status, body }
  } catch (e) {
    console.error('Paystack could not be reached', (e as Error).name)
    return null
  }
}

export type StartRequest = { email: string; amount: number; currency: string; reference: string; callbackUrl: string; order: string }

/** Starts a payment. Returns the address of Paystack's page, or null when it did not start. */
export async function initialize(s: PaymentSettings, p: StartRequest): Promise<string | null> {
  const r = await call(s, '/transaction/initialize', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: p.email, amount: String(p.amount), currency: p.currency, reference: p.reference, callback_url: p.callbackUrl,
      channels: ['mobile_money', 'card'], metadata: JSON.stringify({ order: p.order }),
    }),
  }, 10_000)
  const d = isObj(r?.body) && r.body.status === true && isObj(r.body.data) ? r.body.data : null
  // Send customers only to Paystack's own page, and only for the payment we asked for.
  if (d && d.reference === p.reference && typeof d.authorization_url === 'string' && /^https:\/\/checkout\.paystack\.com\/[\w-]+$/.test(d.authorization_url)) return d.authorization_url
  if (r) console.error('Paystack did not start the payment', r.status)
  return null
}

export type Check =
  | { kind: 'found'; status: string; transaction: string; amount: number | null; currency: string | null; channel: string; mode: string; paidAt: string | null }
  /** Paystack has never heard of this reference */
  | { kind: 'none' }
  /** No usable answer. Ask again later; decide nothing now. */
  | { kind: 'unreachable' }

/** Asks Paystack what happened to one payment. Reads data.status; the outer "status" only says that the question worked. */
export async function verify(s: PaymentSettings, reference: string, ms = 8_000): Promise<Check> {
  const r = await call(s, `/transaction/verify/${encodeURIComponent(reference)}`, {}, ms)
  if (!r || !isObj(r.body)) return { kind: 'unreachable' }
  if ((r.status === 404 || r.status === 400) && /reference.*not found|not.?found/i.test(`${String(r.body.message)} ${String(r.body.code)}`)) return { kind: 'none' }
  const d = r.status === 200 && r.body.status === true && isObj(r.body.data) ? r.body.data : null
  if (!d || d.reference !== reference || typeof d.status !== 'string') {
    console.error('Paystack gave an unexpected answer', r.status)
    return { kind: 'unreachable' }
  }
  const at = typeof d.paid_at === 'string' && !Number.isNaN(Date.parse(d.paid_at)) ? new Date(d.paid_at).toISOString() : null
  return {
    kind: 'found', status: d.status, transaction: String(d.id ?? ''), mode: String(d.domain ?? ''), paidAt: at,
    amount: typeof d.amount === 'number' && Number.isSafeInteger(d.amount) ? d.amount : null,
    currency: typeof d.currency === 'string' ? d.currency : null,
    channel: typeof d.channel === 'string' ? d.channel : '',
  }
}
