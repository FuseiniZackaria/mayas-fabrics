import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isDemo, onlinePaymentReady, OrderClosed, placeOrder, PriceChanged } from '../lib/db'
import type { CartLine } from '../lib/types'
import { useShop } from '../lib/shop'
import { money, nextDelivery, plural, useTitle, waLink } from '../lib/util'

const paths = {
  person: 'M12 12a4.200 4.200 0 1 0 0-8.400 4.200 4.200 0 0 0 0 8.400zM4 20.500c.7-4 3.900-6 8-6s7.300 2 8 6',
  truck: 'M2.500 6h11v10.500h-11zM13.500 9.500h4l3.500 3.500v3.500h-7.500M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  home: 'M3.500 11 12 4l8.500 7M6 9.500V20h12V9.500M10 20v-6h4v6',
  shop: 'M4 10v10h16V10M3 9.500 5 4h14l2 5.500a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM9.500 20v-5.500h5V20',
  pin: 'M12 21.500c4.500-5 7-8.500 7-11.500a7 7 0 1 0-14 0c0 3 2.500 6.500 7 11.500zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  note: 'M5 3.500h14v13l-4 4H5zM8.500 8.500h7M8.500 12.500h5',
  wallet: 'M3 6.500h16.500v13H3zM3 6.500 16 3.500v3M15 11.500h6v3.500h-6a1.750 1.750 0 0 1 0-3.500z',
  phone: 'M7.500 2.500h9v19h-9zM10.500 18.500h3',
  chat: 'M4 20.500l1.300-4A8.500 8.500 0 1 1 8.500 19zM8.500 10.500h7M8.500 13.500h4.500',
  bag: 'M5 8h14l1 12.500H4zM8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500',
  lock: 'M5.500 10.500h13v10h-13zM8.500 10.500V7.500a3.500 3.500 0 0 1 7 0v3',
  tick: 'M5.500 12.500l4 4 9-9.500',
}
const Icon = ({ name, className = 'h-6 w-6' }: { name: keyof typeof paths; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
)
const Title = ({ icon, children, help }: { icon: keyof typeof paths; children: ReactNode; help?: string }) => (
  <span className="flex items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-orange/15 text-lace"><Icon name={icon} /></span><span><span className="block font-display text-2xl leading-tight text-navy">{children}</span>{help && <span className="block text-[.95rem] text-soft">{help}</span>}</span></span>
)
/** One big card to tap. The real radio button stays inside it for keyboards and screen readers. */
function Choice({ name, icon, title, children, on, pick, disabled }: { name: string; icon: keyof typeof paths; title: string; children: ReactNode; on: boolean; pick: () => void; disabled?: boolean }) {
  return (
    <label className={`relative flex flex-col items-center rounded-2xl border-2 px-3 pt-5 pb-4 text-center transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-orange sm:px-5 ${disabled ? 'cursor-not-allowed border-line opacity-60' : `cursor-pointer ${on ? 'border-orange bg-orange/8' : 'border-line hover:border-navy'}`}`}>
      <input type="radio" name={name} checked={on} disabled={disabled} onChange={pick} className="sr-only" />
      {on && <span className="absolute top-2.5 right-2.5 grid h-6 w-6 place-items-center rounded-full bg-orange text-navy"><Icon name="tick" className="h-4 w-4 stroke-[2.6]" /></span>}
      <Icon name={icon} className="h-9 w-9 text-navy" />
      <strong className="mt-2 leading-tight text-navy">{title}</strong>
      <span className="mt-1 text-[.92rem] leading-snug text-soft">{children}</span>
    </label>
  )
}

/**
 * One random key for each checkout attempt. It stays the same across retries and double taps, so the server
 * makes one order. A different cart or payment choice gets a new key.
 */
const KEY = 'mf.orderKey'
function orderKeyFor(lines: CartLine[], pay: string): string {
  const sig = JSON.stringify([pay, [...lines].map((l) => [l.productId, l.option ?? '', l.qty]).sort()])
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { key: string; sig: string } | null
    if (saved?.sig === sig) return saved.key
    const key = crypto.randomUUID()
    sessionStorage.setItem(KEY, JSON.stringify({ key, sig }))
    return key
  } catch { return crypto.randomUUID() }
}
const forgetOrderKey = () => { try { sessionStorage.removeItem(KEY) } catch { /* private window */ } }

export default function Checkout() {
  useTitle('Check out')
  const { lines, products, settings: s, subtotal, unpriced, unconfirmed, clear, loading, reload, user } = useShop()
  const go = useNavigate()
  const [how, setHow] = useState<'delivery' | 'pickup'>('delivery')
  const [area, setAreaNow] = useState('')
  // A new delivery choice changes the total, so any earlier "prices changed" total no longer applies.
  const setArea = (a: string) => { setAreaNow(a); setChanged(null) }
  const [want, setPay] = useState<'paystack' | 'whatsapp'>('paystack')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // When the shop's prices changed, the new total the customer must agree to before ordering.
  const [changed, setChanged] = useState<number | null>(null)
  const form = useRef<HTMLFormElement>(null)
  // How far down the page the shopper has filled in: 1 information, 2 delivery, 3 payment
  const [step, setStep] = useState(1)
  // Online payment needs the server to be ready, and every price to be known.
  const [ready, setReady] = useState(false)
  useEffect(() => { void onlinePaymentReady().then(setReady) }, [])
  const canPay = ready && !unpriced && !unconfirmed
  const pay = canPay ? want : 'whatsapp'
  const fee = how === 'pickup' ? 0 : s.zones.find((z) => z.name === area)?.fee ?? null
  const total = subtotal + (fee ?? 0)
  const next = nextDelivery(s)

  if (!loading && !lines.length && !busy) return (
    <div className="wrap py-20">
      <h1 className="text-4xl">Your cart is empty</h1>
      <Link to="/shop" className="btn-main mt-8">Choose something</Link>
    </div>
  )

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? '').trim()
    setBusy(true); setError('')
    // The total the customer has seen and agreed to. Items without a price count as 0 here, as on the server.
    const seen = changed ?? Math.round(total * 100) / 100
    try {
      const order = await placeOrder({
        customer_name: v('name'), phone: v('phone').replace(/\s/g, ''), fulfilment: how, area: how === 'delivery' ? area : '',
        address: how === 'delivery' ? v('address') : '', note: v('note'), payment_method: pay, items: lines,
        orderKey: orderKeyFor(lines, pay), expectedTotal: seen,
      })
      forgetOrderKey()
      if (order.checkoutUrl) { clear(); return void location.assign(order.checkoutUrl) }
      go(`/order/${order.ref}`)
      clear()
    } catch (err) {
      if (err instanceof PriceChanged) {
        setChanged(err.total)
        setError(`Prices changed since you filled your cart. The new total is ${money(err.total)}. Check it, then press the button again to agree.`)
        void reload()
      } else {
        // That order is closed, so the next press must make a new one.
        if (err instanceof OrderClosed) forgetOrderKey()
        setError((err as Error).message)
      }
      setBusy(false)
    }
  }
  /** Moves the progress line on as each part is filled in. */
  const check = (nextHow = how) => {
    const f = form.current!, ok = (n: string) => { const el = f.elements.namedItem(n) as HTMLInputElement | null; return !el || el.validity.valid }
    setStep(!ok('name') || !ok('phone') ? 1 : nextHow === 'delivery' && !(ok('area') && ok('address')) ? 2 : 3)
  }
  const steps = ['Information', 'Delivery', 'Payment'], parts = ['who', 'how', 'pay']
  const shown = changed ?? total
  const totalText = unpriced && !shown ? 'To be confirmed' : money(shown)
  const press = busy ? 'Sending…' : changed !== null ? `Agree to ${money(changed)} and ${pay === 'paystack' ? 'pay' : 'order'}` : pay === 'paystack' ? `Pay ${money(total)}` : 'Place order'
  const part = 'scroll-mt-28 rounded-3xl border border-line bg-white p-5 sm:p-7'
  return (
    <form ref={form} onSubmit={submit} onInput={() => check()} className="bg-mist pt-8 lg:pb-16">
      <div className="wrap">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div><h1 className="text-4xl sm:text-5xl">Checkout</h1><p className="mt-2 text-lg text-soft">Tell us where it is going and how you want to pay.</p></div>
          <ol aria-label="Checkout steps" className="flex w-full max-w-md">
            {steps.map((name, i) => {
              const n = i + 1, done = n < step
              return (
                <li key={name} aria-current={n === step ? 'step' : undefined} className="relative flex-1 text-center">
                  {i > 0 && <span aria-hidden="true" className={`absolute top-[21px] right-[calc(50%+26px)] left-[calc(-50%+26px)] h-0.5 transition-colors ${n <= step ? 'bg-orange' : 'bg-[#b9c4d8]'}`} />}
                  <button type="button" onClick={() => document.getElementById(`part-${parts[i]}`)?.scrollIntoView()} className="mx-auto block px-2">
                    <span className={`mx-auto grid h-11 w-11 place-items-center rounded-full border-2 text-lg font-bold transition-colors ${n <= step ? 'border-orange bg-orange text-navy' : 'border-[#b9c4d8] bg-white text-soft'}`}>{done ? <Icon name="tick" className="h-5 w-5 stroke-[2.6]" /> : n}</span>
                    <span className={`mt-1.5 block text-sm ${n === step ? 'font-bold text-navy' : 'text-soft'}`}>{name}{done && <span className="sr-only">, done</span>}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.55fr_1fr] lg:gap-8">
          <div className="space-y-6">
            <fieldset id="part-who" className={part}>
              <legend className="float-left mb-5 w-full"><Title icon="person" help="So we can reach you about this order">Customer information</Title></legend>
              <div className="clear-both grid gap-4 sm:grid-cols-2">
                <label><span className="label">Full name</span><input name="name" defaultValue={user?.name} required maxLength={80} autoComplete="name" className="field" /></label>
                <label><span className="label">Phone number</span><input name="phone" required type="tel" autoComplete="tel" placeholder="0551234567" pattern="\s*(0|\+?233)[\s\d]{9,13}" title="A Ghana phone number, like 0551234567" className="field" /></label>
              </div>
            </fieldset>

            <div id="part-how" className={`${part} space-y-7`}>
              <fieldset>
                <legend className="float-left mb-5 w-full"><Title icon="truck">Delivery option</Title></legend>
                <div className={`clear-both grid gap-3 sm:gap-4 ${s.pickup ? 'grid-cols-2' : ''}`}>
                  <Choice name="how" icon="home" title="Home delivery" on={how === 'delivery'} pick={() => { setHow('delivery'); requestAnimationFrame(() => check('delivery')) }}>{next ? `Next delivery day: ${next}` : 'We bring it to you.'}</Choice>
                  {s.pickup && <Choice name="how" icon="shop" title="Shop pickup" on={how === 'pickup'} pick={() => { setHow('pickup'); requestAnimationFrame(() => check('pickup')) }}>Collect it from us, open {s.hours}.</Choice>}
                </div>
              </fieldset>
              {how === 'delivery' ? (
                <fieldset>
                  <legend className="float-left mb-5 w-full"><Title icon="pin">Delivery address</Title></legend>
                  <div className="clear-both space-y-4">
                    {!!s.zones.length && <label className="block"><span className="label">Delivery area</span>
                      <select name="area" required value={area} onChange={(e) => setArea(e.target.value)} className="field"><option value="">Choose your area</option>{s.zones.map((z) => <option key={z.name} value={z.name}>{z.name}, {money(z.fee)}</option>)}<option value="Somewhere else">Somewhere else</option></select></label>}
                    <label className="block"><span className="label">Address or landmark</span><textarea name="address" required maxLength={300} rows={2} autoComplete="street-address" placeholder="House number, street, area, and a landmark" className="field" /></label>
                    {fee === null && <p className="text-soft">We will call you to agree the delivery fee.</p>}
                  </div>
                </fieldset>
              ) : <div><Title icon="pin">Where to collect</Title><p className="mt-4 whitespace-pre-line">{s.address}</p></div>}
              <label className="block"><Title icon="note">Order note (optional)</Title>
                <textarea name="note" maxLength={600} rows={2} placeholder="For example, call before you come" className="field mt-4" /></label>
            </div>

            <fieldset id="part-pay" className={part}>
              <legend className="float-left mb-5 w-full"><Title icon="wallet">Payment method</Title></legend>
              <div className="clear-both grid grid-cols-2 gap-3 sm:gap-4">
                <Choice name="pay" icon="phone" title="Mobile money or card" disabled={!canPay} on={pay === 'paystack'} pick={() => setPay('paystack')}>{canPay ? 'Pay now on Paystack’s secure page.' : ready ? 'Not available yet, because we still have to confirm a price in your cart.' : 'Online payment is coming soon.'}</Choice>
                <Choice name="pay" icon="chat" title="Arrange on WhatsApp" on={pay === 'whatsapp'} pick={() => setPay('whatsapp')}>We confirm your order and how to pay in the chat.</Choice>
              </div>
            </fieldset>
          </div>

          <aside className="lg:sticky lg:top-28">
            <div className="overflow-hidden rounded-3xl border border-line bg-white">
              <h2 className="flex items-center gap-3 bg-navy px-5 py-4 text-2xl text-white sm:px-6"><Icon name="bag" className="h-7 w-7 text-orange" />Order summary</h2>
              <ul className="max-h-[21rem] divide-y divide-line overflow-y-auto px-5 sm:px-6">
                {lines.map((l) => {
                  const p = products.find((x) => x.id === l.productId)
                  if (!p) return null
                  const own = p.options.find((o) => o.name === l.option)?.image, src = own ?? (p.display || p.images[0])
                  return (
                    <li key={l.productId + l.option} className="flex items-center gap-4 py-4">
                      <span className="h-18 w-18 shrink-0 overflow-hidden rounded-xl bg-mist">{src && <img src={src} alt="" className="h-full w-full object-cover" />}</span>
                      <span className="min-w-0 flex-1"><strong className="block leading-snug text-navy">{p.name}</strong>{l.option && <span className="block text-[.95rem]">{l.option}</span>}<span className="block text-[.95rem] text-soft">{plural(l.qty, p.unit)}</span></span>
                      <span className="font-semibold whitespace-nowrap">{p.price === null ? 'On request' : money(p.price * l.qty)}</span>
                    </li>
                  )
                })}
              </ul>
              <dl>
                <div className="space-y-2 border-t border-line px-5 py-4 sm:px-6">
                  <div className="flex justify-between gap-4"><dt>Subtotal</dt><dd className="font-semibold">{unpriced && !subtotal ? 'To be confirmed' : money(subtotal)}</dd></div>
                  <div className="flex justify-between gap-4"><dt>{how === 'pickup' ? 'Pickup' : 'Delivery fee'}</dt><dd className="font-semibold">{fee === null ? 'To be agreed' : fee ? money(fee) : 'Free'}</dd></div>
                </div>
                <div className="flex items-baseline justify-between gap-4 bg-gold/30 px-5 py-4 text-2xl font-bold text-navy sm:px-6"><dt>Total{fee === null && <span className="block text-sm font-medium">before delivery</span>}</dt><dd aria-live="polite">{totalText}</dd></div>
              </dl>
              <div className="px-5 pt-4 pb-5 sm:px-6">
                {unpriced && <p className="mb-3 text-soft">{subtotal ? 'This does not include the items on request. ' : ''}We confirm the price with you on WhatsApp before you pay.</p>}
                {error && <p role="alert" className="mb-3 font-semibold text-[#b3261e]">{error}</p>}
                {error && <a className="link mb-3 inline-block" href={waLink(s, 'Hello Maya’s Fabrics, I need help placing my order.')}>Get help on WhatsApp</a>}
                <button disabled={busy || loading} className="btn-sun hidden min-h-14 w-full text-lg lg:flex"><Icon name="lock" className="h-5 w-5" />{press}</button>
                <p className="text-sm text-soft lg:mt-3">We use your name, phone number and address only for this order.</p>
                {isDemo && <p className="mt-2 text-sm font-semibold text-lace">Demo mode: this order is saved in this browser only.</p>}
              </div>
            </div>
          </aside>
        </div>
      </div>
      {/* On a phone the total and the button stay in reach the whole way down. */}
      <div className="sticky bottom-0 z-30 mt-6 border-t border-line bg-white px-5 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgb(9_38_96/0.12)] lg:hidden">
        {error && <p className="mb-2 text-sm font-semibold text-[#b3261e]">{error}</p>}
        <div className="flex items-center gap-4"><p className="shrink-0 leading-tight"><span className="block text-sm text-soft">{fee === null ? 'Total before delivery' : 'Total'}</span><strong className="text-xl text-navy">{totalText}</strong></p>
          <button disabled={busy || loading} className="btn-sun min-h-14 flex-1 px-4 text-lg"><Icon name="lock" className="h-5 w-5" />{press}</button></div>
      </div>
    </form>
  )
}
