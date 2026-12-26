import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useShop } from '../lib/shop'
import { reducedMotion, waLink } from '../lib/util'

/** Top of the fragrance page: the floating bottle film, which leans a little with the pointer. */
export default function FragranceHero({ title }: { title: string }) {
  const { settings } = useShop()
  const video = useRef<HTMLVideoElement>(null), layer = useRef<HTMLDivElement>(null)
  const [paused, setPaused] = useState(reducedMotion)
  const wanted = useRef(!paused); wanted.current = !paused
  useEffect(() => {
    const v = video.current!
    v.muted = true
    v.src = window.innerWidth < 1024 ? '/video/fragrance-tall.mp4' : '/video/fragrance.mp4'
    // Only plays while it can be seen, to save the shopper's data and battery.
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && wanted.current) v.play().catch(() => setPaused(true)); else v.pause() })
    io.observe(v)
    return () => io.disconnect()
  }, [])
  const toggle = () => { const v = video.current!; if (paused) void v.play(); else v.pause(); setPaused(!paused) }
  const lean = (x: number, y: number) => { if (!reducedMotion()) layer.current!.style.transform = `perspective(1200px) scale(1.07) translate3d(${-x * 22}px, ${-y * 14}px, 0) rotateY(${x * 2.4}deg) rotateX(${-y * 1.8}deg)` }
  const move = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); lean((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1) }
  return (
    <section aria-labelledby="scent-title" onPointerMove={move} onPointerLeave={() => lean(0, 0)} className="relative overflow-hidden bg-[#f0a58b] lg:h-[min(80svh,760px)] lg:min-h-[560px]">
      <div className="relative h-[min(52svh,430px)] overflow-hidden lg:absolute lg:inset-0 lg:h-full">
        <div ref={layer} style={{ transform: 'perspective(1200px) scale(1.07)' }} className="h-full w-full transition-transform duration-500 ease-out">
          <video ref={video} muted loop playsInline preload="auto" poster="/images/fragrance-poster.webp" aria-label="A Très Bien perfume bottle floating among drops of gold and amber" className="h-full w-full object-cover object-right lg:object-center" />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-[#f0a58b] to-transparent lg:hidden" />
      </div>
      <div className="wrap pointer-events-none relative pb-9 lg:flex lg:h-full lg:items-center lg:pb-0">
        <div className="max-w-md">
          <h1 id="scent-title" className="text-5xl leading-[1.05] lg:text-7xl">{title}</h1>
          <p className="mt-3 text-lg leading-relaxed text-navy lg:mt-5 lg:text-xl">Perfume and body splash to wear, diffusers and room sprays for the house.</p>
          <div className="pointer-events-auto mt-6 flex flex-wrap gap-3">
            <a href="#products" onClick={(e) => { e.preventDefault(); document.getElementById('products')?.scrollIntoView() }} className="btn-main">See the scents</a>
            <a href={waLink(settings, 'Hello Maya’s Fabrics, which perfumes and diffusers do you have?')} className="btn-line">Ask on WhatsApp</a>
          </div>
        </div>
      </div>
      <button onClick={toggle} className="absolute top-4 left-4 min-h-11 rounded-md bg-white/90 px-4 text-sm font-semibold text-navy hover:bg-white lg:top-auto lg:left-auto lg:right-8 lg:bottom-6">{paused ? 'Play video' : 'Pause video'}</button>
    </section>
  )
}
