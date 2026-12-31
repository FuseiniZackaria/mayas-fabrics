import type { Order, OrderStatus, Product } from './types'

/** The parts of an order the dashboard adds up */
export type Sale = Pick<Order, 'id' | 'items' | 'total' | 'payment_status' | 'status' | 'created_at' | 'hold_ended_at'>

/** Months are "2026-12". Ghana is on UTC all year, so UTC months are the shop's months. */
export const monthOf = (d: string | Date) => new Date(d).toISOString().slice(0, 7)
export const shiftMonth = (m: string, by: number) => {
  const [y, n] = m.split('-').map(Number)
  return monthOf(new Date(Date.UTC(y, n - 1 + by, 1)))
}
export const monthStart = (m: string) => `${m}-01T00:00:00.000Z`
export const monthName = (m: string, month: 'long' | 'short' = 'long', year = true) =>
  new Date(monthStart(m)).toLocaleDateString('en-GB', { month, ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })

/** Never paid, never confirmed, and its stock went back on the shelf */
export const lapsed = (o: Sale) => o.status !== 'cancelled' && o.payment_status !== 'paid' && (o.payment_status === 'failed' || (o.status === 'new' && !!o.hold_ended_at))
/** Orders that count as sales: everything except cancelled and lapsed ones */
export const counts = (o: Sale) => o.status !== 'cancelled' && !lapsed(o)

export interface Money { orders: number; value: number; paid: number; due: number }
const add = (list: Sale[]): Money => list.filter(counts).reduce((t, o) => {
  const v = Number(o.total), paid = o.payment_status === 'paid'
  return { orders: t.orders + 1, value: t.value + v, paid: t.paid + (paid ? v : 0), due: t.due + (paid ? 0 : v) }
}, { orders: 0, value: 0, paid: 0, due: 0 })

export type Stage = OrderStatus | 'lapsed'

/** What the shop pays for one yard or piece, from a date (YYYY-MM-DD) on. null means not known. */
export interface Cost { product_id: string; since: string; cost: number | null }

/** The cost of one product on a day. Sales from before the first cost was typed in use that first cost. */
export function costOn(mine: Cost[], day: string): number | null {
  const byDate = [...mine].sort((a, b) => a.since.localeCompare(b.since))
  const hit = byDate.findLast((c) => c.since <= day) ?? byDate[0]
  return hit?.cost === null || hit === undefined ? null : Number(hit.cost)
}

/** Everything the dashboard shows for one month, plus the six months that end with it. */
export function figures(sales: Sale[], products: Pick<Product, 'id' | 'category'>[], month: string, costs: Cost[] = []) {
  const mine = sales.filter((o) => monthOf(o.created_at) === month), good = mine.filter(counts)
  const total = add(mine)
  const category = new Map(products.map((p) => [p.id, p.category]))
  const cats = new Map<string, number>(), best = new Map<string, { name: string; value: number; qty: number; unit: string }>()
  const costOf = new Map<string, Cost[]>()
  for (const c of costs) costOf.set(c.product_id, [...(costOf.get(c.product_id) ?? []), c])
  // Cost and profit only cover items whose price and cost are both known, so a missing cost never looks like profit.
  let yards = 0, pieces = 0, cost = 0, costed = 0, uncosted = 0
  for (const { i, day } of good.flatMap((o) => o.items.map((i) => ({ i, day: new Date(o.created_at).toISOString().slice(0, 10) })))) {
    const value = (i.price ?? 0) * i.qty, cat = category.get(i.product_id) ?? 'Removed products'
    if (i.unit === 'yard') yards += i.qty; else pieces += i.qty
    const each = costOn(costOf.get(i.product_id) ?? [], day)
    if (each === null) uncosted++
    else if (i.price !== null) { cost += each * i.qty; costed += value }
    if (value) cats.set(cat, (cats.get(cat) ?? 0) + value)
    const b = best.get(i.product_id) ?? { name: i.name, value: 0, qty: 0, unit: i.unit }
    best.set(i.product_id, { ...b, value: b.value + value, qty: b.qty + i.qty })
  }
  const ranked = [...cats].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  const rest = ranked.slice(5).reduce((t, c) => t + c.value, 0)
  const stages: Record<Stage, number> = { new: 0, confirmed: 0, ready: 0, completed: 0, cancelled: 0, lapsed: 0 }
  for (const o of mine) stages[lapsed(o) ? 'lapsed' : o.status]++
  const [y, n] = month.split('-').map(Number)
  const days = Array.from({ length: new Date(Date.UTC(y, n, 0)).getUTCDate() }, (_, d) => {
    const day = `${month}-${String(d + 1).padStart(2, '0')}`
    return { day, ...add(mine.filter((o) => new Date(o.created_at).toISOString().slice(0, 10) === day)) }
  })
  return {
    ...total,
    average: total.orders ? total.value / total.orders : null,
    paidShare: total.value ? total.paid / total.value : null,
    /** Orders whose total is not final because an item has no agreed price */
    unpriced: good.filter((o) => o.items.some((i) => i.price === null)).length,
    /** null until at least one sold item has a price and a cost */
    cost: costed ? cost : null,
    profit: costed ? costed - cost : null,
    margin: costed ? (costed - cost) / costed : null,
    /** Order lines left out of cost and profit because nobody typed in the cost */
    uncosted,
    yards, pieces, stages, days,
    categories: rest ? [...ranked.slice(0, 5), { name: 'Other', value: rest }] : ranked,
    best: [...best.values()].sort((a, b) => b.value - a.value || b.qty - a.qty).slice(0, 5),
    months: Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => ({ month: m, ...add(sales.filter((o) => monthOf(o.created_at) === m)) })),
  }
}

/** Round axis steps: 0, 500, 1,000… Always at least 1 apart. */
export function ticks(max: number, about = 4): number[] {
  if (max <= 0) return [0, 1]
  const raw = max / about, pow = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 5, 10].map((k) => k * pow).find((s) => s >= raw)!)
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}
