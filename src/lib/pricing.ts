import type { CartLine, OrderItem, Product, Settings } from './types.ts'

/** Works out an order from the shop's own prices. Used by the browser (demo) and by the server (live). */
export function priceOrder(
  lines: CartLine[], products: Product[], settings: Settings, fulfilment: 'delivery' | 'pickup', area: string,
): { items: OrderItem[]; subtotal: number; delivery_fee: number | null; total: number } {
  if (!Array.isArray(lines) || !lines.length || lines.length > 60) throw new Error('Your cart is empty.')
  const used = new Map<string, number>()
  const items = lines.map((l) => {
    const p = products.find((x) => x.id === l.productId && x.published)
    if (!p) throw new Error('Something in your cart is no longer in the shop. Remove it and try again.')
    const qty = Number(l.qty)
    if (!Number.isInteger(qty) || qty < p.min_qty || qty > 1000) throw new Error(`Check the quantity for ${p.name}.`)
    if (l.option && !p.options.some((o) => o.name === l.option)) throw new Error(`Choose an available option for ${p.name}.`)
    if (p.options.length && !l.option) throw new Error(`Choose an option for ${p.name}.`)
    const sum = (used.get(p.id) ?? 0) + qty
    used.set(p.id, sum)
    if (p.stock !== null && sum > p.stock) throw new Error(p.stock ? `Only ${p.stock} left of ${p.name}.` : `${p.name} is sold out.`)
    return { product_id: p.id, name: p.name, option: l.option, qty, unit: p.unit, price: p.price === null ? null : Number(p.price) }
  })
  const round = (n: number) => Math.round(n * 100) / 100
  const subtotal = round(items.reduce((t, i) => t + (i.price ?? 0) * i.qty, 0))
  let delivery_fee: number | null = 0
  if (fulfilment === 'delivery') delivery_fee = settings.zones.find((z) => z.name === area)?.fee ?? null
  return { items, subtotal, delivery_fee, total: round(subtotal + (delivery_fee ?? 0)) }
}
