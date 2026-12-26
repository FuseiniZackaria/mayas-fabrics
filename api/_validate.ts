/**
 * Checks requests before they reach the database. No prices, totals, user ids or statuses are taken from the browser:
 * only what the customer chose. Kept free of other imports so it can be tested on its own.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number, required = false): string | null => {
  if (v === undefined || v === null) return required ? null : ''
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (s.length > max || (required && !s)) return null
  return s
}

export type CheckoutRequest = {
  orderKey: string
  items: { productId: string; option: string | null; qty: number }[]
  details: { customer_name: string; phone: string; fulfilment: 'delivery' | 'pickup'; area: string; address: string; note: string; payment_method: 'hubtel' | 'whatsapp' }
  expectedTotal: number | null
}

export function parseCheckout(b: unknown): CheckoutRequest | { error: string } {
  if (!isObj(b)) return { error: 'The order could not be read. Try again.' }
  if (typeof b.orderKey !== 'string' || !UUID.test(b.orderKey)) return { error: 'Refresh the page, then try again.' }
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 60) return { error: 'Your cart is empty.' }
  const items: CheckoutRequest['items'] = []
  for (const l of b.items) {
    if (!isObj(l) || typeof l.productId !== 'string' || !UUID.test(l.productId)) return { error: 'Something in your cart is no longer in the shop. Remove it and try again.' }
    const option = l.option === null || l.option === undefined || l.option === '' ? null : str(l.option, 80)
    if (option === null && l.option !== null && l.option !== undefined && l.option !== '') return { error: 'Choose an available option.' }
    if (typeof l.qty !== 'number' || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 1000) return { error: 'Check the quantities in your cart.' }
    items.push({ productId: l.productId.toLowerCase(), option, qty: l.qty })   // only these three fields go on
  }
  const customer_name = str(b.customer_name, 80, true)
  if (!customer_name) return { error: 'Enter your name.' }
  const phone = typeof b.phone === 'string' ? b.phone.replace(/[\s-]/g, '') : ''
  if (!/^(0\d{9}|\+?233\d{9})$/.test(phone)) return { error: 'Enter a Ghana phone number, like 0551234567.' }
  if (b.fulfilment !== 'delivery' && b.fulfilment !== 'pickup') return { error: 'Choose delivery or pickup.' }
  if (b.payment_method !== 'hubtel' && b.payment_method !== 'whatsapp') return { error: 'Choose how you want to pay.' }
  const area = str(b.area, 80), address = str(b.address, 300), note = str(b.note, 600)
  if (area === null || address === null || note === null) return { error: 'Some details are too long. Shorten them and try again.' }
  if (b.fulfilment === 'delivery' && !address) return { error: 'Enter your delivery address.' }
  let expectedTotal: number | null = null
  if (b.expectedTotal !== undefined && b.expectedTotal !== null) {
    if (typeof b.expectedTotal !== 'number' || !Number.isFinite(b.expectedTotal) || b.expectedTotal < 0 || b.expectedTotal > 10_000_000) return { error: 'Refresh the page, then try again.' }
    expectedTotal = Math.round(b.expectedTotal * 100) / 100
  }
  return {
    orderKey: b.orderKey.toLowerCase(), items, expectedTotal,
    details: { customer_name, phone, fulfilment: b.fulfilment, area: b.fulfilment === 'delivery' ? area : '', address: b.fulfilment === 'delivery' ? address : '', note, payment_method: b.payment_method },
  }
}

export const REF = /^MF[A-Z0-9]{4,30}$/

export type CallbackVerdict = { success: boolean; amount: number | null; eventId: string; note: string } | { error: string }

/**
 * Reads a Hubtel Online Checkout callback for one order. It never marks anything paid by itself:
 * the database does that after checking the amount, and only once per payment message.
 */
export function judgeCallback(ref: string, body: unknown, bodyHash: string): CallbackVerdict {
  if (!isObj(body) || !isObj(body.Data)) return { error: 'Unreadable' }
  const d = body.Data
  if (d.ClientReference !== ref) return { error: 'Reference does not match' }
  const success = body.ResponseCode === '0000' && String(d.Status ?? '').toLowerCase() === 'success'
  const n = Number(d.Amount)
  const amount = d.Amount !== undefined && d.Amount !== null && d.Amount !== '' && Number.isFinite(n) ? Math.round(n * 100) / 100 : null
  const id = [d.CheckoutId, d.SalesInvoiceId].filter((x) => typeof x === 'string' && x.length <= 100).join(':')
  return {
    success, amount,
    eventId: `${id || `body:${bodyHash}`}:${success ? 'success' : 'failed'}`,
    note: `Hubtel ${typeof d.SalesInvoiceId === 'string' ? d.SalesInvoiceId.slice(0, 60) : typeof d.CheckoutId === 'string' ? d.CheckoutId.slice(0, 60) : ''}`.trim(),
  }
}

/** Reads Hubtel's transaction status reply. Paid only when status, reference, amount and currency all agree. */
export function judgeStatus(ref: string, total: number, body: unknown): boolean {
  if (!isObj(body) || !isObj(body.data)) return false
  const d = body.data
  const currency = d.currencyCode ?? d.currencycode
  return String(d.status ?? '').toLowerCase() === 'paid'
    && d.clientReference === ref
    && Number.isFinite(Number(d.amount)) && Number(d.amount) + 0.001 >= total
    && (currency === null || currency === undefined || currency === '' || String(currency).toUpperCase() === 'GHS')
}
