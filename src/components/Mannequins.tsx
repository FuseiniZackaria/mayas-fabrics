import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { fabricsOf, isFabric } from '../lib/fabrics'
import { useShop } from '../lib/shop'
import Mannequin from './Mannequin'

/** The mix of fabrics on the two big displays: product address and which colour or design to show */
const looks = {
  women: [['red-gold-beaded-lace', 0], ['wax-print', 0], ['royal-purple-beaded-lace', 0], ['lemon-cord-lace', 0], ['satin', 0], ['white-on-chocolate-lace', 0]],
  men: [['kente-pattern-print', 0], ['suiting', 2], ['wax-print', 1], ['suiting', 0], ['kente-pattern-print', 1], ['suiting', 1]],
} as const

function Display({ who }: { who: 'women' | 'men' }) {
  const { products, settings } = useShop()
  const [now, setNow] = useState(0)
  const go = useNavigate()
  const list = useMemo(() => {
    const chosen = looks[who].flatMap(([slug, n]) => {
      const p = products.find((x) => x.slug === slug && x.published), f = p && fabricsOf(p)[n]
      return p && f ? [{ slug: p.slug, f: { ...f, gloss: undefined, name: f.name === p.name ? p.name : `${p.name}, ${f.name}` } }] : []
    })
    if (chosen.length) return chosen
    // The owner has replaced the starting products, so use whatever she has now.
    const cats = who === 'men' ? settings.men_categories : settings.women_categories
    return products.filter((p) => p.published && isFabric(p) && cats.includes(p.category)).slice(0, 6).flatMap((p) => fabricsOf(p).slice(0, 1).map((f) => ({ slug: p.slug, f })))
  }, [products, settings, who])
  const fabrics = useMemo(() => list.map((l) => l.f), [list])
  const to = (i: number) => `/fabrics/${who}?fabric=${list[i]?.slug ?? ''}`
  return (
    <div>
      <Mannequin who={who} fabrics={fabrics} onWear={setNow} onPick={(i) => go(to(i))} fallback="/images/shop.webp" className="h-[360px] w-full rounded-3xl sm:h-[420px]" />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-2xl">{who === 'women' ? 'Women' : 'Men'}</h3>
          <p className="text-soft">{list[now]?.f.name ?? 'Fabrics from the shop'}</p>
        </div>
        <Link to={to(now)} className="btn-main min-h-11 px-4 py-2">See close-up pictures</Link>
      </div>
    </div>
  )
}

export default function Mannequins() {
  return (
    <section aria-labelledby="worn" className="overflow-hidden bg-mist pt-14 pb-14">
      <div className="wrap max-w-6xl">
        <h2 id="worn" className="text-4xl leading-tight sm:text-5xl">See it draped, then see it close</h2>
        <p className="mt-3 max-w-xl text-lg">Tap a mannequin or a folded fabric to open close-up pictures.</p>
        <div className="mt-7 grid gap-10 md:grid-cols-2 md:gap-8"><Display who="women" /><Display who="men" /></div>
      </div>
    </section>
  )
}
