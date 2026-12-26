import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/util'

/** A silent film that plays only while it can be seen. `on` can hold it back until its turn. */
export default function LoopVideo({ name, label, on = true, className = '', button = '' }: { name: string; label: string; on?: boolean; className?: string; button?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [paused, setPaused] = useState(reducedMotion), [near, setNear] = useState(false), [seen, setSeen] = useState(false)
  useEffect(() => {
    // Fetch it a little before it is needed, not when the page opens.
    const a = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '600px' }), b = new IntersectionObserver(([e]) => setSeen(e.isIntersecting))
    a.observe(ref.current!); b.observe(ref.current!)
    return () => { a.disconnect(); b.disconnect() }
  }, [])
  useEffect(() => {
    const v = ref.current!
    v.muted = true
    if (near && seen && on && !paused) v.play().catch(() => {}); else v.pause()
  }, [near, seen, on, paused])
  return (
    <>
      <video ref={ref} src={near ? `/video/${name}.mp4` : undefined} poster={`/images/${name}.webp`} muted loop playsInline preload="auto" aria-label={label} className={className} />
      <button type="button" onClick={() => setPaused(!paused)} className={`absolute z-20 min-h-11 rounded-full bg-white/90 px-4 text-sm font-semibold text-navy hover:bg-white ${button || 'right-4 bottom-4'}`}>{paused ? 'Play video' : 'Pause video'}</button>
    </>
  )
}
