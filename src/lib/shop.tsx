import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CartLine, Product, Review, Settings, User } from './types'
import { getFavs, getProducts, getReviews, getSettings, getUser, saveFav, signOutShopper, watchUser } from './db'
import { defaultSettings } from './seed'

interface Ctx {
  products: Product[]
  settings: Settings
  loading: boolean
  error: string
  reload: () => Promise<void>
  lines: CartLine[]
  add: (l: CartLine) => void
  setQty: (l: CartLine, qty: number) => void
  clear: () => void
  count: number
  subtotal: number
  /** True when something in the cart has no price yet */
  unpriced: boolean
  /** True when something in the cart still has a placeholder price */
  unconfirmed: boolean
  reviews: Review[]
  /** Average and number of ratings, by product */
  ratings: Record<string, { avg: number; n: number }>
  user: User | null
  /** False until we know whether someone is signed in */
  userReady: boolean
  setUser: (u: User | null) => void
  leave: () => Promise<void>
  /** Runs `job` for a signed-in shopper. Anyone else is asked to sign in first, then it runs. */
  need: (why: string, job: () => void, intent?: Intent) => void
  /** Before leaving for Google, keep the waiting action so it can finish when they come back. */
  keepForRedirect: () => void
  asking: { why: string } | null
  finishAsk: () => void
  cancelAsk: () => void
  /** Short message at the bottom of the screen */
  note: string
  /** Favourite products, newest first */
  favs: string[]
  toggleFav: (id: string) => void
  quick: Product | null
  setQuick: (p: Product | null) => void
  cartOpen: boolean
  setCartOpen: (v: boolean) => void
}
/** A waiting action that can be written down and finished after a page change (only simple, safe ones). */
export type Intent = { kind: 'fav'; id: string }
const INTENT = 'mf.intent'
const C = createContext<Ctx>(null!)
export const useShop = () => useContext(C)

const same = (a: CartLine, b: CartLine) => a.productId === b.productId && a.option === b.option

export function ShopProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([])
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cartOpen, setCartOpen] = useState(false)
  const [quick, setQuick] = useState<Product | null>(null)
  const [lines, setLines] = useState<CartLine[]>(() => { try { return JSON.parse(localStorage.getItem('mf.cart') ?? '[]') } catch { return [] } })

  const [reviews, setReviews] = useState<Review[]>([])
  const [favs, setFavs] = useState<string[]>([]), favsNow = useRef<string[]>([])
  favsNow.current = favs
  const [user, setWho] = useState<User | null>(null), [userReady, setUserReady] = useState(false)
  const who = useRef<User | null>(null)
  const [asking, setAsking] = useState<{ why: string } | null>(null)
  const later = useRef<(() => void) | null>(null), laterIntent = useRef<Intent | null>(null)
  const [note, setNote] = useState(''), noteTimer = useRef(0)
  const say = (m: string) => { setNote(m); clearTimeout(noteTimer.current); noteTimer.current = window.setTimeout(() => setNote(''), 2400) }

  const setUser = useCallback((u: User | null) => {
    if (u?.id === who.current?.id && u?.name === who.current?.name) return
    who.current = u; setWho(u)
    if (!u) return setFavs([])
    // Finish what they were doing before Google sign-in took them away (only a favourite, checked here).
    let waiting: Intent | null = null
    try { waiting = JSON.parse(sessionStorage.getItem(INTENT) ?? 'null'); sessionStorage.removeItem(INTENT) } catch { /* private window */ }
    if (waiting?.kind === 'fav' && typeof waiting.id === 'string' && /^[0-9a-f-]{36}$/i.test(waiting.id)) {
      const id = waiting.id
      saveFav(u, id, true).then(() => { setFavs((f) => [id, ...f.filter((x) => x !== id)]); say('Saved to your favourites') }, () => {})
    }
    // Keep anything they tapped while the saved list was still loading.
    getFavs(u).then((l) => { if (who.current?.id === u.id) setFavs((f) => [...f.filter((x) => !l.includes(x)), ...l]) }, () => say('Your favourites could not load.'))
  }, [])
  useEffect(() => {
    getUser().then(setUser, () => {}).finally(() => setUserReady(true))
    return watchUser((u) => setUser(u))
  }, [setUser])
  const need = (why: string, job: () => void, intent?: Intent) => {
    if (who.current) job()
    else { later.current = job; laterIntent.current = intent ?? null; setAsking({ why }) }
  }
  const keepForRedirect = () => {
    try { if (laterIntent.current) sessionStorage.setItem(INTENT, JSON.stringify(laterIntent.current)) } catch { /* private window */ }
  }
  const toggleFav = (id: string) => need('to save favourites', () => {
    const u = who.current!, on = !favsNow.current.includes(id)
    const set = (yes: boolean) => setFavs((f) => (yes ? [id, ...f.filter((x) => x !== id)] : f.filter((x) => x !== id)))
    set(on); say(on ? 'Saved to your favourites' : 'Removed from your favourites')
    saveFav(u, id, on).catch(() => { set(!on); say('That could not be saved. Check your connection.') })
  }, { kind: 'fav', id })

  const reload = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([getProducts(), getSettings()])
      setProducts(p); setSettings(s); setError('')
      // The shop still opens if ratings cannot load.
      setReviews(await getReviews().catch(() => []))
    } catch { setError('The shop could not load. Check your connection, then refresh the page.') }
    setLoading(false)
  }, [])
  useEffect(() => { void reload() }, [reload])
  useEffect(() => { try { localStorage.setItem('mf.cart', JSON.stringify(lines)) } catch { /* private window */ } }, [lines])

  const ratings = useMemo(() => {
    const sum: Record<string, { avg: number; n: number }> = {}
    for (const r of reviews) { const x = (sum[r.product_id] ??= { avg: 0, n: 0 }); x.avg = (x.avg * x.n + r.stars) / (x.n + 1); x.n++ }
    return sum
  }, [reviews])

  // Drop anything that has left the shop or sold out since it was added.
  const live = useMemo(() => (loading ? [] : lines.filter((l) => products.some((p) => p.id === l.productId && p.published && p.stock !== 0))), [lines, products, loading])

  const value: Ctx = {
    reviews, ratings, favs, toggleFav, user, userReady, setUser, need, keepForRedirect, asking, note,
    finishAsk: () => { const job = later.current; later.current = null; laterIntent.current = null; setAsking(null); job?.() },
    cancelAsk: () => { later.current = null; laterIntent.current = null; setAsking(null) },
    leave: async () => { await signOutShopper(); setUser(null); setLines([]) },
    products, settings, loading, error, reload, lines: live, cartOpen, setCartOpen,
    add: (l) => setLines((c) => (c.some((x) => same(x, l)) ? c.map((x) => (same(x, l) ? { ...x, qty: x.qty + l.qty } : x)) : [...c, l])),
    setQty: (l, qty) => setLines((c) => (qty <= 0 ? c.filter((x) => !same(x, l)) : c.map((x) => (same(x, l) ? { ...x, qty } : x)))),
    clear: () => setLines([]),
    count: live.length, quick, setQuick,
    unconfirmed: live.some((l) => products.find((p) => p.id === l.productId)?.sample),
    unpriced: live.some((l) => products.find((p) => p.id === l.productId)?.price === null),
    subtotal: live.reduce((t, l) => t + (products.find((p) => p.id === l.productId)?.price ?? 0) * l.qty, 0),
  }
  return <C.Provider value={value}>{children}</C.Provider>
}
