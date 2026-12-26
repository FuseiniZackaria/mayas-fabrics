import { useCallback, useEffect, useRef, useState } from 'react'

/** Cloudflare Turnstile robot check. Supabase checks the token on its side. */
type Turnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global { interface Window { turnstile?: Turnstile } }

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? ''
let script: Promise<Turnstile> | null = null
function load(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  script ??= new Promise((ok, no) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => (window.turnstile ? ok(window.turnstile) : no(new Error('no turnstile')))
    s.onerror = () => { script = null; no(new Error('blocked')) }
    document.head.appendChild(s)
  })
  return script
}

/**
 * One robot check for a form. `token` is '' until it passes. Call `reset()` after every attempt,
 * because each token works only once.
 */
export function useCaptcha(active = true) {
  const on = active && !!SITE_KEY
  const box = useRef<HTMLDivElement>(null), id = useRef<string | null>(null), api = useRef<Turnstile | null>(null)
  const [token, setToken] = useState(''), [broken, setBroken] = useState(false)
  useEffect(() => {
    if (!on) return
    let gone = false
    load().then((t) => {
      if (gone || !box.current) return
      api.current = t
      id.current = t.render(box.current, {
        // The normal widget needs 300px. Very narrow phones get the compact one so nothing runs off the screen.
        sitekey: SITE_KEY, theme: 'light', size: box.current.offsetWidth < 300 || window.innerWidth < 350 ? 'compact' : 'flexible', 'response-field': false,
        callback: (v: string) => setToken(v),
        'expired-callback': () => setToken(''),
        'error-callback': () => { setToken(''); return true },
      })
    }, () => !gone && setBroken(true))
    return () => { gone = true; if (id.current && api.current) api.current.remove(id.current); id.current = null }
  }, [on])
  const reset = useCallback(() => { setToken(''); if (id.current && api.current) api.current.reset(id.current) }, [])
  const widget = on ? (
    <div>
      <div ref={box} className="min-h-[65px]" />
      {broken && <p role="alert" className="mt-1 text-sm font-semibold text-[#b3261e]">The robot check could not load. Check your connection, turn off any blocker for this page, then refresh.</p>}
    </div>
  ) : null
  return { on, token, ready: !on || !!token, reset, widget }
}
