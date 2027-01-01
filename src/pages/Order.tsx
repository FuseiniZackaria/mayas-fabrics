import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { checkPayment, getOrder, payAgain } from '../lib/db'
import { useShop } from '../lib/shop'
import type { Order } from '../lib/types'
import { money, plural, useTitle, waLink } from '../lib/util'

export default function OrderPage() {
  const { ref = '' } = useParams()
  const { settings: s } = useShop()
  const [o, setO] = useState<Order | null | undefined>()
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useTitle(`Order ${ref}`)
  useEffect(() => {
    let timer = 0, tries = 0, gone = false
    const load = async () => {
      let r = await getOrder(ref).catch(() => null)
      // Coming back from Paystack proves nothing. Our server asks Paystack, often at first and then less often.
      if (!gone && r?.payment_method === 'paystack' && r.payment_status !== 'paid' && !r.needs_attention && [0, 1, 3, 7, 15].includes(tries)) {
        await checkPayment(ref)
        r = await getOrder(ref).catch(() => null) ?? r
      }
      if (gone) return
      setO(r)
      if (r?.payment_status === 'pending' && !r.hold_ended_at && tries++ < 20) timer = window.setTimeout(load, 4000)
    }
    void load()
    return () => { gone = true; clearTimeout(timer) }
  }, [ref])

  if (o === undefined) return <p className="wrap py-20">Finding your order…</p>
  if (!o) return (
    <div className="wrap py-20">
      <h1 className="text-4xl">We could not find that order</h1>
      <p className="mt-4 mb-8">Check that you are signed in with the account you ordered with. Your orders are listed on your account page.</p>
      <Link to="/account" className="btn-line mr-3 mb-3">Your account</Link>
      <a className="btn-main" href={waLink(s, `Hello Maya’s Fabrics, I am looking for my order ${ref}.`)}>Ask on WhatsApp</a>
    </div>
  )
  const unpriced = o.items.some((i) => i.price === null)
  const total = !unpriced ? money(o.total) : o.total ? `${money(o.total)} plus items on request` : 'To be confirmed'
  const text = [`Hello Maya’s Fabrics, this is my order ${o.ref}.`, '', ...o.items.map((i) => `• ${i.name}${i.option ? ` (${i.option})` : ''}, ${plural(i.qty, i.unit)}: ${i.price === null ? 'please confirm the price' : money(i.price * i.qty)}`), '', `Total: ${total}${o.delivery_fee === null ? ' plus delivery' : ''}`, o.fulfilment === 'pickup' ? 'I will pick up from the shop.' : `Deliver to: ${[o.area, o.address].filter(Boolean).join(', ')}`, `Name: ${o.customer_name}`, ...(o.note ? [`Note: ${o.note}`] : [])].join('\n')
  const online = o.payment_method !== 'whatsapp'
  const canPay = o.payment_method === 'paystack' && o.status === 'new' && o.payment_status !== 'paid' && !o.needs_attention && !o.hold_ended_at && !!o.hold_until && Date.parse(o.hold_until) > Date.now()
  const pay = async () => {
    setBusy(true); setError('')
    try { const url = await payAgain(ref); if (url) location.assign(url); else location.reload() } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const [head, body] =
    o.status === 'cancelled' ? ['This order was cancelled', 'Message us if that is a surprise and we will sort it out.']
    : o.payment_status === 'paid' && o.needs_attention ? ['We have your payment', 'We need to check one thing about your order and will contact you. You do not need to pay again.']
    : o.payment_status === 'paid' ? ['Paid. Thank you!', `We have your order and will call ${o.phone} if we need anything.`]
    : online && o.payment_status === 'pending' && o.needs_attention ? ['We are checking your payment', 'We will confirm it and contact you. You do not need to pay again.']
    : online && !canPay && o.payment_status !== 'failed' && (o.hold_ended_at || o.payment_method === 'paystack') ? ['The time to pay has ended', 'We kept your items for 30 minutes. If you paid, we will find it and contact you. Otherwise, you can order again or finish on WhatsApp.']
    : online && o.payment_status === 'pending' ? ['Waiting for your payment', 'If you have paid, or a prompt came to your phone, approve it and wait here. This page updates by itself when Paystack confirms the payment. If you have not paid yet, press the button.']
    : online ? ['The payment did not go through', canPay ? 'You were not charged. You can try again, or finish your order on WhatsApp.' : 'You were not charged for this order through our site. You can order again, or finish it on WhatsApp.']
    : o.status === 'new' ? ['One more step: send it to us', 'Your order is saved. Send it on WhatsApp so we can confirm it and agree payment.']
    : ['Your order is confirmed', 'We will be in touch about payment and delivery.']
  return (
    <div className="wrap max-w-3xl pt-12">
      <h1 className="text-4xl leading-tight sm:text-5xl" aria-live="polite">{head}</h1>
      <p className="mt-4 text-lg">{body}</p>
      {canPay && <button type="button" disabled={busy} onClick={() => void pay()} className="btn-sun mt-7 mr-3">{busy ? 'Opening Paystack…' : `Pay ${money(o.total)}`}</button>}
      {error && <p role="alert" className="mt-3 font-semibold text-[#b3261e]">{error}</p>}
      {o.payment_status !== 'paid' && o.status !== 'cancelled' && !(online && o.payment_status === 'pending') && <a className={`${canPay ? 'btn-line' : 'btn-sun'} mt-7`} href={waLink(s, text)}>Send order on WhatsApp</a>}
      <section className="mt-10 rounded-md bg-mist p-6" aria-label="Order details">
        <p>Order number <strong>{o.ref}</strong></p>
        <ul className="mt-3 divide-y divide-line">{o.items.map((i, n) => <li key={n} className="flex justify-between gap-4 py-3"><span>{i.name}{i.option && `, ${i.option}`}<span className="block text-soft">{plural(i.qty, i.unit)}</span></span><span>{i.price === null ? 'On request' : money(i.price * i.qty)}</span></li>)}</ul>
        <p className="flex justify-between border-t border-line pt-3"><span>{o.fulfilment === 'pickup' ? 'Pickup' : 'Delivery'}</span><span>{o.delivery_fee === null ? 'To be agreed' : o.delivery_fee ? money(o.delivery_fee) : 'Free'}</span></p>
        <p className="mt-2 flex justify-between text-xl font-bold text-navy"><span>Total</span><span>{total}</span></p>
      </section>
      <Link to="/shop" className="link mt-8 inline-block">Keep shopping</Link>
    </div>
  )
}
