import { caller, db, ipKey, json, limit, teamRole } from './_shared.js'
import { paymentSettings } from './_paystack.js'

/**
 * Is online payment ready? Everyone gets yes or no. The owner (after MFA) also gets the names of settings that are
 * missing, never their values, and how many payments match no order.
 */
export async function GET(request: Request): Promise<Response> {
  const s = paymentSettings()
  const open = { available: s.canStart }
  if (new URL(request.url).searchParams.get('full') !== '1') return json(open)
  try {
    const sb = db()
    const wait = await limit(sb, `payments:ip:${ipKey(request)}`, 60, 60)
    if (wait) return wait
    const who = await caller(sb, request)
    if (!who || (await teamRole(sb, who)) !== 'owner') return json(open)
    const { count } = await sb.from('payment_events').select('id', { count: 'exact', head: true }).eq('provider', 'paystack').like('note', '%No order matches%')
    return json({ ...open, enabled: s.enabled, mode: s.mode, problems: s.problems, unmatched: count ?? 0 })
  } catch (e) {
    console.error('Payment status failed', (e as Error).name)
    return json(open)
  }
}
