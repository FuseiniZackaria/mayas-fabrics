import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import Facts from '../components/Facts'
import Price from '../components/Price'
import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'
import { useAdd } from '../lib/useAdd'
import { useTitle, waLink } from '../lib/util'

const DIFFUSERS = ['Diffusers'], PERFUME = ['Perfume', 'Body splash & spray'], SPRAYS = ['Room sprays']
interface Shot { src: string; p: Product; label: string }

function Row({ p, open }: { p: Product; open: (src: string) => void }) {
  const { add, buy } = useAdd(p)
  const pics = shotsOf(p)
  return (
    <article id={p.slug} className="grid scroll-mt-28 gap-6 border-t border-line pt-7 md:grid-cols-[1fr_19rem] md:gap-10">
      <div className="grid grid-cols-3 content-start items-start gap-3 sm:grid-cols-4">
        {pics.map((s, i) => (
          <button key={s.src} type="button" onClick={() => open(s.src)} aria-label={`Zoom in on ${p.name}, ${s.label || `photo ${i + 1}`}`} className={`group block text-left ${i === 0 && pics.length > 2 ? 'col-span-2 row-span-2' : ''}`}>
            <img src={s.src} alt="" loading="lazy" className="aspect-square w-full rounded-2xl object-cover" />
            {s.label && <span className="mt-1 block text-sm text-soft group-hover:underline">{s.label}</span>}
          </button>
        ))}
      </div>
      <div>
        <h2 className="text-2xl leading-tight"><Link to={`/shop/${p.slug}`} className="hover:underline">{p.name}</Link></h2>
        <p className="mt-1 mb-4 text-xl font-semibold text-navy"><Price p={p} /></p>
        <Facts p={p} />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={add} disabled={p.stock === 0} className="btn-main px-2">{p.stock === 0 ? 'Sold out' : 'Add to cart'}<span className="sr-only">: {p.name}</span></button>
          {p.stock !== 0 && <button type="button" onClick={buy} className="btn-sun px-2">Buy now<span className="sr-only">: {p.name}</span></button>}
        </div>
      </div>
    </article>
  )
}

function shotsOf(p: Product): Shot[] {
  const all = [...new Set([...(p.display ? [p.display] : []), ...p.images, ...p.options.flatMap((o) => (o.image ? [o.image] : []))])]
  return all.map((src) => ({ src, p, label: p.options.find((o) => o.image === src)?.name ?? (src === p.display ? 'On the mannequin' : '') }))
}

/** Full-screen photo. Tap to zoom, then scroll or drag around the weave. */
function Viewer({ shots, src, set }: { shots: Shot[]; src: string; set: (s: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null), box = useRef<HTMLDivElement>(null)
  const [big, setBig] = useState(false)
  const i = shots.findIndex((s) => s.src === src), s = shots[i]
  useEffect(() => { const d = ref.current!; if (src && !d.open) d.showModal(); if (!src && d.open) d.close(); setBig(false) }, [src])
  useEffect(() => { const b = box.current; if (big && b) b.scrollTo((b.scrollWidth - b.clientWidth) / 2, (b.scrollHeight - b.clientHeight) / 2) }, [big])
  const step = (d: number) => set(shots[(i + d + shots.length) % shots.length].src)
  return (
    <dialog ref={ref} onClose={() => set('')} aria-label="Close-up picture" onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1) }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-navy text-white">
      {s && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-4 px-5 py-3">
            <p className="min-w-0 truncate font-display text-xl">{s.p.name}{s.label && `, ${s.label}`}</p>
            <button onClick={() => set('')} className="min-h-11 shrink-0 px-2 font-semibold">Close</button>
          </div>
          <div ref={box} className={`min-h-0 flex-1 overflow-auto ${big ? '' : 'grid place-items-center'}`}>
            <button type="button" onClick={() => setBig(!big)} aria-label={big ? 'Zoom out' : 'Zoom in'} className={big ? 'block w-[220%] cursor-zoom-out sm:w-[170%]' : 'block h-full w-full cursor-zoom-in overflow-hidden'}>
              <img src={s.src} alt={`Close-up of ${s.p.name}${s.label && `, ${s.label}`}`} className={big ? 'w-full' : 'h-full w-full object-contain'} />
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-3">
            <button onClick={() => step(-1)} className="btn border-2 border-white px-4 hover:bg-white hover:text-navy">Previous</button>
            <button onClick={() => setBig(!big)} className="btn-sun px-4">{big ? 'Zoom out' : 'Zoom in'}</button>
            <button onClick={() => step(1)} className="btn border-2 border-white px-4 hover:bg-white hover:text-navy">Next</button>
          </div>
        </div>
      )}
    </dialog>
  )
}

export default function CloseUps() {
  const { who: at } = useParams()
  const who = at === 'men' || at === 'diffusers' || at === 'sprays' || at === 'perfume' ? at : 'women'
  const scent = who === 'diffusers' || who === 'sprays' || who === 'perfume', title = who === 'diffusers' ? 'Diffusers, up close' : who === 'sprays' ? 'Room sprays, up close' : who === 'perfume' ? 'Perfume, up close' : `Fabrics for ${who}`
  const [q] = useSearchParams()
  const first = q.get('fabric') ?? ''
  const { products, settings, loading } = useShop()
  const [src, setSrc] = useState('')
  useTitle(title)
  const cats = who === 'diffusers' ? DIFFUSERS : who === 'sprays' ? SPRAYS : who === 'perfume' ? PERFUME : who === 'men' ? settings.men_categories : settings.women_categories
  const list = useMemo(() => {
    const l = products.filter((p) => p.published && (cats.includes(p.category) || p.slug === first))
    // The fabric that was tapped comes first.
    return [...l.filter((p) => p.slug === first), ...l.filter((p) => p.slug !== first)]
  }, [products, cats, first])
  const shots = useMemo(() => list.flatMap(shotsOf), [list])
  const tab = (on: boolean) => `grid min-h-12 grow place-items-center px-1 text-[.95rem] sm:px-5 sm:text-base font-semibold ${on ? 'bg-navy text-white' : 'text-navy hover:bg-mist'}`
  return (
    <div className="wrap max-w-5xl pt-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <h1 className="text-4xl leading-tight sm:text-5xl">{title}</h1>
        <nav aria-label="Women, men, diffusers, sprays or perfume" className="flex w-full sm:w-auto overflow-hidden rounded-md border-2 border-navy">
          {([['women', 'Women'], ['men', 'Men'], ['diffusers', 'Diffusers'], ['sprays', 'Sprays'], ['perfume', 'Perfume']] as const).map(([k, name]) => (
            <Link key={k} to={`/fabrics/${k}`} aria-current={who === k ? 'page' : undefined} className={tab(who === k)}>{name}</Link>
          ))}
        </nav>
      </div>
      <p className="mt-4 mb-10 text-lg">{scent ? `Tap any picture to zoom in on the ${who === 'sprays' ? 'bottle and label' : 'box and bottle'}.` : 'Tap any picture to zoom in on the weave, beads and print.'}</p>
      {loading && <p>Loading pictures…</p>}
      {!loading && !list.length && <div className="rounded-md bg-mist p-8"><p className="mb-5 text-lg">No pictures here yet. Ask us and we will send some.</p><a className="btn-main" href={waLink(settings, `Hello Maya’s Fabrics, can I see your ${who === 'sprays' ? 'room sprays' : scent ? who : `fabrics for ${who}`}?`)}>Ask on WhatsApp</a></div>}
      <div className="space-y-12">{list.map((p) => <Row key={p.id} p={p} open={setSrc} />)}</div>
      <Viewer shots={shots} src={src} set={setSrc} />
    </div>
  )
}
