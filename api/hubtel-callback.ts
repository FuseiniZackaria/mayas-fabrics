import { createHash, timingSafeEqual } from 'node:crypto'
import { db, hubtelAuth, json } from './_shared.js'
import { judgeCallback, judgeStatus, REF } from './_validate.js'

const matches = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/**
 * Asks Hubtel's Transaction Status service whether this order is really paid.
 * Hubtel only answers requests from server addresses it has approved (at most 4), so this stays off
 * (HUBTEL_STATUS_CHECK not "on") until Hubtel has approved a fixed address for this server.
 */
async function confirmWithHubtel(ref: string, total: number): Promise<boolean> {
  try {
    const res = await fetch(`https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(process.env.HUBTEL_MERCHANT_ACCOUNT ?? '')}/status?clientReference=${encodeURIComponent(ref)}`,
      { headers: { accept: 'application/json', authorization: hubtelAuth() }, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) { console.error('Hubtel status check failed', res.status); return false }
    return judgeStatus(ref, total, await res.json())
  } catch (e) {
    console.error('Hubtel status check failed', (e as Error).name)
    return false
  }
}

/**
 * Hubtel calls this after a payment. Checks, in order:
 *  1. the secret key in the address matches this order (constant-time comparison),
 *  2. Hubtel reports this same order reference,
 *  3. optionally, Hubtel's status service agrees,
 *  4. the database checks the amount, processes each payment message once, and never lets a late "failed" undo a payment.
 * Returning to our site from Hubtel is never taken as proof of payment.
 */
export async function POST(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams
  const ref = q.get('ref') ?? '', key = q.get('key') ?? ''
  if (!REF.test(ref) || key.length < 20 || key.length > 200) return json({ error: 'Not found' }, 404)
  // Read the body whatever label Hubtel puts on it, so a real payment is never turned away. Size is still limited.
  const text = await request.text().catch(() => '')
  if (text.length > 16_384) return json({ error: 'Too large' }, 413)
  let body: unknown
  try { body = JSON.parse(text) } catch { return json({ error: 'Unreadable' }, 400) }
  try {
    const sb = db()
    const { data: order } = await sb.from('orders').select('id,ref,total,callback_token').eq('ref', ref).maybeSingle()
    if (!order || !matches(key, order.callback_token)) return json({ error: 'Not found' }, 404)

    const verdict = judgeCallback(order.ref, body, createHash('sha256').update(text).digest('hex').slice(0, 32))
    if ('error' in verdict) return json({ error: verdict.error }, 400)
    const verified = !verdict.success || process.env.HUBTEL_STATUS_CHECK !== 'on' ? true : await confirmWithHubtel(order.ref, Number(order.total))

    const { data: result, error } = await sb.rpc('record_payment', {
      p_ref: order.ref, p_event_id: verdict.eventId, p_success: verdict.success, p_amount: verdict.amount, p_verified: verified, p_note: verdict.note,
    })
    if (error) { console.error('record_payment failed', error.code); return json({ error: 'Could not save' }, 500) }
    if (result !== 'paid' && result !== 'duplicate' && result !== 'already_paid') console.warn('Hubtel callback needs a look', order.ref, result)
    return json({ ok: true })
  } catch (e) {
    console.error('Hubtel callback failed', (e as Error).message)
    return json({ error: 'Could not save' }, 500)
  }
}
