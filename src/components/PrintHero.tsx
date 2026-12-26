import { useEffect, useRef, useState } from 'react'
import { useShop } from '../lib/shop'
import { reducedMotion, waLink } from '../lib/util'

/** Top of the African prints page: the 3D portrait, with the heading over it. */
export default function PrintHero({ title }: { title: string }) {
  const { settings } = useShop()
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let gone = false, stop = () => {}
    import('../three/portrait').then(({ mountPortrait }) => gone ? undefined : mountPortrait(host.current!, reducedMotion(), () => gone)).then((d) => {
      if (!d) return
      if (gone) d(); else { stop = d; setReady(true) }
    }).catch(() => {})
    return () => { gone = true; stop() }
  }, [])
  return (
    <section aria-labelledby="print-title" className="relative h-[min(82svh,680px)] min-h-[560px] overflow-hidden bg-[#3a160b] lg:h-[min(80svh,760px)]" style={{ touchAction: 'pan-y' }}>
      {!ready && <img src="/images/african-poster.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_18%] lg:left-auto lg:w-[56%]" />}
      <div ref={host} role="img" aria-label="A woman in a wax print headwrap, top and skirt, sitting in front of a wall of circle print cloth" className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-navy via-navy/55 via-30% to-transparent to-60% lg:bg-linear-to-r lg:from-navy lg:via-navy/80 lg:via-35% lg:to-65%" />
      <div className="wrap pointer-events-none relative flex h-full items-end pb-9 lg:items-center lg:pb-0">
        <div className="max-w-md text-white">
          <h1 id="print-title" className="text-5xl leading-[1.05] text-white lg:text-7xl">{title}</h1>
          <p className="mt-3 text-lg leading-relaxed lg:mt-5 lg:text-xl">Headwrap, top and skirt, all cut from bold wax prints. Find yours by the yard.</p>
          <div className="pointer-events-auto mt-6 flex flex-wrap gap-3">
            <a href="#products" onClick={(e) => { e.preventDefault(); document.getElementById('products')?.scrollIntoView() }} className="btn-sun">See the prints</a>
            <a href={waLink(settings, 'Hello Maya’s Fabrics, can I see your African prints?')} className="btn border-2 border-white text-white hover:bg-white hover:text-navy">Ask on WhatsApp</a>
          </div>
        </div>
      </div>
      <img src="/images/photo-mark.webp" alt="Photographer's mark" className="pointer-events-none absolute top-4 right-4 h-11 w-11 lg:top-auto lg:right-6 lg:bottom-6" />
    </section>
  )
}
