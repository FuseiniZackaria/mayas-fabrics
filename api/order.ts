import { caller, db, ipKey, json, limit, notFound, teamRole } from './_shared.js'
import { REF } from './_validate.js'

const COLUMNS = 'id,ref,user_id,customer_name,phone,fulfilment,area,address,note,items,subtotal,delivery_fee,total,payment_method,payment_status,payment_note,status,created_at,needs_attention,hold_until,hold_ended_at'

/**
 * One order, for its own signed-in customer, or for the owner or staff after MFA.
 * Everyone else gets the same "not found", whether or not the order exists.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const sb = db()
    const byIp = await limit(sb, `order:ip:${ipKey(request)}`, 120, 60)
    if (byIp) return byIp
    const who = await caller(sb, request)
    if (!who) return notFound()
    const byUser = await limit(sb, `order:user:${who.user.id}`, 60, 60)
    if (byUser) return byUser
    const ref = (new URL(request.url).searchParams.get('ref') ?? '').toUpperCase()
    if (!REF.test(ref)) return notFound()
    const { data } = await sb.from('orders').select(COLUMNS).eq('ref', ref).maybeSingle()
    if (!data) return notFound()
    const team = await teamRole(sb, who)
    if (data.user_id !== who.user.id && !team) return notFound()
    const { user_id: _, ...order } = data
    // Notes written for the owner are not for the customer, who only needs to know that we are looking at it.
    return json(team ? order : { ...order, payment_note: '', needs_attention: order.needs_attention ? 'We are checking this order.' : '' })
  } catch (e) {
    console.error('Order lookup failed', (e as Error).message)
    return notFound()
  }
}
