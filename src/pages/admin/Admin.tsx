import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useCaptcha } from '../../components/auth/Captcha'
import { PasswordField, Problem } from '../../components/auth/parts'
import { getOrders, isDemo, mfaLevel, myRole, signIn, signOut, startMfaSetup, supabase, verifyAnyMfa, verifyMfa, type AuthProblem } from '../../lib/db'
import type { Order, TeamRole } from '../../lib/types'
import { Icon, icons } from './board'
import Overview from './Overview'
import Products from './Products'
import ProductForm from './ProductForm'
import Orders from './Orders'
import ReviewList from './ReviewList'
import ShopDetails from './ShopDetails'
import Staff from './Staff'
import Activity from './Activity'
import Security from './Security'

/** The signed-in team member's role. Screens use it to hide what they cannot do; the database enforces it. */
const RoleCtx = createContext<TeamRole>('staff')
export const useRole = () => useContext(RoleCtx)

const IDLE = 30 * 60_000, WARN = 60_000
const ACTIVE = 'mf.admin.active', OUT = 'mf.admin.signedout'

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-mist p-2 sm:p-5">
      {/* Narrow padding on small phones: the robot check is at least 300px wide. */}
      <div className="w-full max-w-md rounded-md bg-white p-4 sm:p-8">
        <img src="/images/logo.webp" alt="Maya's Fabrics" className="h-24" />
        <h1 className="mt-5 text-3xl">{title}</h1>
        <div className="mt-6">{children}</div>
        <Link to="/" className="link mt-6 inline-block">Back to the shop</Link>
      </div>
    </main>
  )
}

function SignIn({ done, note }: { done: () => void; note: string }) {
  const captcha = useCaptcha()
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try { await signIn(String(f.get('email') ?? '').trim().toLowerCase(), String(f.get('password') ?? ''), captcha.token || undefined); done() }
    catch (x) { setError((x as AuthProblem).message) }
    captcha.reset(); setBusy(false)
  }
  return (
    <Card title="Shop manager">
      {note && <p role="status" className="mb-5 rounded-md bg-gold/40 px-4 py-3">{note}</p>}
      <form onSubmit={submit} className="space-y-4">
        {isDemo ? <p>Demo mode. No password is needed because nothing here is live yet. Changes stay in this browser.</p> : (
          <>
            <label className="block"><span className="label">Email</span><input name="email" type="email" required autoComplete="username" className="field" /></label>
            <PasswordField name="password" label="Password" autoComplete="current-password" />
            {captcha.widget}
          </>
        )}
        <Problem>{error}</Problem>
        <button disabled={busy || !captcha.ready} className="btn-main w-full">{isDemo ? 'Open the demo' : busy ? 'Signing in…' : 'Next'}</button>
      </form>
    </Card>
  )
}

/** Six digits from the authenticator app. */
export function CodeBox({ onCode, label = 'Continue', busy }: { onCode: (c: string) => void; label?: string; busy?: boolean }) {
  const [code, setCode] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); onCode(code) }} className="space-y-4">
      <label className="block"><span className="label">6-digit code from your authenticator app</span>
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={7} className="field text-2xl tracking-[.3em]" autoFocus /></label>
      <button disabled={busy} className="btn-main w-full">{busy ? 'Checking…' : label}</button>
    </form>
  )
}

function MfaCode({ done, cancel }: { done: () => void; cancel: () => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const send = async (code: string) => {
    setBusy(true); setError('')
    try { await verifyAnyMfa(code); done() } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  return (
    <Card title="Enter your code">
      <p className="mb-5">Open your authenticator app and type the 6-digit code for Maya’s Fabrics.</p>
      <CodeBox onCode={send} busy={busy} />
      <div className="mt-4"><Problem>{error}</Problem></div>
      <p className="mt-5 text-sm text-soft">Lost your phone? Use your backup authenticator. If you have none, the project owner can help in the Supabase dashboard (see docs/SECURITY.md).</p>
      <button type="button" onClick={cancel} className="link mt-3">Sign out</button>
    </Card>
  )
}

/** First visit: link an authenticator app with a QR code, or by typing the key. Works before the database requires MFA. */
export function MfaSetup({ done, cancel, title = 'Set up your authenticator app' }: { done: () => void; cancel?: () => void; title?: string }) {
  const [f, setF] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { startMfaSetup('Authenticator').then(setF, (x) => setError((x as Error).message)) }, [])
  const send = async (code: string) => {
    if (!f) return
    setBusy(true); setError('')
    try { await verifyMfa(f.id, code); done() } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  return (
    <Card title={title}>
      <ol className="mb-5 list-decimal space-y-2 pl-5">
        <li>Install an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 2FAS.</li>
        <li>In the app, add an account and scan this code.</li>
        <li>Type the 6-digit code the app shows.</li>
      </ol>
      {f ? (
        <>
          <img src={f.qr} alt="QR code to scan with your authenticator app" width={200} height={200} className="mx-auto h-48 w-48 rounded-md border border-line bg-white p-2" />
          <details className="mt-3 text-sm"><summary className="font-semibold text-navy">Cannot scan? Type this key instead</summary>
            <p className="mt-2 font-mono text-base break-all select-all">{f.secret.match(/.{1,4}/g)?.join(' ')}</p></details>
          <div className="mt-5"><CodeBox onCode={send} busy={busy} label="Finish setup" /></div>
        </>
      ) : !error && <p role="status">Preparing…</p>}
      <div className="mt-4"><Problem>{error}</Problem></div>
      {cancel && <button type="button" onClick={cancel} className="link mt-3">Sign out</button>}
    </Card>
  )
}

/** Signs out after 30 minutes without activity, with a warning 1 minute before. All open tabs stay in step. */
function useIdle(onTimeout: () => void) {
  const [left, setLeft] = useState<number | null>(null)
  const lastWrite = useRef(0)
  const touch = useCallback(() => {
    const now = Date.now()
    if (now - lastWrite.current < 10_000) return
    lastWrite.current = now
    try { localStorage.setItem(ACTIVE, String(now)) } catch { /* private window */ }
  }, [])
  useEffect(() => {
    lastWrite.current = 0; touch()
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'] as const
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const onStorage = (e: StorageEvent) => { if (e.key === OUT && e.newValue) onTimeout() }
    window.addEventListener('storage', onStorage)
    const t = setInterval(() => {
      const last = Number(localStorage.getItem(ACTIVE)) || Date.now()
      const gone = Date.now() - last
      if (gone >= IDLE) { try { localStorage.setItem(OUT, String(Date.now())) } catch { /* private window */ } onTimeout() }
      else setLeft(gone >= IDLE - WARN ? Math.ceil((IDLE - gone) / 1000) : null)
    }, 1000)
    return () => { events.forEach((e) => window.removeEventListener(e, touch)); window.removeEventListener('storage', onStorage); clearInterval(t) }
  }, [touch, onTimeout])
  const stay = () => { lastWrite.current = 0; touch(); setLeft(null) }
  return { left, stay }
}

export default function Admin() {
  const [step, setStep] = useState<'loading' | 'signin' | 'setup' | 'code' | 'ready'>('loading')
  const [role, setRole] = useState<TeamRole>('staff'), [note, setNote] = useState('')
  const [orders, setOrders] = useState<Order[]>([])
  const [ordersError, setOrdersError] = useState(''), [updated, setUpdated] = useState<Date | null>(null)
  const go = useNavigate()

  /** Role first (works before MFA), then the authenticator step. No admin data loads until both pass. */
  const decide = useCallback(async () => {
    const r = await myRole().catch(() => null)
    if (!r) { if (supabase && (await supabase.auth.getSession()).data.session) await signOut(); return setStep('signin') }
    setRole(r)
    if (isDemo) return setStep('ready')
    const m = await mfaLevel()
    if (m.current === 'aal2') return setStep('ready')
    if (m.factors.length) return setStep('code')
    setStep('setup')
  }, [])
  useEffect(() => { void decide() }, [decide])

  const leave = useCallback(async (why = '') => {
    await signOut(); setOrders([]); setNote(why); setStep('signin'); go('/admin')
  }, [go])
  const timeout = useCallback(() => { void leave('You were signed out after 30 minutes without activity.') }, [leave])

  const loadOrders = useCallback(async () => {
    try { setOrders(await getOrders()); setUpdated(new Date()); setOrdersError('') } catch { setOrdersError('Orders could not load. Check your connection. We will keep trying.') }
  }, [])
  useEffect(() => {
    if (step !== 'ready') return
    void loadOrders()
    const t = setInterval(loadOrders, 30000)
    return () => clearInterval(t)
  }, [step, loadOrders])
  // Signing out in another tab signs this one out too.
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT') { setOrders([]); setStep('signin') } })
    return () => data.subscription.unsubscribe()
  }, [])
  const fresh = orders.filter((o) => o.status === 'new' && o.payment_status !== 'failed').length
  const attention = orders.filter((o) => o.needs_attention).length
  useEffect(() => { document.title = `${fresh ? `(${fresh}) ` : ''}Shop manager | Maya's Fabrics` }, [fresh])

  if (step === 'loading') return <p className="p-10" role="status">Opening the shop manager…</p>
  if (step === 'signin') return <SignIn note={note} done={() => { setNote(''); void decide() }} />
  if (step === 'setup') return <MfaSetup done={() => setStep('ready')} cancel={() => void leave()} />
  if (step === 'code') return <MfaCode done={() => setStep('ready')} cancel={() => void leave()} />
  return <Shell role={role} fresh={fresh} attention={attention} orders={orders} ordersError={ordersError} updated={updated} loadOrders={loadOrders} leave={leave} timeout={timeout} />
}

function Shell({ role, fresh, attention, orders, ordersError, updated, loadOrders, leave, timeout }: {
  role: TeamRole; fresh: number; attention: number; orders: Order[]; ordersError: string; updated: Date | null
  loadOrders: () => Promise<void>; leave: () => Promise<void>; timeout: () => void
}) {
  const idle = useIdle(timeout)
  const owner = role === 'owner'
  // These pages sit straight on the navy board. The others get one white sheet.
  const board = /^\/admin(\/|\/orders\/?|\/products\/?|\/ratings\/?|\/details\/?)?$/.test(useLocation().pathname)
  const tab = ({ isActive }: { isActive: boolean }) => `flex items-center gap-3 rounded-md px-4 py-3 font-semibold whitespace-nowrap ${isActive ? 'bg-white text-navy' : 'text-white hover:bg-white/10'}`
  return (
    <RoleCtx.Provider value={role}>
      <div className="min-h-dvh bg-navy lg:grid lg:grid-cols-[240px_1fr]">
        <aside className="bg-board text-white lg:sticky lg:top-0 lg:h-dvh">
          <div className="kente" />
          <nav aria-label="Shop manager" className="flex items-center gap-2 overflow-x-auto p-3 lg:h-[calc(100%-8px)] lg:flex-col lg:items-stretch lg:p-5">
            <img src="/images/logo-light.webp" alt="Maya's Fabrics" className="mb-2 hidden h-24 self-start object-contain lg:block" />
            <p className="mb-4 hidden px-4 text-sm text-white/70 lg:block">Signed in as {owner ? 'owner' : 'staff'}</p>
            {owner && <NavLink to="/admin" end className={tab}><Icon d={icons.dash} />Dashboard</NavLink>}
            <NavLink to="/admin/orders" className={tab}><Icon d={icons.orders} />Orders {(fresh > 0 || attention > 0) && <span className="ml-auto rounded-full bg-orange px-2 text-sm text-navy" aria-label={`${fresh} new${attention ? `, ${attention} need attention` : ''}`}>{fresh + attention}</span>}</NavLink>
            <NavLink to="/admin/products" className={tab}><Icon d={icons.products} />Products</NavLink>
            {owner && <NavLink to="/admin/ratings" className={tab}><Icon d={icons.ratings} />Ratings</NavLink>}
            {owner && <NavLink to="/admin/details" className={tab}><Icon d={icons.shop} />Shop details</NavLink>}
            {owner && <NavLink to="/admin/staff" className={tab}><Icon d={icons.staff} />Staff</NavLink>}
            {owner && <NavLink to="/admin/activity" className={tab}><Icon d={icons.activity} />Activity</NavLink>}
            <NavLink to="/admin/security" className={tab}><Icon d={icons.security} />Your security</NavLink>
            <a href="/" target="_blank" rel="noreferrer" className="px-4 py-3 whitespace-nowrap underline underline-offset-4 lg:mt-auto">View shop</a>
            <button onClick={() => void leave()} className="px-4 py-3 text-left whitespace-nowrap underline underline-offset-4">Sign out</button>
          </nav>
        </aside>
        <main className="min-w-0 p-3 sm:p-5">
          {isDemo && <p className="mb-3 rounded-md bg-gold px-4 py-3 text-navy">Demo mode: changes are saved in this browser only. Connect Supabase to make them live.</p>}
          <div className={board ? '' : 'rounded-md bg-white p-4 sm:p-8'}>
          <Routes>
            <Route index element={owner ? <Overview orders={orders} ordersError={ordersError} /> : <Navigate to="/admin/orders" replace />} />
            <Route path="products" element={<Products />} />
            <Route path="products/:id" element={owner ? <ProductForm /> : <Navigate to="/admin/products" replace />} />
            <Route path="orders" element={<Orders orders={orders} error={ordersError} updated={updated} reload={loadOrders} />} />
            <Route path="security" element={<Security />} />
            {owner && <Route path="ratings" element={<ReviewList />} />}
            {owner && <Route path="details" element={<ShopDetails />} />}
            {owner && <Route path="staff" element={<Staff />} />}
            {owner && <Route path="activity" element={<Activity />} />}
            <Route path="*" element={<Navigate to="/admin/orders" replace />} />
          </Routes>
          </div>
        </main>
      </div>
      {idle.left !== null && (
        <div role="alertdialog" aria-labelledby="idle-title" aria-describedby="idle-text" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-line">
          <h2 id="idle-title" className="text-2xl">Still there?</h2>
          <p id="idle-text" className="mt-2">For safety, you will be signed out in {idle.left} seconds.</p>
          <button onClick={idle.stay} className="btn-main mt-4" autoFocus>Stay signed in</button>
        </div>
      )}
    </RoleCtx.Provider>
  )
}
