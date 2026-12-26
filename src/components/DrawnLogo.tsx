import { useEffect, useId, useRef, type Ref } from 'react'
import art from '../assets/logo-draw.svg?raw'

export type Drawing = {
  /** Draw the logo from the first stitch. Resolves when the last letter is finished. */
  play: (speed?: number) => Promise<unknown>
  box: HTMLSpanElement
}

/**
 * The official logo drawing itself: a thread runs across, the name is handwritten, the lace is
 * crocheted underneath and kente weaves into the letters. `light` turns the navy parts white for dark photos.
 */
export default function DrawnLogo({ ref, light, className = '' }: { ref: Ref<Drawing>; light?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null), id = useId().replace(/\W/g, '')
  useEffect(() => {
    const el = box.current!
    // Its own ids, so two copies on one page never borrow each other's shapes.
    el.innerHTML = art.replace(/mf-([mck]-\w+|l[bof])\b/g, `${id}-$1`).replaceAll('#00205F', 'var(--logo-ink)')
    const moves = el.getAnimations({ subtree: true })
    moves.forEach((a) => { a.pause(); a.currentTime = 0 })
    const drawing: Drawing = {
      box: el,
      play: (speed = 1) => Promise.all(moves.map((a) => { a.currentTime = 0; a.playbackRate = speed; a.play(); return a.finished })),
    }
    if (typeof ref === 'function') ref(drawing); else if (ref) ref.current = drawing
    return () => { moves.forEach((a) => a.cancel()); el.innerHTML = '' }
  }, [id, ref])
  return <span ref={box} aria-hidden="true" className={`block [&>svg]:block [&>svg]:h-full [&>svg]:w-full ${className}`} style={{ '--logo-ink': light ? '#fff' : '#00205f' } as React.CSSProperties} />
}
