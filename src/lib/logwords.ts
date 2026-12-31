import type { LogEntry } from './types'

/* Turns the database's activity log into plain words. */

const fields: Record<string, string> = {
  price: 'Price', was_price: 'Old price', stock: 'Stock', cost: 'Cost', name: 'Name', slug: 'Web address', category: 'Category', type: 'Type', description: 'Description', unit: 'Sold by the', min_qty: 'Smallest order',
  options: 'Colours and designs', images: 'Photos', display: 'Hanger picture', sample: 'Needs checking', featured: 'On the home page', published: 'In the shop',
  status: 'Status', payment_status: 'Payment', payment_method: 'Paid by', payment_note: 'Payment note', needs_attention: 'Needs attention', hold_until: 'Stock held until', hold_ended_at: 'Stock hold ended', stock_taken: 'Stock taken', total: 'Total', subtotal: 'Items total', delivery_fee: 'Delivery fee', items: 'Items', fulfilment: 'Delivery or pickup',
  role: 'Role', since: 'From', phone: 'Phone', whatsapp: 'WhatsApp', handle: 'Social media name', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', address: 'Address', map_url: 'Google Maps link', hours: 'Opening hours', story: 'About the shop',
  delivery_days: 'Delivery days', no_delivery_dates: 'Days off', zones: 'Areas and fees', pickup: 'Pickup', categories: 'Categories', women_categories: 'Women categories', men_categories: 'Men categories',
}
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const states: Record<string, string> = { new: 'New', confirmed: 'Confirmed', ready: 'Ready to go', completed: 'Completed', cancelled: 'Cancelled', unpaid: 'Not paid', pending: 'Waiting for payment', paid: 'Paid', failed: 'Payment failed', owner: 'Owner', staff: 'Staff' }
const cut = (t: string) => (t.length > 120 ? `${t.slice(0, 119)}…` : t)

export function logValue(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'empty'
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  if (Array.isArray(v)) {
    if (!v.length) return 'none'
    if (key === 'images') return `${v.length} ${v.length === 1 ? 'photo' : 'photos'}`
    return cut(v.map((x) => (key === 'delivery_days' ? days[Number(x)] : x && typeof x === 'object' ? [x.name, x.fee === undefined ? '' : `GH₵${x.fee}`].filter(Boolean).join(' ') || 'item' : String(x))).join(', '))
  }
  if (typeof v === 'object') return cut(JSON.stringify(v))
  const t = String(v)
  if (key === 'display') return 'a picture'
  if (['status', 'payment_status', 'role'].includes(key)) return states[t] ?? t
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
  return cut(t)
}

/** What changed in one entry, a line for each field. New and removed things list nothing, except a new cost. */
export function logLines(e: LogEntry): { name: string; from: string | null; to: string }[] {
  let a = e.old_values ?? {}, b = e.new_values ?? {}
  if (e.entity === 'product_costs' && e.action === 'insert') return [{ name: 'Cost', from: null, to: logValue('cost', b.cost) }]
  if (e.action !== 'update') return []
  // Shop details are kept in one block, so look inside it for the parts that really changed.
  if (e.entity === 'settings' && b.data && typeof b.data === 'object') { a = (a.data ?? {}) as Record<string, unknown>; b = b.data as Record<string, unknown> }
  return Object.keys(b).filter((k) => !['id', 'created_at'].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => ({ name: fields[k] ?? k.replaceAll('_', ' '), from: logValue(k, a[k]), to: logValue(k, b[k]) }))
}

export const logWho = (label: string) => (label === 'system' ? 'Automatic' : label === 'customer' ? 'A customer' : label)
