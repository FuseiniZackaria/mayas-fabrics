import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { diffusers, house, perfumes, scentPhoto, sprays, type Scent } from '../lib/scents'
import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'
import { useAdd } from '../lib/useAdd'
import Showcase3D from './Showcase3D'
import Price from './Price'

/** Each button: what it says, its scents, and its close-up page */
const TABS = {
  perfume: ['Très Bien perfume', perfumes, 'perfume'],
  splash: ['Body splash', house.splash, 'perfume'],
  diffusers: ['Loris diffusers', diffusers, 'diffusers'],
  quescent: ['Quescent diffusers', house.quescent, 'diffusers'],
  ikeda: ['Ikeda diffusers', house.ikeda, 'diffusers'],
  eyfel: ['Eyfel diffusers', house.eyfel, 'diffusers'],
  tesla: ['Tesla diffusers', house.tesla, 'diffusers'],
  sprays: ['Loris room sprays', sprays, 'sprays'],
  pump: ['Eyfel room sprays', house.pump, 'sprays'],
} satisfies Record<string, [string, Scent[], string]>
type Tab = keyof typeof TABS

function Buy({ p }: { p: Product }) {
  const { add, buy } = useAdd(p)
  if (p.stock === 0) return <p className="font-semibold">Sold out for now</p>
  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" onClick={buy} className="btn-sun">Buy now</button>
      <button type="button" onClick={add} className="btn border-2 border-white text-white hover:bg-white hover:text-navy">Add to cart</button>
    </div>
  )
}

/** Home page: pick a perfume, diffuser or room spray and the 3D bottle spins round to show it. */
export default function Scents() {
  const { products } = useShop()
  const [kind, setKind] = useState<Tab>('perfume')
  const [picked, setPicked] = useState<Partial<Record<Tab, string>>>({ perfume: 'asad', diffusers: 'cherry', sprays: 'aqua' })
  const both = useMemo(() => {
    const stocked = (l: Scent[]) => l.flatMap((s): { s: Scent; p: Product }[] => {
      const p = products.find((x) => x.slug === s.slug && x.published)
      return p ? [{ s, p }] : []
    })
    return Object.fromEntries(Object.entries(TABS).map(([k, [, l]]) => [k, stocked(l)])) as Record<Tab, { s: Scent; p: Product }[]>
  }, [products])
  const tabs = (Object.keys(TABS) as Tab[]).filter((k) => both[k].length)
  const tab = both[kind].length ? kind : tabs[0] ?? 'perfume', list = both[tab]
  const now = list.find((x) => x.s.key === picked[tab]) ?? list[0]
  return (
    <section aria-labelledby="scent" className="mt-24 bg-navy text-white">
      <div className="wrap max-w-6xl py-14">
        <h2 id="scent" className="max-w-2xl text-4xl leading-tight text-white sm:text-5xl">Perfume for you, diffusers for the house</h2>
        {now ? (
          <>
            <p className="mt-3 max-w-xl text-lg text-white/85">{tab === 'sprays' || tab === 'splash' ? 'Tap a scent to see its bottle. Drag to turn it.' : 'Tap a scent to see its box and bottle. Drag to turn them.'}</p>
            {tabs.length > 1 && (
              <div role="group" aria-label="Which fragrance" className="-mx-5 mt-6 flex gap-2 overflow-x-auto px-5 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
                {tabs.map((k) => <button key={k} type="button" aria-pressed={k === tab} onClick={() => setKind(k)} className={`min-h-11 shrink-0 rounded-full border-2 border-white px-4 font-semibold whitespace-nowrap ${k === tab ? 'bg-white text-navy' : 'text-white hover:bg-white/15'}`}>{TABS[k][0]}</button>)}
              </div>
            )}
            <div className="mt-6 grid gap-8 md:grid-cols-2 lg:gap-12">
              <Showcase3D scent={now.s} className="h-[360px] w-full rounded-3xl sm:h-[460px]" />
              <div>
                <div role="group" aria-label="Scents" className="grid grid-cols-5 items-start gap-x-2 gap-y-3 sm:grid-cols-7 md:grid-cols-5 lg:grid-cols-7">
                  {list.map(({ s }) => (
                    <button key={s.key} type="button" aria-pressed={s.key === now.s.key} onClick={() => setPicked({ ...picked, [tab]: s.key })} className="group block text-center">
                      <img src={scentPhoto(s, true)} alt="" loading="lazy" className={`aspect-square w-full rounded-full object-cover ${s.key === now.s.key ? 'outline-3 outline-offset-2 outline-orange' : ''}`} />
                      <span className="mt-1.5 block text-[.8rem] leading-tight group-hover:underline">{s.name}</span>
                    </button>
                  ))}
                </div>
                <div aria-live="polite" className="mt-6 border-t border-white/25 pt-5">
                  <h3 className="text-2xl text-white">{now.p.name}</h3>
                  <p className="mt-1 mb-4 text-xl font-semibold [&_*]:text-white"><Price p={now.p} /></p>
                  <Buy key={now.p.id} p={now.p} />
                </div>
              </div>
            </div>
          </>
        ) : <p className="mt-3 max-w-xl text-lg text-white/85">Reed diffusers, room sprays, body splash and perfume.</p>}
        <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-lg">
          <Link to={`/fabrics/${TABS[tab][2]}${now ? `?fabric=${now.p.slug}` : ''}`} className="underline underline-offset-4">See close-up pictures</Link>
          <Link to="/shop?group=fragrance" className="underline underline-offset-4">Shop all fragrance</Link>
        </p>
      </div>
    </section>
  )
}
