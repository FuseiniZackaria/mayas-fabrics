import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/util'
import type { Drawing } from './DrawnLogo'

const DrawnLogo = lazy(() => import('./DrawnLogo'))

/** The logo in the menu. It keeps drawing itself: thread, handwriting, lace, kente, a rest, and again. */
export default function LiveLogo({ light }: { light: boolean }) {
  const box = useRef<HTMLSpanElement>(null), logo = useRef<HTMLImageElement>(null)
  const [moving, setMoving] = useState(false), [drawing, setDrawing] = useState<Drawing | null>(null)
  const ready = useCallback((d: Drawing | null) => setDrawing(d), [])
  useEffect(() => { if (!reducedMotion()) setMoving(true) }, [])
  useEffect(() => {
    if (!drawing) return
    const still = logo.current!
    let gone = false, timer = 0
    const wait = (ms: number) => new Promise<void>((r) => { timer = window.setTimeout(r, ms) })
    const loop = async () => {
      // On the first page, let the big opening finish.
      while (document.querySelector('[data-intro]')) { await wait(300); if (gone) return }
      await wait(1500)
      while (!gone) {
        // Rest while the tab is hidden or someone is pointing at the logo to click it.
        if (document.hidden || box.current!.closest('a')?.matches(':hover, :focus-visible')) { await wait(600); continue }
        const now = still.style.visibility ? drawing.box : still
        await now.animate([{ opacity: 1 }, { opacity: 0 }], 260).finished; if (gone) return
        still.style.visibility = 'hidden'; drawing.box.style.visibility = 'visible'
        await drawing.play(); if (gone) return
        await wait(3500)
      }
    }
    loop().catch(() => {})
    return () => { gone = true; clearTimeout(timer); still.style.visibility = '' }
  }, [drawing])
  return (
    <span ref={box} className="relative block">
      <img ref={logo} src={light ? '/images/logo-light.webp' : '/images/logo.webp'} alt="" width={820} height={440} className="h-16 w-auto lg:h-[76px]" />
      {moving && <Suspense fallback={null}><DrawnLogo ref={ready} light={light} className="invisible absolute inset-0" /></Suspense>}
    </span>
  )
}
