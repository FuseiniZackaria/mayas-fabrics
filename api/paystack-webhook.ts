import { db, json } from './_shared.js'
import { confirmPayment, notAvailable } from './_payments.js'
import { parseExact, paymentSettings, signatureOk } from './_paystack.js'
import { PAY_REF } from './_validate.js'

const MAX = 256 * 1024
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown, max = 100) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '')
/** Refund messages send the amount as text, payment messages as a number. */
const pesewas = (v: unknown) => { const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v; return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n < 1e10 ? n : null }

/**
 * Paystack calls this after a payment or refund. In order:
 *  1. the signature is checked against the exact bytes that arrived (401 if it does not match),
 *  2. the message is saved,
 *  3. our server asks Paystack itself about the payment, and the database settles it once.
 * 200 is sent only when all of that is safely done. Otherwise Paystack sends the message again later.
 */
export async function POST(request: Request): Promise<Response> {
  const s = paymentSettings()
  if (!s.canConfirm) return notAvailable()
  if (Number(request.headers.get('content-length') ?? 0) > MAX) return json({ error: 'Too large' }, 413)
  const raw = Buffer.from(await request.arrayBuffer().catch(() => new ArrayBuffer(0)))
  if (raw.length > MAX) return json({ error: 'Too large' }, 413)
  if (!signatureOk(raw, request.headers, s.webhookSecret)) return json({ error: 'Not accepted' }, 401)

  let body: unknown
  try { body = parseExact(raw.toString('utf8')) } catch { return json({ error: 'Unreadable' }, 400) }
  const event = isObj(body) ? text(body.event, 60) : '', d = isObj(body) && isObj(body.data) ? body.data : {}
  const refund = event.match(/^refund\.([a-z-]{1,30})$/)?.[1]
  if (event !== 'charge.success' && !refund) return json({ ok: true })      // a signed message we do not use, such as "ping"

  try {
    const sb = db()
    const mode = text(d.domain, 10)
    if (refund) {
      const reference = text(d.transaction_reference), amount = pesewas(d.amount)
      if (mode && mode !== s.mode) return json({ ok: true })
      const { error } = await sb.rpc('record_refund', { p_reference: reference, p_event_id: `${event}:${reference}:${text(d.refund_reference)}:${amount}`, p_state: refund, p_amount: amount })
      if (error) { console.error('record_refund failed', error.code); return json({ error: 'Could not save' }, 500) }
      return json({ ok: true })
    }

    const reference = text(d.reference), amount = pesewas(d.amount)
    const known = PAY_REF.test(reference) ? (await sb.from('payment_attempts').select('id').eq('reference', reference).maybeSingle()) : { data: null, error: null }
    if (known.error) { console.error('Payment lookup failed', known.error.code); return json({ error: 'Could not save' }, 500) }
    const { error } = await sb.from('payment_events').upsert({
      provider: 'paystack', event_id: `${event}:${mode}:${text(d.id, 40) || reference}`, ref: reference.slice(0, 60), success: true, amount: amount === null ? null : amount / 100,
      note: [mode === 'test' ? 'TEST, no real money.' : '', mode !== s.mode ? `Ignored: the shop takes ${s.mode} payments.` : '', text(d.currency, 8), known.data ? '' : 'No order matches this payment.'].filter(Boolean).join(' '),
    }, { onConflict: 'provider,event_id', ignoreDuplicates: true })
    if (error) { console.error('Payment message not saved', error.code); return json({ error: 'Could not save' }, 500) }
    if (!known.data) { console.warn('A payment matches no order'); return json({ ok: true }) }

    if (mode !== s.mode) return json({ ok: true })       // a test message while the shop is live, or the other way round

    // Short wait: Paystack expects an answer within a few seconds, and sends the message again if it gets none.
    const result = await confirmPayment(sb, s, reference, 4_000)
    if (result === 'unreachable' || result === 'no_attempt') return json({ error: 'Not confirmed yet' }, 503)
    return json({ ok: true })
  } catch (e) {
    console.error('Paystack message failed', (e as Error).name)
    return json({ error: 'Could not save' }, 500)
  }
}
