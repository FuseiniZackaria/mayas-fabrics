import { caller, db, json, limit, notFound, readJson, teamRole } from './_shared.js'
import { confirmPayment, notAvailable, openAttempts, type Settled } from './_payments.js'
import { paymentSettings } from './_paystack.js'
import { REF } from './_validate.js'

/**
 * The order page asks this when a customer comes back from Paystack, in case the webhook is late.
 * Takes only an order number, never a payment reference or a result, and only for the customer's own order (or the team).
 */
export async function POST(request: Request): Promise<Response> {
  const s = paymentSettings()
  if (!s.canConfirm) return notAvailable()
  const body = await readJson<{ ref?: unknown }>(request, 1_024)
  if (body instanceof Response) return body
  try {
    const sb = db()
    const who = await caller(sb, request)
    if (!who) return notFound()
    const wait = await limit(sb, `paycheck:user:${who.user.id}`, 30, 300)
    if (wait) return wait
    const ref = typeof body?.ref === 'string' ? body.ref.toUpperCase() : ''
    if (!REF.test(ref)) return notFound()
    const { data: order } = await sb.from('orders').select('id,user_id,payment_method').eq('ref', ref).maybeSingle()
    if (!order || (order.user_id !== who.user.id && !(await teamRole(sb, who)))) return notFound()
    if (order.payment_method !== 'paystack') return json({ result: 'waiting' })
    const results: Settled[] = []
    for (const a of await openAttempts(sb, order.id, s.mode)) results.push(await confirmPayment(sb, s, a.reference))
    return json({ result: results.find((r) => r === 'paid' || r === 'needs_checking') ?? results[0] ?? 'waiting' })
  } catch (e) {
    console.error('Payment check failed', (e as Error).name)
    return json({ error: 'The payment could not be checked. Try again in a minute.' }, 500)
  }
}
