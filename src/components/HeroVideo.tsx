import { useEffect, useRef } from 'react'
import { reducedMotion } from '../lib/util'

/** The shop video, filling the screen, with a navy shade so the text on it stays easy to read. */
export default function HeroVideo() {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = video.current!
    v.muted = true
    v.src = window.innerWidth < window.innerHeight ? '/video/hero-tall.mp4' : '/video/hero.mp4'
    if (reducedMotion()) return
    // Some phones refuse to start a film by themselves (battery saver). Then the first touch starts it.
    const go = () => { v.play().catch(() => {}) }
    v.play().catch(() => document.addEventListener('click', go, { once: true }))
    return () => document.removeEventListener('click', go)
  }, [])
  return (
    <div className="relative h-full w-full bg-navy">
      <video ref={video} muted loop playsInline preload="auto" poster="/images/hero-poster.webp" aria-label="A walk through the Maya's Fabrics shop, past walls of beaded lace" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-linear-to-t from-navy/90 via-navy/55 to-navy/25 lg:bg-linear-to-r lg:from-navy/85 lg:via-navy/45 lg:to-transparent" />
      <div className="absolute inset-x-0 top-0 h-44 bg-linear-to-b from-navy/90 via-navy/60 to-transparent" />
    </div>
  )
}
