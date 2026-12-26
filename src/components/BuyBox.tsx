import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { choiceWord, isFabric } from '../lib/fabrics'
import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'
import Qty from './Qty'

/** Choose a colour or scent, set the quantity, add to cart. Used on the product page and in the quick-add box. */
export default function BuyBox({ p, option, setOption, done }: { p: Product; option: string | null; setOption: (o: string) => void; done?: () => void }) {
  const { add, lines, setCartOpen, need } = useShop()
  const [qty, setQty] = useState(p.min_qty)
  const [msg, setMsg] = useState('')
  useEffect(() => { setQty(p.min_qty); setMsg('') }, [p.id, p.min_qty])
  const go = useNavigate()
  const fabric = isFabric(p), word = choiceWord(p)
  const chosen = p.options.find((o) => o.name === option)
  const inCart = lines.filter((l) => l.productId === p.id).reduce((t, l) => t + l.qty, 0)
  const put = (buy: boolean) => {
    if (p.options.length && !option) return setMsg(`Choose a ${word} first.`)
    const there = lines.some((l) => l.productId === p.id && l.option === option)
    // Buy now goes straight to checkout, without adding the same thing twice.
    if (buy && there) { done?.(); return go('/checkout') }
    if (p.stock !== null && inCart + qty > p.stock) return setMsg(`Only ${p.stock} left, and you have ${inCart} in your cart.`)
    add({ productId: p.id, option, qty }); setMsg(''); done?.()
    if (buy) go('/checkout'); else setCartOpen(true)
  }
  return (
    <>
      {!!p.options.length && (
        <fieldset className="mt-8">
          <legend className="mb-3 font-semibold text-navy first-letter:uppercase">{word}{option && <span className="font-normal text-ink">: {option}</span>}</legend>
          <div className="flex flex-wrap gap-2.5">
            {p.options.map((o) => (
              <label key={o.name} className={`relative flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 has-focus-visible:outline-3 has-focus-visible:outline-orange ${option === o.name ? 'border-navy bg-navy text-white' : 'border-[#8d9ab4] hover:bg-mist'}`}>
                <input type="radio" name={`option-${p.id}`} className="sr-only" checked={option === o.name} onChange={() => { setOption(o.name); setMsg('') }} />
                {o.hex && <span className="h-5 w-5 rounded-full border border-black/25" style={{ background: o.hex }} />}{o.name}
              </label>
            ))}
          </div>
          {chosen && fabric && !chosen.image && <p className="mt-3 text-soft">We have no separate photo of {chosen.name} yet. Ask on WhatsApp and we will send one.</p>}
        </fieldset>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Qty value={qty} min={p.min_qty} max={p.stock} unit={p.unit} label={p.name} onChange={setQty} />
        <button type="button" onClick={() => need('to shop', () => put(false))} disabled={p.stock === 0} className="btn-main grow">{p.stock === 0 ? 'Sold out' : 'Add to cart'}</button>
        {p.stock !== 0 && <button type="button" onClick={() => need('to shop', () => put(true))} className="btn-sun grow">Buy now</button>}
      </div>
      <p role="alert" className={msg ? 'mt-3 font-semibold text-[#b3261e]' : ''}>{msg}</p>
      {p.price === null && <p className="mt-3 text-soft">We confirm the price with you on WhatsApp before you pay.</p>}
    </>
  )
}
