import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useShop } from '../lib/shop'
import { money } from '../lib/util'
import Qty from './Qty'

export default function Cart() {
  const { cartOpen, setCartOpen, lines, products, setQty, subtotal, unpriced } = useShop()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (cartOpen && !d.open) d.showModal()
    if (!cartOpen && d.open) d.close()
  }, [cartOpen])
  const close = () => setCartOpen(false)
  return (
    <dialog ref={ref} onClose={close} onClick={(e) => e.target === e.currentTarget && close()} aria-labelledby="cart-title" className="cart w-full max-w-md bg-white text-ink">
      <div className="flex h-full flex-col">
        <div className="kente shrink-0" />
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="cart-title" className="text-2xl">Your cart</h2>
          <button onClick={close} className="min-h-11 px-2 font-semibold text-navy">Close</button>
        </div>
        {!lines.length ? (
          <div className="px-5 py-10">
            <p className="mb-6">Nothing in here yet. Pick a fabric or a scent and it will wait for you here.</p>
            <Link to="/shop" onClick={close} className="btn-main">See all products</Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-line overflow-y-auto px-5">
              {lines.map((l) => {
                const p = products.find((x) => x.id === l.productId)!
                const pic = p.options.find((o) => o.name === l.option)?.image ?? (p.display || p.images[0])
                return (
                  <li key={l.productId + l.option} className="flex gap-4 py-5">
                    <img src={pic} alt="" className="h-28 w-22 shrink-0 rounded object-cover" />
                    <div className="min-w-0 flex-1">
                      <Link to={`/shop/${p.slug}`} onClick={close} className="font-semibold text-navy hover:underline">{p.name}</Link>
                      {l.option && <p className="text-soft">{l.option}</p>}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <Qty value={l.qty} min={p.min_qty} max={p.stock} unit={p.unit} label={p.name} onChange={(n) => setQty(l, n)} />
                        <strong>{p.price === null ? 'Price on request' : money(p.price * l.qty)}</strong>
                      </div>
                      <button onClick={() => setQty(l, 0)} className="mt-2 min-h-8 text-sm underline underline-offset-4">Remove</button>
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="border-t border-line px-5 py-5">
              <p className="mb-4 flex justify-between text-lg"><span>Subtotal</span><strong>{unpriced && !subtotal ? 'To be confirmed' : money(subtotal)}</strong></p>
              {unpriced && <p className="mb-4 text-soft">Some items have no price here yet. We confirm it with you on WhatsApp before you pay.</p>}
              <Link to="/checkout" onClick={close} className="btn-main w-full">Check out</Link>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
