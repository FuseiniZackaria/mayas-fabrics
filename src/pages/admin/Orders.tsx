import { useState } from 'react'
import { updateOrder } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Order, OrderStatus, PaymentStatus } from '../../lib/types'
import { money, plural } from '../../lib/util'
import { useRole } from './Admin'

export const statusNames: Record<OrderStatus, string> = { new: 'New', confirmed: 'Confirmed', ready: 'Ready to go', completed: 'Completed', cancelled: 'Cancelled' }
const pays: Record<PaymentStatus, string> = { unpaid: 'Not paid', pending: 'Waiting for payment', paid: 'Paid', failed: 'Payment failed' }

export default function Orders({ orders, error, reload }: { orders: Order[]; error: string; reload: () => Promise<void> }) {
  const shop = useShop()
  const owner = useRole() === 'owner'
  // Staff move deliveries on. Only the owner cancels, moves an order back to new, or marks a WhatsApp order paid.
  const choices = (o: Order) => (Object.keys(statusNames) as OrderStatus[]).filter((v) => v === o.status || owner || ['confirmed', 'ready', 'completed'].includes(v))
  const [show, setShow] = useState<'open' | 'done'>('open')
  const [err, setErr] = useState('')
  const open = (o: Order) => o.status !== 'completed' && o.status !== 'cancelled'
  const list = orders.filter((o) => open(o) === (show === 'open'))
  const change = async (o: Order, patch: Partial<Pick<Order, 'status' | 'payment_status'>>) => {
    try { await updateOrder(o.id, patch); await Promise.all([reload(), shop.reload()]); setErr('') } catch (e) { setErr((e as Error).message) }
  }
  const wa = (o: Order) => `https://wa.me/${o.phone.replace(/^\+/, '').replace(/^0/, '233')}?text=${encodeURIComponent(`Hello ${o.customer_name}, this is Maya’s Fabrics about your order ${o.ref}.`)}`
  return (
    <>
      <h1 className="text-4xl">Orders</h1>
      <p className="mt-2 text-soft">New orders appear by themselves every 30 seconds. Stock is held as soon as an order is placed: 30 minutes for online payment, 24 hours for WhatsApp orders. Confirming an order keeps the stock for good.</p>
      <div role="group" aria-label="Show" className="mt-6 inline-flex overflow-hidden rounded-md border-2 border-navy">
        {(['open', 'done'] as const).map((v) => <button key={v} aria-pressed={show === v} onClick={() => setShow(v)} className={`min-h-11 px-5 font-semibold ${show === v ? 'bg-navy text-white' : 'text-navy'}`}>{v === 'open' ? 'Open' : 'Completed and cancelled'}</button>)}
      </div>
      {(error || err) && <p role="alert" className="mt-4 font-semibold text-[#b3261e]">{error || err}</p>}
      {!list.length && !error && <p className="py-10">{show === 'open' ? 'No open orders. New ones will show here.' : 'Nothing here yet.'}</p>}
      <ul className="mt-6 space-y-5">
        {list.map((o) => (
          <li key={o.id} className={`rounded-md border-l-6 bg-mist p-5 ${o.status === 'new' ? 'border-orange' : 'border-navy'}`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><h2 className="font-sans text-lg font-bold">{o.customer_name}</h2><p className="text-soft">{o.ref}, {new Date(o.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
              <p className="text-xl font-bold text-navy">{money(Number(o.total))}{o.delivery_fee === null && <span className="block text-right text-sm font-normal text-soft">plus delivery</span>}{o.items.some((i) => i.price === null) && <span className="block text-right text-sm font-normal text-lace">some items need a price</span>}</p>
            </div>
            <div className="mt-4 grid gap-5 md:grid-cols-2">
              <ul className="space-y-1">{o.items.map((i, n) => <li key={n}><strong>{plural(i.qty, i.unit)}</strong> {i.name}{i.option && `, ${i.option}`}{i.price === null && <span className="text-lace">, agree the price</span>}</li>)}{o.note && <li className="pt-2">Note: {o.note}</li>}</ul>
              <div className="space-y-1">
                <p>{o.fulfilment === 'pickup' ? 'Picking up from the shop' : `Deliver to ${[o.area, o.address].filter(Boolean).join(', ')}`}</p>
                <p className={o.payment_status === 'paid' ? 'font-semibold text-leaf' : ''}>{pays[o.payment_status]}, {o.payment_method === 'hubtel' ? 'Hubtel' : 'WhatsApp order'}</p>
                {o.payment_note && <p className="text-sm text-soft">{o.payment_note}</p>}
                {o.needs_attention && <p role="note" className="rounded-md bg-[#fdecea] px-3 py-2 font-semibold text-[#8c1d18]">{o.needs_attention}</p>}
                {o.hold_ended_at && o.status === 'new' && <p className="text-sm text-lace">The stock hold ended {new Date(o.hold_ended_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Confirming takes the stock again if it is still there.</p>}
                <p className="flex gap-5 pt-1"><a className="link" href={wa(o)} target="_blank" rel="noreferrer">WhatsApp</a><a className="link" href={`tel:${o.phone}`}>Call {o.phone}</a></p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-end gap-3">
              <label><span className="label text-sm">Order status</span><select value={o.status} disabled={o.status === 'cancelled'} onChange={(e) => change(o, { status: e.target.value as OrderStatus })} className="field py-2">{choices(o).map((v) => <option key={v} value={v}>{statusNames[v]}</option>)}</select></label>
              {owner && o.payment_method === 'whatsapp' && o.payment_status !== 'paid' && o.status !== 'cancelled' && <button onClick={() => change(o, { payment_status: 'paid' })} className="btn-line min-h-11 py-2">Mark as paid</button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
