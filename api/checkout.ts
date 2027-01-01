import { randomBytes } from 'node:crypto'
import { caller, db, json, limit, readJson, siteUrl } from './_shared.js'
import { notAvailable, startPayment } from './_payments.js'
import { paymentSettings } from './_paystack.js'
import { parseCheckout } from './_validate.js'

type Created = { id: string; ref: string; total: number; payment_method: 'paystack' | 'whatsapp'; status: string; payment_status: string; repeat: boolean }

/**
 * Creates the order. The database works out prices, stock and totals again inside create_order, in one transaction.
 * Nothing about price, total, user or status is taken from the browser.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJson<unknown>(request, 32_768)
  if (body instanceof Response) return body
  try {
    const sb = db()
    const who = await caller(sb, request)
    if (!who) return json({ error: 'Sign in again, then place your order.', code: 'signin' }, 401)
    if (!who.user.email_confirmed_at) return json({ error: 'Confirm your email address first. We can send the link again from the sign-in page.', code: 'unconfirmed' }, 403)
    const wait = await limit(sb, `checkout:user:${who.user.id}`, 5, 600)
    if (wait) return wait

    const v = parseCheckout(body)
    if ('error' in v) return json({ error: v.error }, 400)
    const pay = paymentSettings()
    if (v.details.payment_method === 'paystack' && !pay.canStart) return notAvailable()

    const ref = `MF${Date.now().toString(36)}${randomBytes(3).toString('hex')}`.toUpperCase()
    const { data, error } = await sb.rpc('create_order', {
      p_user: who.user.id, p_key: v.orderKey, p_cart: v.items, p_details: v.details, p_expected_total: v.expectedTotal,
      p_ref: ref, p_token: randomBytes(18).toString('hex'), p_callback_token: randomBytes(24).toString('hex'),
    })
    if (error) {
      if (error.hint === 'price_changed') return json({ error: 'Prices changed since you filled your cart.', code: 'price_changed', total: Number(error.details) }, 409)
      if (error.code === 'P0001' && (error.hint === 'customer' || error.hint === 'key_reused')) return json({ error: error.message, code: error.hint }, 400)
      console.error('create_order failed', error.code)
      return json({ error: 'The order could not be saved. Try again, or order on WhatsApp.' }, 500)
    }
    const o = data as Created
    if (o.payment_method === 'whatsapp') return json({ ref: o.ref })
    // The same checkout sent again after its payment could not start: that order is closed, so a new one is needed.
    if (o.status === 'cancelled') return json({ error: 'That order was closed. Press the button again to place a new one.', code: 'order_closed', ref: o.ref }, 409)
    // A repeat (double tap, or a second try) goes back to the same open payment.
    return await startPayment(sb, pay, o, who.user.email!, siteUrl(request))
  } catch (e) {
    console.error('Checkout failed', (e as Error).message)
    return json({ error: 'The order could not be saved. Try again, or order on WhatsApp.' }, 500)
  }
}
