export type Unit = 'yard' | 'piece'

export interface ProductOption {
  name: string
  /** Swatch colour, e.g. "#c0182b" */
  hex?: string
  /** Photo to show when this option is picked */
  image?: string
}

export interface Product {
  id: string
  slug: string
  name: string
  category: string
  type: string
  description: string
  /** null means "ask for the price" */
  price: number | null
  /** Old price, shown crossed out when it is higher than the price */
  was_price?: number | null
  unit: Unit
  min_qty: number
  /** null means stock is not being counted */
  stock: number | null
  options: ProductOption[]
  images: string[]
  /** Picture of it on the hanger. Empty means use the first photo. */
  display: string
  /** True while the price or stock is only a placeholder the owner has not confirmed */
  sample: boolean
  featured: boolean
  published: boolean
  created_at: string
}

export interface Review { id: string; product_id: string; name: string; stars: number; comment: string; approved: boolean; created_at: string
  /** Set when the shop typed it in for a customer, e.g. "WhatsApp" */
  source?: string; user_id?: string | null }

export interface User {
  id: string; name: string; email: string
  /** How this person can sign in, e.g. ['email', 'google'] */
  providers?: string[]
}

export interface CartLine { productId: string; option: string | null; qty: number }

export interface OrderItem {
  product_id: string
  name: string
  option: string | null
  qty: number
  unit: Unit
  /** null means the price still has to be agreed with the customer */
  price: number | null
}

export type OrderStatus = 'new' | 'confirmed' | 'ready' | 'completed' | 'cancelled'
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed'

export interface Order {
  id: string
  ref: string
  customer_name: string
  phone: string
  fulfilment: 'delivery' | 'pickup'
  area: string
  address: string
  note: string
  items: OrderItem[]
  subtotal: number
  /** null means the fee still has to be agreed with the customer */
  delivery_fee: number | null
  total: number
  /** 'hubtel' only on old orders, from before Paystack */
  payment_method: 'paystack' | 'whatsapp' | 'hubtel'
  payment_status: PaymentStatus
  payment_note: string
  status: OrderStatus
  created_at: string
  user_id?: string | null
  /** Set when the owner must look at this order, e.g. "Paid, needs attention" */
  needs_attention?: string
  /** When a temporary stock hold ends */
  hold_until?: string | null
  /** When a hold ran out before payment or confirmation */
  hold_ended_at?: string | null
}

export type TeamRole = 'owner' | 'staff'
export interface TeamMember { user_id: string; email: string; role: TeamRole; added_at: string }
export interface LogEntry { id: number; at: string; actor_label: string; action: string; entity: string; entity_id: string | null; old_values: Record<string, unknown> | null; new_values: Record<string, unknown> | null }

export interface OrderInput {
  customer_name: string
  phone: string
  fulfilment: 'delivery' | 'pickup'
  area: string
  address: string
  note: string
  payment_method: 'paystack' | 'whatsapp'
  items: CartLine[]
  /** One random key per checkout attempt, kept across retries, so a double tap makes one order */
  orderKey?: string
  /** The total the customer saw. If the shop's prices changed, the server asks them to confirm first. */
  expectedTotal?: number | null
}

export interface Settings {
  phone: string
  whatsapp: string
  handle: string
  instagram: string
  tiktok: string
  facebook: string
  address: string
  map_url: string
  hours: string
  story: string
  /** 0 = Sunday … 6 = Saturday */
  delivery_days: number[]
  /** Dates with no delivery, YYYY-MM-DD */
  no_delivery_dates: string[]
  zones: { name: string; fee: number }[]
  pickup: boolean
  categories: string[]
  /** Which categories appear on the close-up pages */
  women_categories: string[]
  men_categories: string[]
}
