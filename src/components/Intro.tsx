import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { reducedMotion } from '../lib/util'
import type { Drawing } from './DrawnLogo'

const load = () => import('./DrawnLogo')
const DrawnLogo = lazy(load)

const SEEN = 'mf.intro'
const seen = () => { try { return sessionStorage.getItem(SEEN) === '1' } catch { return false } }
const remember = () => { try { sessionStorage.setItem(SEEN, '1') } catch { /* private window: it just plays again next time */ } }

/** Opening of the home page: the logo draws itself, then flies up to the menu. Once per visit. */
export default function Intro() {
  const { pathname } = useLocation()
  const [on, setOn] = useState(() => pathname === '/' && !reducedMotion() && !seen())
  const box = useRef<HTMLDivElement>(null), [drawing, setDrawing] = useState<Drawing | null>(null)
  const ready = useCallback((d: Drawing | null) => setDrawing(d), [])
  // Never keep a shopper waiting on a slow line: if the drawing has not arrived, open the shop.
  useEffect(() => {
    if (!on || drawing) return
    void load().catch(() => {})
    // Count short ticks, not clock time: a phone busy setting up the page must not use up the wait.
    let ticks = 0
    const t = setInterval(() => { if (++ticks > 15) { remember(); setOn(false) } }, 200)
    return () => clearInterval(t)
  }, [on, drawing])
  useEffect(() => {
    if (!on || !drawing) return
    let gone = false
    const playing: Animation[] = []
    const run = (el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) => { const a = el.animate(frames, { fill: 'forwards', ...o }); playing.push(a); return a.finished }
    const start = async () => {
      const logo = drawing.box
      await drawing.play(1.35)
      if (gone) return
      const a = logo.getBoundingClientRect(), b = document.querySelector('header img')?.getBoundingClientRect()
      if (b) void run(logo, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.75 }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})`, opacity: 0 }], { duration: 560, delay: 450, easing: 'cubic-bezier(.6,0,.2,1)' }).catch(() => {})
      await run(box.current!, [{ backgroundColor: '#fff' }, { backgroundColor: 'rgba(255,255,255,0)' }], { duration: 480, delay: 550 })
      if (!gone) { remember(); setOn(false) }
    }
    start().catch(() => {})
    return () => { gone = true; playing.forEach((a) => a.cancel()) }
  }, [on, drawing])
  if (!on) return null
  return (
    <div ref={box} data-intro onClick={() => { remember(); setOn(false) }} className="fixed inset-0 z-[60] grid place-items-center overflow-hidden bg-white">
      <Suspense fallback={null}><DrawnLogo ref={ready} className="aspect-[816/432] w-[min(84vw,620px)]" /></Suspense>
      <button type="button" className="absolute right-5 bottom-6 min-h-11 px-3 font-semibold text-navy underline underline-offset-4">Skip</button>
    </div>
  )
}
