import { caller, db, json, limit, notFound, readJson, siteUrl } from './_shared.js'
import { confirmPayment, notAvailable, openAttempts, startPayment } from './_payments.js'
import { paymentSettings } from './_paystack.js'
import { REF } from './_validate.js'

/** "Pay now" on the order page: the customer came back without paying and wants to try again. Own orders only. */
export async function POST(request: Request): Promise<Response> {
  const s = paymentSettings()
  if (!s.canStart) return notAvailable()
  const body = await readJson<{ ref?: unknown }>(request, 1_024)
  if (body instanceof Response) return body
  try {
    const sb = db()
    const who = await caller(sb, request)
    if (!who) return json({ error: 'Sign in again, then pay.', code: 'signin' }, 401)
    if (!who.user.email_confirmed_at || !who.user.email) return json({ error: 'Confirm your email address first.', code: 'unconfirmed' }, 403)
    const wait = await limit(sb, `pay:user:${who.user.id}`, 10, 600)
    if (wait) return wait
    const ref = typeof body?.ref === 'string' ? body.ref.toUpperCase() : ''
    if (!REF.test(ref)) return notFound()
    const { data: order } = await sb.from('orders').select('id,ref,user_id').eq('ref', ref).maybeSingle()
    if (!order || order.user_id !== who.user.id) return notFound()
    // Did an earlier try go through, or fail for good? Ask first, so nobody pays twice.
    for (const a of await openAttempts(sb, order.id, s.mode)) if (a.status !== 'starting') await confirmPayment(sb, s, a.reference, 5_000)
    return await startPayment(sb, s, order, who.user.email, siteUrl(request))
  } catch (e) {
    console.error('Payment start failed', (e as Error).name)
    return json({ error: 'The payment could not be started. Try again in a minute.' }, 500)
  }
}
