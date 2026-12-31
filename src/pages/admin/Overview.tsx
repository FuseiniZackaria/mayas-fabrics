import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Bars, Columns, DUE, Legend, PAID, QUIET } from '../../components/Charts'
import { getSales } from '../../lib/db'
import { costOn, figures, monthName, monthOf, monthStart, shiftMonth, type Sale, type Stage } from '../../lib/figures'
import { useShop } from '../../lib/shop'
import type { Order } from '../../lib/types'
import { money, plural } from '../../lib/util'
import { today, useCosts } from './costs'
import { statusNames } from './Orders'

/** A number on white under a dark heading strip */
function Tile({ name, colour = 'text-navy', big, className = '', children }: { name: string; colour?: string; big?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col overflow-hidden rounded-md bg-board ${className}`}>
      <h2 className="bg-board px-3 py-2.5 text-center font-sans text-sm font-semibold text-white">{name}</h2>
      <p className={`grid flex-1 place-items-center bg-white px-2 py-5 text-center font-bold break-words ${big ? 'text-4xl sm:text-5xl' : 'text-2xl'} ${colour}`}>{children}</p>
    </div>
  )
}

function Panel({ name, note, className = '', children }: { name: string; note?: string; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-md bg-board p-4 text-white sm:p-5 ${className}`}>
      <h2 className="font-sans text-lg font-semibold text-white">{name}</h2>
      {note && <p className="text-sm text-white/70">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="grid h-48 place-items-center px-4 text-center text-white/70">{children}</p>
const stageNames: Record<Stage, string> = { ...statusNames, ready: 'Ready', lapsed: 'Lapsed' }
const cedis = (n: number) => money(Math.round(n * 100) / 100)

/** Owner only: how the shop is doing, one month at a time, and what needs doing now. */
export default function Overview({ orders, ordersError }: { orders: Order[]; ordersError: string }) {
  const { products } = useShop()
  const { costs, error: costError } = useCosts()
  const now = monthOf(new Date())
  const [month, setMonth] = useState(now)
  const [sales, setSales] = useState<{ month: string; list: Sale[] } | null>(null), [error, setError] = useState('')
  // The order list refreshes every 30 seconds. Add up again only when something in it changed.
  const mark = orders.map((o) => `${o.id}${o.status}${o.payment_status}${o.total}${o.hold_ended_at ?? ''}`).join()
  useEffect(() => {
    let live = true
    getSales(monthStart(shiftMonth(month, -5)), monthStart(shiftMonth(month, 1)))
      .then((list) => { if (live) { setSales({ month, list }); setError('') } }, () => { if (live) setError('The figures could not load. Check your connection, then open this page again.') })
    return () => { live = false }
  }, [month, mark])

  const f = sales && figures(sales.list, products, sales.month, costs ?? [])
  const waiting = !error && sales?.month !== month
  const shown = sales?.month ?? month
  const todo = [
    { n: orders.filter((o) => o.needs_attention).length, one: 'order needs your attention', many: 'orders need your attention', to: '/admin/orders?show=attention' },
    { n: orders.filter((o) => o.status === 'new' && o.payment_status !== 'failed').length, one: 'new order to confirm', many: 'new orders to confirm', to: '/admin/orders?show=new' },
    { n: products.filter((p) => p.price === null).length, one: 'product has no price', many: 'products have no price', to: '/admin/products?show=price' },
    { n: costs ? products.filter((p) => costOn(costs.filter((c) => c.product_id === p.id), today()) === null).length : 0, one: 'product has no cost, so its profit is not counted', many: 'products have no cost, so their profit is not counted', to: '/admin/products?show=cost' },
    { n: products.filter((p) => p.sample).length, one: 'product needs checking', many: 'products need checking', to: '/admin/products?show=check' },
    { n: products.filter((p) => p.stock !== null && p.stock <= 5).length, one: 'product is low or sold out', many: 'products are low or sold out', to: '/admin/products?show=low' },
  ].filter((t) => t.n)

  return (
    <>
      <header className="rounded-md bg-board px-5 py-5 text-center"><h1 className="text-3xl text-white">Shop dashboard</h1></header>
      {(error || ordersError || costError) && <p role="alert" className="mt-3 rounded-md bg-white px-4 py-3 font-semibold text-[#b3261e]">{error || ordersError || costError}</p>}
      {waiting && <p role="status" className={sales ? 'sr-only' : 'mt-3 text-white'}>Adding up {monthName(month)}…</p>}

      <div aria-busy={waiting} className={`mt-3 grid grid-cols-2 gap-3 transition-opacity md:grid-cols-6 ${waiting && sales ? 'opacity-60' : ''}`}>
        <label className="col-span-2 flex flex-col overflow-hidden rounded-md bg-board text-white md:col-span-3 xl:col-span-1">
          <span className="border-b border-white/15 px-3 py-2.5 text-center text-sm font-semibold">Month</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="min-h-14 w-full flex-1 bg-board px-3 text-center text-lg font-bold text-white">
            {Array.from({ length: 12 }, (_, i) => shiftMonth(now, -i)).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </label>
        {f && (
          <>
            <Tile name="Order value" className="col-span-2 md:col-span-3 xl:col-span-1">{cedis(f.value)}</Tile>
            <Tile name="Cost" colour="text-[#b3261e]" className="md:col-span-3 xl:col-span-1">{f.cost === null ? '–' : cedis(f.cost)}</Tile>
            <Tile name="Profit" colour={(f.profit ?? 0) < 0 ? 'text-[#b3261e]' : 'text-leaf'} className="md:col-span-3 xl:col-span-1">{f.profit === null ? '–' : cedis(f.profit)}</Tile>
            <Tile name="Profit margin" colour={(f.profit ?? 0) < 0 ? 'text-[#b3261e]' : 'text-leaf'} className="md:col-span-3 xl:col-span-1">{f.margin === null ? '–' : `${Math.round(f.margin * 100)}%`}</Tile>
            <Tile name="Average order" className="md:col-span-3 xl:col-span-1">{f.average === null ? '–' : cedis(f.average)}</Tile>

            <div className="col-span-2 grid grid-cols-2 gap-3 md:grid-cols-1 xl:col-span-1">
              <Tile name="Share paid" big colour="text-lace" className="col-span-2 md:col-span-1">{f.paidShare === null ? '–' : `${Math.round(f.paidShare * 100)}%`}</Tile>
              <Tile name="Paid" colour="text-lace">{cedis(f.paid)}</Tile>
              <Tile name="Still to collect" colour="text-[#2558b8]">{cedis(f.due)}</Tile>
            </div>
            <Panel name="Sales by category" note="Items only, without delivery" className="col-span-2 md:col-span-4 xl:col-span-2">
              {f.categories.length ? <Bars rows={f.categories} format={cedis} /> : <Empty>No priced items sold in {monthName(shown)}.</Empty>}
            </Panel>
            <Panel name="Last six months" note="Order value in GH₵" className="col-span-2 md:col-span-4 xl:col-span-2">
              {f.months.some((m) => m.value)
                ? <><Columns tall label="Order value by month" format={cedis} cols={f.months.map((m) => ({ label: monthName(m.month, 'short', false), title: monthName(m.month), show: true, parts: [{ name: 'Paid', value: m.paid, colour: PAID }, { name: 'Still to collect', value: m.due, colour: DUE }] }))} />
                  <div className="mt-3"><Legend items={[{ name: 'Paid', colour: PAID }, { name: 'Still to collect', colour: DUE }]} /></div></>
                : <Empty>No sales in these six months.</Empty>}
            </Panel>
            <div className="col-span-2 grid grid-cols-3 gap-3 md:grid-cols-1 xl:col-span-1">
              <Tile name="Orders">{f.orders}</Tile>
              <Tile name="Yards sold">{f.yards}</Tile>
              <Tile name="Pieces sold" colour="text-lace">{f.pieces}</Tile>
            </div>

            <Panel name="Where orders stand" note="Every order placed in the month" className="col-span-2 md:col-span-3 xl:col-span-2">
              {Object.values(f.stages).some(Boolean)
                ? <Bars format={(n) => String(n)} rows={(Object.keys(f.stages) as Stage[]).map((s) => ({ name: stageNames[s], value: f.stages[s], zero: '0', colour: s === 'cancelled' || s === 'lapsed' ? QUIET : PAID }))} />
                : <Empty>No orders in {monthName(shown)}.</Empty>}
            </Panel>
            <Panel name="Day by day" note={`Order value in GH₵, ${monthName(shown)}`} className="col-span-2 md:col-span-3 xl:col-span-2">
              {f.value ? <Columns thin label="Order value by day" format={cedis} cols={f.days.map((d, i) => ({ label: i % 7 === 0 ? String(i + 1) : '', title: new Date(d.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }), parts: [{ name: `from ${plural(d.orders, 'order')}`, value: d.value, colour: PAID }] }))} />
                : <Empty>No sales in {monthName(shown)}.</Empty>}
            </Panel>
            <Panel name="Best sellers" note="By value" className="col-span-2 md:col-span-6 xl:col-span-2">
              {f.best.length ? <Bars rows={f.best.map((b) => ({ ...b, note: plural(b.qty, b.unit) }))} format={cedis} /> : <Empty>Nothing sold in {monthName(shown)}.</Empty>}
            </Panel>
          </>
        )}
      </div>
      {f && costs === null && <p className="mt-3 rounded-md bg-gold px-4 py-3 text-navy">Cost and profit are not switched on yet. Run <strong>supabase/migrations/0007_product_costs.sql</strong> in the Supabase SQL Editor, then open this page again.</p>}
      {f && costs && <p className="mt-3 text-white">Cost and profit cover what you paid for the goods, not rent, wages or delivery.{f.uncosted > 0 && <> {f.uncosted === 1 ? '1 item sold has' : `${f.uncosted} items sold have`} no cost, so {f.uncosted === 1 ? 'it is' : 'they are'} left out of both. <Link to="/admin/products?show=cost" className="font-semibold underline decoration-orange decoration-2 underline-offset-4">Add costs</Link></>}</p>}
      {f && <p className="mt-3 text-sm text-white/80">Cancelled and lapsed orders are not counted as sales. Lapsed means the payment failed, or the stock hold ended before anyone paid or confirmed.{f.unpriced > 0 && ` ${plural(f.unpriced, 'order')} still ${f.unpriced === 1 ? 'has' : 'have'} an item without a price, so the real value is higher.`}</p>}

      <div className="mt-6 grid gap-3 xl:grid-cols-3">
        <section className="overflow-hidden rounded-md border-t border-board bg-white">
          <h2 className="bg-board px-5 py-3 font-sans text-lg font-semibold text-white">To do now</h2>
          {todo.length ? <ul className="divide-y divide-line px-5">{todo.map((t) => <li key={t.many}><Link to={t.to} className="flex min-h-14 items-center gap-3 py-2 hover:underline"><strong className="min-w-9 text-2xl text-lace">{t.n}</strong><span>{t.n === 1 ? t.one : t.many}</span></Link></li>)}</ul>
            : <p className="p-5">Nothing is waiting for you.</p>}
        </section>
        <section className="overflow-hidden rounded-md border-t border-board bg-white xl:col-span-2">
          <h2 className="bg-board px-5 py-3 font-sans text-lg font-semibold text-white">Latest orders</h2>
          {orders.length ? (
            <ul className="divide-y divide-line px-5">
              {orders.slice(0, 5).map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 py-3">
                  <p className="min-w-0"><strong className="text-navy">{o.customer_name}</strong><span className="block text-sm text-soft">{o.ref}, {new Date(o.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
                  <p className="text-right"><strong>{money(Number(o.total))}</strong><span className="block text-sm text-soft">{statusNames[o.status]}, {o.payment_status === 'paid' ? 'paid' : 'not paid'}</span></p>
                </li>
              ))}
            </ul>
          ) : <p className="p-5">No orders yet. New ones will show here.</p>}
          <p className="px-5 pt-1 pb-5"><Link to="/admin/orders?show=all" className="link">See all orders</Link></p>
        </section>
      </div>
    </>
  )
}
