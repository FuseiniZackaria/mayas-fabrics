import { useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { choiceWord } from '../lib/fabrics'
import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'
import { useAdd } from '../lib/useAdd'
import { plural } from '../lib/util'
import { amount } from './Facts'
import Heart from './Heart'
import Price, { offer } from './Price'
import { Rating } from './Stars'

export default function ProductCard({ p }: { p: Product }) {
  const { add, buy } = useAdd(p)
  const { ratings } = useShop()
  const box = useRef<HTMLElement>(null)
  const pics = [...new Set([p.display, ...p.images, ...p.options.map((o) => o.image ?? '')].filter(Boolean))]
  const [pic, setPic] = useState(0)
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const el = box.current!, r = el.getBoundingClientRect()
    el.classList.add('live')
    el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`)
    el.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 6}deg`)
  }
  const rest = () => box.current!.classList.remove('live')
  const out = p.stock === 0, off = offer(p), dots = p.options.filter((o) => o.hex)
  return (
    <article ref={box} className="tilt relative h-full" onPointerMove={move} onPointerLeave={rest}>
      <div className="card group relative flex h-full flex-col">
        <div className="relative overflow-hidden rounded-t-[1.35rem] rounded-b-[2.6rem] bg-mist">
          <img src={pics[pic] ?? pics[0]} alt="" loading="lazy" className={`aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-105 ${out ? 'opacity-60' : ''}`} />
          {(off > 0 || out) && <span className={`absolute top-3 left-3 rounded-full px-3 py-1 text-sm font-semibold ${out ? 'bg-ink text-white' : 'bg-orange text-navy'}`}>{out ? 'Sold out' : `-${off}%`}</span>}
        </div>
        <div className="flex grow flex-col px-3 pt-2.5 pb-3.5 sm:px-4 sm:pb-4">
          {pics.length > 1 && (
            <div className="relative z-10 -mx-1 mb-1.5 flex" role="group" aria-label={`Photos of ${p.name}`}>
              {pics.slice(0, 5).map((src, i) => (
                <button key={src} type="button" aria-label={i === 0 && p.display ? 'On the mannequin' : `Photo ${i + 1}`} aria-pressed={i === pic} onClick={() => setPic(i)} className="min-w-0 max-w-10 flex-1 p-1">
                  <img src={src} alt="" loading="lazy" className={`aspect-square w-full rounded-full object-cover ring-2 ${i === pic ? 'ring-orange' : 'ring-line'}`} />
                </button>
              ))}
            </div>
          )}
          <h3 className="font-sans text-[.98rem] leading-snug font-medium text-ink"><Link to={`/shop/${p.slug}`} className="line-clamp-2 after:absolute after:inset-0 after:rounded-[1.4rem] group-hover:underline">{p.name}</Link></h3>
          <Rating short stat={ratings[p.id]} className="mt-1.5 text-sm" />
          <p className="mt-1.5 text-xl leading-tight font-bold text-navy"><Price p={p} /></p>
          <p className="mt-1.5 text-sm text-soft">{p.type || p.category}</p>
          {!!p.options.length && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-sm text-soft">
              {dots.slice(0, 6).map((o) => <span key={o.name} title={o.name} className="h-4 w-4 rounded-full border border-black/15" style={{ background: o.hex }} />)}
              <span className={dots.length ? 'ml-0.5' : ''}>{plural(p.options.length, choiceWord(p))}</span>
              <span className="sr-only">: {p.options.map((o) => o.name).join(', ')}</span>
            </div>
          )}
          {!out && <p className={`mt-1.5 text-sm font-semibold ${p.stock !== null && p.stock <= 5 ? 'text-lace' : 'text-leaf'}`}>{p.stock === null ? 'In stock' : p.stock <= 5 ? `Only ${amount(p)} left` : `${amount(p)} in stock`}</p>}
          <div className="relative z-10 mt-auto grid gap-2 pt-3.5">
            <button type="button" onClick={add} disabled={out} className="btn-sun pill">{out ? 'Sold out' : 'Add to cart'}<span className="sr-only">: {p.name}</span></button>
            {!out && <button type="button" onClick={buy} className="btn-line pill">Buy now<span className="sr-only">: {p.name}</span></button>}
          </div>
        </div>
      </div>
      <Heart p={p} className="absolute top-2 right-2 z-20" />
    </article>
  )
}
