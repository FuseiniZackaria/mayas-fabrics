import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { json } from './_shared.js'
import { initialize, verify, type PaymentSettings } from './_paystack.js'

/** The same safe answer from every payment function while online payment is off. Nothing is read, saved or sent. */
export const notAvailable = () => json({ error: 'Online payment is not available yet. Choose WhatsApp instead.', code: 'payments_off' }, 503)

export type Settled = 'paid' | 'needs_checking' | 'already' | 'failed' | 'waiting' | 'no_attempt' | 'unreachable'

/**
 * The one way a payment is confirmed, used by the webhook and by the order page.
 * Asks Paystack directly, then lets the database decide and save everything in one step, once.
 */
export async function confirmPayment(sb: SupabaseClient, s: PaymentSettings, reference: string, ms?: number): Promise<Settled> {
  const c = await verify(s, reference, ms)
  if (c.kind === 'unreachable') return 'unreachable'
  if (c.kind === 'none') return 'no_attempt'
  const { data, error } = await sb.rpc('settle_payment', {
    p_reference: reference, p_status: c.status, p_transaction: c.transaction, p_amount: c.amount, p_currency: c.currency,
    p_channel: c.channel, p_mode: c.mode, p_paid_at: c.paidAt,
  })
  if (error) { console.error('settle_payment failed', error.code); return 'unreachable' }
  if (data === 'needs_checking') console.warn('A payment needs checking', reference)
  return data as Settled
}

export type Attempt = { reference: string; status: string }
/** The order's tries to pay that could still turn into a payment, newest first. */
export async function openAttempts(sb: SupabaseClient, orderId: string, mode: string): Promise<Attempt[]> {
  const { data } = await sb.from('payment_attempts').select('reference,status').eq('order_id', orderId).eq('mode', mode)
    .in('status', ['starting', 'open', 'failed']).order('id', { ascending: false }).limit(3)
  return (data ?? []) as Attempt[]
}

type Begun = { state: 'new' | 'open' | 'starting' | 'paid' | 'checking' | 'closed' | 'ended'; reference?: string; url?: string; amount?: number; currency?: string }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/**
 * Sends the customer to Paystack for an order that is already saved. The amount comes from the database and the email
 * from the signed-in session. A payment page that is still open is used again, so one order has one open payment.
 */
export async function startPayment(sb: SupabaseClient, s: PaymentSettings, order: { id: string; ref: string }, email: string, site: string): Promise<Response> {
  for (let tries = 0; ; tries++) {
    const reference = `${order.ref}-${randomBytes(5).toString('hex')}`
    const { data, error } = await sb.rpc('begin_payment', { p_order: order.id, p_reference: reference, p_mode: s.mode })
    if (error) { console.error('begin_payment failed', error.code); return json({ error: 'The payment could not be started. Try again in a minute.', ref: order.ref }, 500) }
    const b = data as Begun
    if (b.state === 'open') return json({ ref: order.ref, checkoutUrl: b.url })
    if (b.state === 'starting') {
      // A double tap: the other request is asking Paystack right now. Wait for its answer.
      if (tries < 12) { await wait(500); continue }
      return json({ error: 'Your payment is already being prepared. Wait a minute, then try again.', ref: order.ref }, 409)
    }
    if (b.state === 'ended') return json({ error: 'The time to pay for this order has ended. Please order again.', code: 'order_closed', ref: order.ref }, 409)
    if (b.state === 'closed') return json({ error: 'This order can no longer be paid online. Please order again, or message us on WhatsApp.', code: 'order_closed', ref: order.ref }, 409)
    if (b.state !== 'new') return json({ ref: order.ref })       // paid, or the owner is checking it: show the order page

    const url = await initialize(s, { email, amount: Number(b.amount), currency: b.currency!, reference, callbackUrl: `${site}/order/${order.ref}`, order: order.ref })
    if (url) {
      const { error: failed } = await sb.from('payment_attempts').update({ status: 'open', url, updated_at: new Date().toISOString() }).eq('reference', reference).eq('status', 'starting')
      if (!failed) return json({ ref: order.ref, checkoutUrl: url })
      console.error('The payment page could not be saved', failed.code)
    }
    // It did not start, or we cannot tell (for example a slow answer). Ask before giving the stock back.
    // The customer never received a payment page for this try, and a payment that still arrived would be flagged, not lost.
    const known = await confirmPayment(sb, s, reference, 5_000)
    if (['paid', 'needs_checking', 'already'].includes(known)) return json({ ref: order.ref })
    await sb.rpc('payment_not_started', { p_reference: reference })
    return json({ error: 'We could not reach Paystack, so nothing was charged. Try again, or order on WhatsApp.', code: 'pay_start', ref: order.ref }, 502)
  }
}
