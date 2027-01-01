import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { clearAttention, updateOrder } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Order, OrderItem, OrderStatus, PaymentStatus } from '../../lib/types'
import { money, plural } from '../../lib/util'
import { useRole } from './Admin'
import { CountCard, Icon, icons, Pager, periodStart, Progress, TitleBar, usePages } from './board'

export const statusNames: Record<OrderStatus, string> = { new: 'New', confirmed: 'Confirmed', ready: 'Ready to go', completed: 'Completed', cancelled: 'Cancelled' }
const pays: Record<PaymentStatus, string> = { unpaid: 'Not paid', pending: 'Waiting for payment', paid: 'Paid', failed: 'Payment failed' }
const looks: Record<OrderStatus, { icon: string; colour: string }> = {
  new: { icon: icons.orders, colour: 'bg-orange text-navy' },
  confirmed: { icon: icons.tick, colour: 'bg-[#2558b8] text-white' },
  ready: { icon: icons.box, colour: 'bg-gold text-navy' },
  completed: { icon: icons.security, colour: 'bg-leaf text-white' },
  cancelled: { icon: icons.stop, colour: 'bg-[#b3261e] text-white' },
}
const statuses = Object.keys(statusNames) as OrderStatus[]
const isOpen = (o: Order) => o.status !== 'completed' && o.status !== 'cancelled'
const when = (d: string) => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export default function Orders({ orders, error, reload, updated }: { orders: Order[]; error: string; reload: () => Promise<void>; updated: Date | null }) {
  const shop = useShop()
  const owner = useRole() === 'owner'
  // Staff move deliveries on. Only the owner cancels, moves an order back to new, or marks a WhatsApp order paid.
  const choices = (o: Order) => statuses.filter((v) => v === o.status || owner || ['confirmed', 'ready', 'completed'].includes(v))
  // Which orders to show is in the address, so the dashboard can link straight to them. Empty means open orders.
  const [q, setQ] = useSearchParams(), show = q.get('show') ?? ''
  const setShow = (v: string) => setQ(v ? { show: v } : {}, { replace: true })
  const [find, setFind] = useState(''), [period, setPeriod] = useState(''), [sort, setSort] = useState('new')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)

  const start = periodStart(period), text = find.trim().toLowerCase()
  const base = orders.filter((o) => Date.parse(o.created_at) >= start &&
    (!text || [o.customer_name, o.ref, o.phone, o.area, ...o.items.map((i) => i.name)].join(' ').toLowerCase().includes(text)))
  const list = base.filter((o) => (show === '' ? isOpen(o) : show === 'all' ? true : show === 'attention' ? !!o.needs_attention : o.status === show))
    .sort((a, b) => (sort === 'value' ? Number(b.total) - Number(a.total) : (sort === 'old' ? 1 : -1) * a.created_at.localeCompare(b.created_at)))
  const attention = orders.filter((o) => o.needs_attention).length
  const kept = base.filter((o) => o.status !== 'cancelled')
  const p = usePages(list, 10, [show, find, period, sort].join('|'))

  const change = async (o: Order, patch: Partial<Pick<Order, 'status' | 'payment_status'>>) => {
    if (patch.status === 'cancelled' && !confirm(`Cancel order ${o.ref} for ${o.customer_name}? A cancelled order cannot be opened again.`)) return
    try { await updateOrder(o.id, patch); await Promise.all([reload(), shop.reload()]); setErr('') } catch (e) { setErr((e as Error).message) }
  }
  const checked = async (o: Order) => {
    if (!confirm(`Remove the warning from order ${o.ref}? Do this only after you have dealt with it.`)) return
    try { await clearAttention(o.id); await reload(); setErr('') } catch (e) { setErr((e as Error).message) }
  }
  const wa = (o: Order) => `https://wa.me/${o.phone.replace(/^\+/, '').replace(/^0/, '233')}?text=${encodeURIComponent(`Hello ${o.customer_name}, this is Maya’s Fabrics about your order ${o.ref}.`)}`
  const photo = (i: OrderItem) => {
    const x = shop.products.find((y) => y.id === i.product_id)
    return x && (x.options.find((y) => y.name === i.option)?.image || x.display || x.images[0])
  }
  const cols = 'xl:grid-cols-[8rem_1fr_1.500fr_8.500rem_10rem]'
  return (
    <>
      <TitleBar title="Orders">
        <p className="flex items-center gap-3 text-soft">
          {updated && <span>Updated {updated.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); await reload(); setBusy(false) }} className="flex min-h-11 items-center gap-2 rounded-md bg-mist px-4 font-semibold text-navy hover:bg-line"><Icon d={icons.refresh} />{busy ? 'Refreshing…' : 'Refresh'}</button>
        </p>
      </TitleBar>

      {attention > 0 && show !== 'attention' && <p className="mt-3 rounded-md bg-[#fdecea] px-4 py-3 font-semibold text-[#8c1d18]">{attention === 1 ? '1 order needs' : `${attention} orders need`} your attention. <button className="underline underline-offset-4" onClick={() => setShow('attention')}>Show {attention === 1 ? 'it' : 'them'}</button></p>}
      {(error || err) && <p role="alert" className="mt-3 rounded-md bg-white px-4 py-3 font-semibold text-[#b3261e]">{error || err}</p>}

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-[2fr_1fr_1fr_1fr]">
        <input type="search" aria-label="Search orders" placeholder="Search name, order number, phone or product" value={find} onChange={(e) => setFind(e.target.value)} className="field max-sm:col-span-2" />
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)} className="field max-sm:col-span-2"><option value="">Any date</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="month">This month</option></select>
        <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)} className="field"><option value="">Open orders</option><option value="all">All orders</option><option value="attention">Needs attention</option>{statuses.map((s) => <option key={s} value={s}>{statusNames[s]}</option>)}</select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} className="field"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="value">Highest value first</option></select>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <Progress title="Progress" rows={[{ name: 'Orders paid', done: kept.filter((o) => o.payment_status === 'paid').length, of: kept.length }, { name: 'Orders completed', done: kept.filter((o) => o.status === 'completed').length, of: kept.length }]} />
        {statuses.map((s) => <CountCard key={s} name={statusNames[s]} n={base.filter((o) => o.status === s).length} {...looks[s]} on={show === s} press={() => setShow(show === s ? '' : s)} />)}
      </div>

      <section aria-label="Order list" className="mt-3 rounded-md bg-white px-4 sm:px-5">
        <p role="status" className="pt-4 text-sm text-soft">{list.length ? `Showing ${p.from} to ${p.to} of ${plural(list.length, 'order')}` : ''}</p>
        <div aria-hidden className={`hidden gap-4 border-b border-line py-3 text-sm font-bold text-[#2558b8] xl:grid ${cols}`}><span>Order</span><span>Customer</span><span>Products</span><span>Payment</span><span>Status</span></div>
        {!list.length && !error && <p className="py-10 text-center">{text || period ? 'No orders match. Clear the search or pick another date.' : show === '' ? 'No open orders. New ones will show here.' : 'Nothing here yet.'}</p>}
        <ul className="divide-y divide-line">
          {p.rows.map((o) => (
            <li key={o.id} className="py-5">
              <div className={`grid gap-4 sm:grid-cols-2 xl:items-start ${cols}`}>
                <div><h2 className="font-sans font-bold break-words text-[#2558b8]">{o.ref}</h2><p className="text-sm text-soft">{when(o.created_at)}</p></div>
                <div className="min-w-0">
                  <p className="font-bold text-navy">{o.customer_name}</p>
                  <p className="text-sm text-soft">{o.fulfilment === 'pickup' ? 'Picking up from the shop' : `Deliver to ${[o.area, o.address].filter(Boolean).join(', ')}`}</p>
                  <p className="flex flex-wrap gap-x-4 text-sm"><a className="link py-1" href={wa(o)} target="_blank" rel="noreferrer">WhatsApp</a><a className="link py-1" href={`tel:${o.phone}`}>Call {o.phone}</a></p>
                </div>
                <div className="min-w-0 sm:col-span-2 xl:col-span-1">
                  <ul className="space-y-2">
                    {o.items.map((i, n) => {
                      const src = photo(i)
                      return (
                        <li key={n} className="flex items-center gap-3">
                          {src ? <img src={src} alt="" loading="lazy" className="h-14 w-12 shrink-0 rounded-md border border-line object-cover" /> : <span className="h-14 w-12 shrink-0 rounded-md bg-mist" />}
                          <p className="min-w-0"><span className="font-semibold text-navy">{i.name}</span>{i.option && `, ${i.option}`}<span className="block text-sm text-soft"><strong className="text-ink">{plural(i.qty, i.unit)}</strong>{i.price === null ? <span className="text-lace">, agree the price</span> : ` at ${money(i.price)} each`}</span></p>
                        </li>
                      )
                    })}
                  </ul>
                  {o.note && <p className="mt-2 rounded-md bg-mist px-3 py-2 text-sm">Note: {o.note}</p>}
                </div>
                <div>
                  <p className="text-lg font-bold text-navy">{money(Number(o.total))}</p>
                  {o.delivery_fee === null && <p className="text-sm text-soft">plus delivery</p>}
                  {o.items.some((i) => i.price === null) && <p className="text-sm text-lace">some items need a price</p>}
                  <p className={`text-sm ${o.payment_status === 'paid' ? 'font-semibold text-leaf' : o.payment_status === 'failed' ? 'font-semibold text-[#b3261e]' : ''}`}>{pays[o.payment_status]}</p>
                  <p className="text-sm text-soft">{o.payment_method === 'whatsapp' ? 'WhatsApp order' : o.payment_method === 'paystack' ? 'Paystack' : 'Online payment (old)'}</p>
                  {o.payment_note && <p className="text-sm text-soft">{o.payment_note}</p>}
                </div>
                <div className="space-y-2">
                  <select aria-label={`Status of order ${o.ref}`} value={o.status} disabled={o.status === 'cancelled'} onChange={(e) => change(o, { status: e.target.value as OrderStatus })} className={`min-h-11 w-full max-w-52 rounded-full px-4 font-semibold ${looks[o.status].colour}`}>
                    {choices(o).map((v) => <option key={v} value={v} className="bg-white text-ink">{statusNames[v]}</option>)}
                  </select>
                  {owner && o.payment_method === 'whatsapp' && o.payment_status !== 'paid' && o.status !== 'cancelled' && <button onClick={() => change(o, { payment_status: 'paid' })} className="min-h-11 w-full max-w-52 rounded-full border-2 border-navy px-4 font-semibold text-navy hover:bg-navy hover:text-white">Mark as paid</button>}
                </div>
              </div>
              {o.needs_attention && (
                <div role="note" className="mt-3 rounded-md bg-[#fdecea] px-3 py-2 font-semibold text-[#8c1d18]">
                  {o.needs_attention.split(' | ').map((t) => <p key={t}>{t}</p>)}
                  {owner && <button type="button" onClick={() => void checked(o)} className="min-h-11 underline underline-offset-4">I have checked this</button>}
                </div>
              )}
              {o.hold_ended_at && o.status === 'new' && <p className="mt-3 text-sm text-lace">The stock hold ended {when(o.hold_ended_at)}. Confirming takes the stock again if it is still there.</p>}
            </li>
          ))}
        </ul>
      </section>
      <Pager {...p} />
      <p className="mt-4 text-sm text-white/80">New orders appear by themselves every 30 seconds. Stock is held as soon as an order is placed: 30 minutes for online payment, 24 hours for WhatsApp orders. Confirming an order keeps the stock for good.{orders.length >= 300 && ' This page holds the latest 300 orders. The dashboard counts them all.'}</p>
    </>
  )
}
