import { randomBytes } from 'node:crypto'
import { caller, db, hubtelAuth, hubtelConfigured, json, limit, readJson, siteUrl } from './_shared.js'
import { parseCheckout } from './_validate.js'

type Created = { id: string; ref: string; total: number; payment_method: 'hubtel' | 'whatsapp'; checkout_url: string | null; payment_status: string; repeat: boolean }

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
    if (v.details.payment_method === 'hubtel' && !hubtelConfigured()) return json({ error: 'Online payment is not switched on yet. Choose WhatsApp instead.' }, 400)

    const ref = `MF${Date.now().toString(36)}${randomBytes(3).toString('hex')}`.toUpperCase()
    const callbackToken = randomBytes(24).toString('hex')
    const { data, error } = await sb.rpc('create_order', {
      p_user: who.user.id, p_key: v.orderKey, p_cart: v.items, p_details: v.details, p_expected_total: v.expectedTotal,
      p_ref: ref, p_token: randomBytes(18).toString('hex'), p_callback_token: callbackToken,
    })
    if (error) {
      if (error.hint === 'price_changed') return json({ error: 'Prices changed since you filled your cart.', code: 'price_changed', total: Number(error.details) }, 409)
      if (error.code === 'P0001' && (error.hint === 'customer' || error.hint === 'key_reused')) return json({ error: error.message, code: error.hint }, 400)
      console.error('create_order failed', error.code)
      return json({ error: 'The order could not be saved. Try again, or order on WhatsApp.' }, 500)
    }
    const o = data as Created
    if (o.payment_method === 'whatsapp') return json({ ref: o.ref })
    // A repeat of an order that already has a payment page: send the customer back to the same one.
    if (o.repeat) return json(o.checkout_url && o.payment_status === 'pending' ? { ref: o.ref, checkoutUrl: o.checkout_url } : { ref: o.ref })

    const site = siteUrl(request)
    const orderPage = `${site}/order/${o.ref}`   // no secret in this address: the page asks the customer to sign in
    const res = await fetch('https://payproxyapi.hubtel.com/items/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: hubtelAuth() },
      body: JSON.stringify({
        totalAmount: o.total,
        description: `Maya's Fabrics order ${o.ref}`,
        // The key in this address is known only to our server and Hubtel.
        callbackUrl: `${site}/api/hubtel-callback?ref=${o.ref}&key=${callbackToken}`,
        returnUrl: orderPage,
        cancellationUrl: orderPage,
        merchantAccountNumber: process.env.HUBTEL_MERCHANT_ACCOUNT,
        clientReference: o.ref,
        payeeName: v.details.customer_name,
        payeeMobileNumber: v.details.phone,
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    const out = await res?.json().catch(() => null)
    const checkoutUrl: unknown = out?.data?.checkoutUrl
    if (typeof checkoutUrl !== 'string' || !/^https:\/\/[^/]*hubtel\.com\//i.test(checkoutUrl)) {
      console.error('Hubtel did not start the payment', res?.status, out?.responseCode)
      await sb.rpc('system_cancel_order', { p_order: o.id, p_note: 'Hubtel did not start the payment.' })
      return json({ error: 'Hubtel could not start the payment. Try again, or order on WhatsApp.' }, 502)
    }
    await sb.from('orders').update({ checkout_url: checkoutUrl }).eq('id', o.id)
    return json({ ref: o.ref, checkoutUrl })
  } catch (e) {
    console.error('Checkout failed', (e as Error).message)
    return json({ error: 'The order could not be saved. Try again, or order on WhatsApp.' }, 500)
  }
}
