import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import BuyBox from '../components/BuyBox'
import Showcase3D from '../components/Showcase3D'
import Facts from '../components/Facts'
import Mannequin from '../components/Mannequin'
import Heart from '../components/Heart'
import { Rating } from '../components/Stars'
import Reviews from '../components/Reviews'
import Price from '../components/Price'
import ProductCard from '../components/ProductCard'
import { fabricsOf, formFor, isFabric } from '../lib/fabrics'
import { scentOf } from '../lib/scents'
import { useShop } from '../lib/shop'
import { nextDelivery, useTitle, waLink } from '../lib/util'

export default function ProductPage() {
  const { slug } = useParams()
  const { products, settings: s, loading, ratings } = useShop()
  const p = products.find((x) => x.slug === slug && x.published)
  const [option, setOption] = useState<string | null>(null)
  const [pic, setPic] = useState(0)
  const [view, setView] = useState<'photo' | '3d'>('photo')
  useTitle(p?.name ?? 'Product')
  useEffect(() => { setOption(null); setPic(0); setView('photo') }, [p?.id])

  if (loading) return <p className="wrap py-20">Loading…</p>
  if (!p) return (
    <div className="wrap py-20">
      <h1 className="text-4xl">That product has left the shop</h1>
      <Link to="/shop" className="btn-main mt-8">See what is in</Link>
    </div>
  )

  const chosen = p.options.find((o) => o.name === option)
  const pics = [...new Set([p.display, ...p.images, ...p.options.map((o) => o.image ?? '')].filter(Boolean))]
  const image = chosen?.image ?? pics[pic] ?? pics[0]
  const fabric = isFabric(p), cloths = fabricsOf(p), scent = scentOf(p)
  const soldOut = p.stock === 0
  const ask = `Hello Maya’s Fabrics, ${soldOut ? 'when will you have' : p.price === null ? 'how much is' : 'I have a question about'} the ${p.name}${option ? ` in ${option}` : ''}?\n${location.origin}/shop/${p.slug}`
  const next = nextDelivery(s)
  const more = products.filter((x) => x.published && x.id !== p.id && (x.category === p.category || x.type === p.type)).concat(products.filter((x) => x.published && x.featured && x.category !== p.category)).filter((x, i, a) => x.id !== p.id && a.indexOf(x) === i).slice(0, 5)

  return (
    <div className="wrap pt-8">
      <div className="grid gap-10 md:grid-cols-[minmax(0,26rem)_1fr] lg:gap-16">
        <div className="max-w-[26rem]">
          <div className="relative aspect-square overflow-hidden rounded-3xl bg-mist">
            {view === '3d' && scent ? <Showcase3D scent={scent} className="h-full w-full" />
              : view === '3d'
              ? <Mannequin who={formFor(p, s)} fabrics={cloths} wear={option ? cloths.findIndex((c) => c.name === option) : undefined} onPick={(i) => p.options.some((o) => o.name === cloths[i].name) && setOption(cloths[i].name)} fallback={image} className="h-full w-full" />
              : <img src={image} alt={`${p.name}${option ? `, ${option}` : ''}`} className="h-full w-full object-cover" />}
            <Heart p={p} className="absolute top-3 right-3 z-10" />
          </div>
          {((fabric && !!cloths.length) || scent) && (
            <div role="group" aria-label="View" className="mt-3 flex overflow-hidden rounded-full border-2 border-navy">
              {(['photo', '3d'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-11 flex-1 px-3 font-semibold ${view === v ? 'bg-navy text-white' : 'text-navy'}`}>{v === 'photo' ? 'Photos' : 'Turn it in 3D'}</button>)}
            </div>
          )}
          {pics.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {pics.map((src, i) => (
                <button key={src} aria-label={src === p.display ? 'On the mannequin' : `Photo ${i + 1}`} aria-pressed={view === 'photo' && image === src} onClick={() => { setView('photo'); setPic(i); setOption(p.options.find((o) => o.image === src)?.name ?? null) }}
                  className={`h-14 w-14 overflow-hidden rounded-full border-2 ${view === 'photo' && image === src ? 'border-orange' : 'border-transparent'}`}><img src={src} alt="" className="h-full w-full object-cover" /></button>
              ))}
            </div>
          )}
        </div>
        <div>
          <h1 className="text-3xl leading-tight sm:text-4xl">{p.name}</h1>
          <a href="#reviews" onClick={(e) => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView() }} className="mt-3 inline-block hover:underline"><Rating stat={ratings[p.id]} /></a>
          <p className="mt-3 text-3xl font-bold text-navy"><Price p={p} /></p>
          <p className="mt-4 mb-6 max-w-prose text-lg leading-relaxed">{p.description}</p>
          <Facts p={p} />

          <BuyBox key={p.id} p={p} option={option} setOption={setOption} />
          <a href={waLink(s, ask)} className="btn-line mt-4 w-full">{p.price === null ? 'Ask the price on WhatsApp' : 'Ask about it on WhatsApp'}</a>
          <ul className="mt-8 space-y-2 border-t border-line pt-6">
            {p.min_qty > 1 && <li>Smallest order: {p.min_qty} {p.unit}s.</li>}
            {next && <li>Next delivery day: {next}.</li>}
            {s.pickup && <li>You can also pick up from the shop.</li>}
          </ul>
        </div>
      </div>
      <Reviews key={p.id} p={p} />
      <section aria-labelledby="more" className="pt-16">
        <h2 id="more" className="text-3xl">Goes well with this</h2>
        <div className="cards mt-7">{more.map((x) => <ProductCard key={x.id} p={x} />)}</div>
      </section>
    </div>
  )
}
