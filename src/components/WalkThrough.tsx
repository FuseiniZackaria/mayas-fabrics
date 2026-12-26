import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/util'
import LoopVideo from './LoopVideo'

/** Each stop: photo or film, and the point in it (percent) that the visitor walks towards */
const stops = [
  { name: 'walk-sign', film: false, at: '72% 88%', title: 'Look up for the sign', text: 'Dressed mannequins in the window, and our name above them.' },
  { name: 'walk-inside', film: false, at: '46% 50%', title: 'Step inside', text: 'Coloured lace on the left, white and black and white lace on the right.' },
  { name: 'walk-lace', film: true, at: '62% 50%', title: 'The lace wall', text: 'Beaded lace on open rails, so you can feel each one before you choose.' },
  { name: 'walk-perfume', film: true, at: '40% 55%', title: 'Perfume at the back', text: 'Perfume and body splash on the shelves, with suiting beside them.' },
  { name: 'walk-diffusers', film: true, at: '50% 55%', title: 'Scent for the house', text: 'Reed diffusers and room sprays, all in one corner.' },
  { name: 'walk-office', film: false, at: '84% 48%', title: 'Come and sit with us', text: 'Tell us the style you want and we will help you find a match.' },
] as const

/** Scrolling walks the visitor from the street to the back of the shop. */
export default function WalkThrough() {
  const box = useRef<HTMLDivElement>(null), layers = useRef<(HTMLDivElement | null)[]>([])
  const [now, setNow] = useState(0), [still] = useState(reducedMotion)
  useEffect(() => {
    if (still) return
    let raf = 0
    const draw = () => {
      raf = 0
      const r = box.current!.getBoundingClientRect(), p = Math.min(1, Math.max(0, -r.top / (r.height - window.innerHeight))) * (stops.length - 1)
      setNow(Math.round(p))
      layers.current.forEach((el, i) => {
        if (!el) return
        const d = p - i // below 0: still ahead of us. Above 0: we are walking into it.
        // Stand still for a moment at each stop, then walk through it into the next.
        const out = Math.min(1, Math.max(0, (d - 0.3) / 0.5)), into = Math.min(1, Math.max(0, (d + 0.7) / 0.5))
        el.style.opacity = String(d > 0 ? 1 - Math.max(0, out - 0.35) / 0.65 : into > 0 ? 1 : 0)
        el.style.transform = `scale(${1 + Math.max(0, d) * 0.12 + out * out * 1.5})`
        el.style.visibility = d > 0.82 || d < -0.72 ? 'hidden' : 'visible'
      })
    }
    const ask = () => { raf ||= requestAnimationFrame(draw) }
    draw()
    window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask) }
  }, [still])
  const jump = (i: number) => { const b = box.current!, top = b.getBoundingClientRect().top + window.scrollY; window.scrollTo({ top: top + (b.offsetHeight - window.innerHeight) * (i / (stops.length - 1)), behavior: 'smooth' }) }
  const media = (s: (typeof stops)[number], on: boolean) => s.film
    ? <LoopVideo name={s.name} label={`${s.title}. ${s.text}`} on={on} className="h-full w-full object-cover" button={still ? '' : 'top-24 right-4 lg:top-28 lg:right-8'} />
    : <img src={`/images/${s.name}.webp`} alt={`${s.title}. ${s.text}`} className={`h-full w-full object-cover ${s.name === 'walk-sign' ? 'sign-pan' : ''}`} style={{ objectPosition: s.at }} />

  // For people who have turned animation off: the same walk as a plain list.
  if (still) return (
    <ol className="wrap mt-10 grid gap-8 md:grid-cols-2">
      {stops.map((s) => <li key={s.name}><div className="relative aspect-video overflow-hidden rounded-3xl">{media(s, true)}</div><h2 className="mt-3 text-2xl">{s.title}</h2><p>{s.text}</p></li>)}
    </ol>
  )
  return (
    <section ref={box} aria-label="Walk through the shop" className="relative bg-ink" style={{ height: `${stops.length * 110}vh` }}>
      <div className="sticky top-0 h-dvh overflow-hidden">
        {stops.map((s, i) => (
          <div key={s.name} ref={(el) => { layers.current[i] = el }} className="absolute inset-0 will-change-transform" style={{ zIndex: stops.length - i, transformOrigin: s.at, visibility: i ? 'hidden' : 'visible' }}>{media(s, now === i)}</div>
        ))}
        <div className="pointer-events-none absolute inset-0 z-10 bg-linear-to-t from-navy/90 via-navy/15 via-45% to-transparent" />
        <div className="wrap pointer-events-none absolute inset-x-0 bottom-0 z-20 pb-8 text-white lg:pb-12">
          <div key={now} className="walk-text max-w-xl"><h2 className="text-4xl text-white sm:text-5xl">{stops[now].title}</h2><p className="mt-2 text-lg">{stops[now].text}</p></div>
          <div className="pointer-events-auto mt-5 flex items-center gap-1" role="group" aria-label="Stops">
            {stops.map((s, i) => <button key={s.name} type="button" onClick={() => jump(i)} aria-current={i === now} aria-label={`${i + 1}. ${s.title}`} className="grid h-11 w-9 place-items-center"><span className={`h-3 rounded-full transition-all ${i === now ? 'w-8 bg-orange' : 'w-3 bg-white/70'}`} /></button>)}
            {now < stops.length - 1 && <button type="button" onClick={() => jump(now + 1)} className="btn-sun ml-3">Walk on</button>}
          </div>
        </div>
      </div>
    </section>
  )
}
