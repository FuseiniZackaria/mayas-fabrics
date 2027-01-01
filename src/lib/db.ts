import { createClient, type Session } from '@supabase/supabase-js'
import type { LogEntry, Order, OrderInput, Product, Review, Settings, TeamMember, TeamRole, User } from './types'
import { defaultSettings, REPLACED, seedProducts } from './seed'
import type { Cost, Sale } from './figures'
import { priceOrder } from './pricing'
import { safeNext } from './safeNext'
import { mfaMessage, oneAtATime, tryEachFactor } from './mfa'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
/** Demo mode is for trying the site locally. A live build never falls into it by accident. */
const demoAllowed = import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEMO === 'true'

export const supabase = url && key
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true } })
  : null

/** Demo mode: no database yet, so everything is kept in this browser only. */
export const isDemo = !supabase && demoAllowed
/** Shown instead of the shop when a live build has no database keys. */
export const setupError = !supabase && !demoAllowed
  ? 'This shop is not connected to its database yet. The owner needs to add the Supabase keys in the hosting settings, then deploy again.'
  : ''
/** The switch for online payment. The server has the last word: see onlinePaymentReady. */
export const paymentsSwitchedOn = !!supabase && import.meta.env.VITE_PAYSTACK_ENABLED === 'true'

const read = <T,>(k: string, fallback: T): T => {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback } catch { return fallback }
}
const write = (k: string, v: unknown) => {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { throw new Error('This browser is out of space for demo photos. Connect Supabase to upload more.') }
}
const K = { products: 'mf.products.v6', orders: 'mf.orders', settings: 'mf.settings', admin: 'mf.demo-admin', reviews: 'mf.reviews', costs: 'mf.costs', user: 'mf.user', people: 'mf.people', favs: 'mf.favs.' }

function check<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}

async function token(): Promise<string> {
  return (await supabase!.auth.getSession()).data.session?.access_token ?? ''
}

/** Calls one of our /api functions with the signed-in person's pass. */
async function api<T>(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: T & { error?: string; code?: string; retryAfter?: number } }> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), authorization: `Bearer ${await token()}`, ...init.headers },
  }).catch(() => null)
  if (!res) return { ok: false, status: 0, body: { error: 'No connection. Check your internet and try again.' } as T & { error: string } }
  const body = await res.json().catch(() => ({}))
  const wait = Number(res.headers.get('retry-after')) || undefined
  if (res.status === 429 && !body.error) body.error = `Too many tries. Wait ${wait ? `${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}` : 'a few minutes'}, then try again.`
  return { ok: res.ok, status: res.status, body: { ...body, retryAfter: wait } }
}

/* ---------- shop ---------- */

/** Demo shops saved by an earlier version keep their changes and get the new products. */
const withNew = (old: Product[]) => [...old.filter((o) => !REPLACED.includes(o.slug)), ...seedProducts.filter((p) => !old.some((o) => o.id === p.id))]
export async function getProducts(): Promise<Product[]> {
  if (!supabase) return read(K.products, null) ?? withNew(read<Product[] | null>('mf.products.v5', null) ?? read<Product[]>('mf.products.v4', []))
  return check(await supabase.from('products').select('*').order('created_at', { ascending: false })) as Product[]
}

/** Ratings shoppers can see. The owner also gets the ones still waiting. */
export async function getReviews(all = false): Promise<Review[]> {
  if (!supabase) return read<Review[]>(K.reviews, [])
  let q = supabase.from('reviews').select('id,product_id,name,stars,comment,source,approved,created_at').order('created_at', { ascending: false }).limit(1000)
  if (!all) q = q.eq('approved', true)
  return check(await q) as Review[]
}

export async function addReview(r: Pick<Review, 'product_id' | 'name' | 'stars' | 'comment'>): Promise<void> {
  const mine = await getUser()
  if (!supabase) {
    if (read<Review[]>(K.reviews, []).some((x) => x.product_id === r.product_id && x.user_id === mine?.id && !x.source)) throw new Error('You have already rated this product. Thank you.')
    return write(K.reviews, [{ ...r, user_id: mine?.id, id: crypto.randomUUID(), approved: true, created_at: new Date().toISOString() }, ...read<Review[]>(K.reviews, [])])
  }
  const { error } = await supabase.from('reviews').insert(r)
  if (error) throw new Error(error.code === '23505' ? 'You have already rated this product. Thank you.' : 'Your rating could not be sent. Check your connection and try again.')
}

export async function getSettings(): Promise<Settings> {
  if (!supabase) return { ...defaultSettings, ...read<Partial<Settings>>(K.settings, {}) }
  const r = await supabase.from('settings').select('data').eq('id', 1).maybeSingle()
  return { ...defaultSettings, ...((r.data?.data as Partial<Settings>) ?? {}) }
}

/** Thrown when the shop's prices changed since the customer filled their cart. */
export class PriceChanged extends Error {
  constructor(public total: number) { super('The price changed since you added this to your cart.') }
}

/** True only when the switch is on and the server has everything it needs. Asks nothing while the switch is off. */
export async function onlinePaymentReady(): Promise<boolean> {
  if (!paymentsSwitchedOn) return false
  const r = await api<{ available?: boolean }>('/api/payments')
  return r.ok && r.body.available === true
}

/** For the owner: what is still missing before customers can pay online. Names of settings only. */
export interface PaymentStatus { available: boolean; enabled: boolean; mode: 'test' | 'live'; problems: string[]; unmatched: number }
export async function getPaymentStatus(): Promise<PaymentStatus | null> {
  if (!paymentsSwitchedOn) return null
  const r = await api<PaymentStatus>('/api/payments?full=1')
  return r.ok && Array.isArray(r.body.problems) ? r.body : null
}

/** The order was saved earlier but can no longer be used, so the next try needs a new one. */
export class OrderClosed extends Error {}

/** Goes back to Paystack for an order that is not paid yet. */
export async function payAgain(ref: string): Promise<string | null> {
  const r = await api<{ checkoutUrl?: string }>('/api/payment-start', { method: 'POST', body: JSON.stringify({ ref }) })
  if (!r.ok) throw new Error(r.body.error || 'The payment could not be started. Try again in a minute.')
  return r.body.checkoutUrl ?? null
}

/** Asks our server to ask Paystack about this order. The answer comes with the next getOrder. */
export async function checkPayment(ref: string): Promise<void> {
  await api('/api/payment-check', { method: 'POST', body: JSON.stringify({ ref }) })
}

export async function placeOrder(input: OrderInput): Promise<{ ref: string; checkoutUrl?: string }> {
  if (supabase) {
    const r = await api<{ ref: string; checkoutUrl?: string; total?: number }>('/api/checkout', { method: 'POST', body: JSON.stringify(input) })
    if (r.status === 409 && r.body.code === 'price_changed' && typeof r.body.total === 'number') throw new PriceChanged(r.body.total)
    if (r.body.code === 'pay_start' || r.body.code === 'order_closed') throw new OrderClosed(r.body.error)
    if (!r.ok) throw new Error(r.body.error || 'The order could not be sent. Check your connection and try again.')
    return r.body
  }
  const priced = priceOrder(input.items, await getProducts(), await getSettings(), input.fulfilment, input.area)
  const ref = `MF${Date.now().toString(36).toUpperCase()}`
  const { items: _, orderKey: _k, expectedTotal: _t, ...rest } = input
  const order: Order = { id: crypto.randomUUID(), ref, ...rest, ...priced, payment_status: 'unpaid', payment_note: '', status: 'new', created_at: new Date().toISOString(), user_id: (await getUser())?.id ?? null }
  write(K.orders, [order, ...read<Order[]>(K.orders, [])])
  return { ref }
}

/** An order, for its own customer or for the shop team. Anyone else gets "not found". */
export async function getOrder(ref: string): Promise<Order | null> {
  if (!supabase) return read<Order[]>(K.orders, []).find((o) => o.ref === ref) ?? null
  const r = await api<Order>(`/api/order?ref=${encodeURIComponent(ref)}`)
  return r.ok ? r.body : null
}

/* ---------- customer accounts ---------- */

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; identities?: { provider: string }[] | null; app_metadata?: { providers?: string[] } }
/** user_metadata is only used to show a name. It never decides what someone may do. */
const person = (u: AuthUser): User => ({
  id: u.id, email: u.email ?? '',
  name: String(u.user_metadata?.name || u.user_metadata?.full_name || u.email?.split('@')[0] || 'Customer').slice(0, 60),
  providers: u.app_metadata?.providers ?? u.identities?.map((i) => i.provider) ?? [],
})

export async function getUser(): Promise<User | null> {
  if (!supabase) return isDemo ? read<User | null>(K.user, null) : null
  const { data } = await supabase.auth.getSession()
  return data.session ? person(data.session.user) : null
}

/** Tells the shop when someone signs in or out, also from another tab. */
export function watchUser(tell: (u: User | null, event: string) => void) {
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((e, s) => {
    if (e === 'PASSWORD_RECOVERY') markRecovery()
    tell(s ? person(s.user) : null, e)
  })
  return () => data.subscription.unsubscribe()
}

/** Where email links and Google send people back to. Every address is built from this site, never typed in. */
export const callbackUrl = (next = '/account') => `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}`

/** A plain message for anything Supabase says during sign-in. Never shows its raw text. */
export class AuthProblem extends Error {
  constructor(message: string, public code = '', public wait = 0) { super(message) }
}
function problem(e: { message?: string; status?: number; code?: string } | null): AuthProblem {
  const code = e?.code ?? '', msg = e?.message ?? ''
  const secs = Number(msg.match(/after (\d+) seconds?/)?.[1]) || 0
  if (e?.status === 429 || /rate_limit|over_/.test(code) || secs)
    return new AuthProblem(secs ? `Too many tries. Wait ${secs} seconds, then try again.` : 'Too many tries. Wait a few minutes, then try again. If you forgot your password, you can reset it.', 'rate_limit', secs)
  if (/captcha/i.test(code + msg)) return new AuthProblem('The robot check did not pass. Tick it again, then try once more.', 'captcha')
  if (code === 'email_not_confirmed' || /not confirmed/i.test(msg)) return new AuthProblem('Please confirm your email address first. We can send the link again.', 'unconfirmed')
  if (code === 'weak_password') return new AuthProblem('Choose a stronger password. Longer is better.', 'weak_password')
  if (code === 'same_password') return new AuthProblem('Choose a password you have not used for this account before.', 'same_password')
  if (code === 'reauthentication_needed' || code === 'reauthentication_not_valid') return new AuthProblem('That code did not work. Ask for a new one.', 'reauth')
  if (code === 'insufficient_aal') return new AuthProblem('Enter the code from your authenticator app first.', 'aal')
  if (code === 'mfa_verification_failed' || code === 'mfa_challenge_expired') return new AuthProblem('That code did not work. Check the time on your phone and try the newest code.', 'mfa')
  const mfa = mfaMessage(code)
  if (mfa) return new AuthProblem(mfa, code)
  if (code === 'invalid_credentials') return new AuthProblem('That email and password do not match.', 'invalid')
  return new AuthProblem('Something went wrong. Try again in a minute.', code)
}

/**
 * Creates an account. Always ends with the same "check your email" result, whether or not the email is
 * already in use, so nobody can find out who has an account.
 */
export async function signUpShopper(name: string, email: string, password: string, captchaToken?: string, next = '/account'): Promise<User | null> {
  if (!supabase) {
    // Demo only: kept in this browser.
    const people = read<User[]>(K.people, [])
    const u = people.find((x) => x.email === email) ?? { id: crypto.randomUUID(), name, email }
    write(K.people, [...people.filter((x) => x.id !== u.id), u]); write(K.user, u)
    return u
  }
  const { error } = await supabase.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: callbackUrl(next), captchaToken } })
  if (error && !/already|exists|registered/i.test(error.code ?? error.message)) throw problem(error)
  return null
}

export async function signInShopper(email: string, password: string, captchaToken?: string): Promise<User> {
  if (!supabase) {
    const u = read<User[]>(K.people, []).find((x) => x.email === email)
    if (!u) throw new AuthProblem('That email and password do not match.', 'invalid')
    write(K.user, u)
    return u
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) throw problem(error)
  return person(data.user)
}

/** Sends the confirmation link again. Same answer whether or not the email has an account. */
export async function resendConfirmation(email: string, captchaToken?: string, next = '/account') {
  if (!supabase) return
  const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callbackUrl(next), captchaToken } })
  if (error && (error.status === 429 || /captcha|rate|after \d+ seconds/i.test(`${error.code} ${error.message}`))) throw problem(error)
}

export async function signInWithGoogle(next = '/account') {
  if (!supabase) throw new AuthProblem('Google sign-in works once the shop is connected to its database.')
  rememberNext(next)
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callbackUrl(next) } })
  if (error) throw problem(error)
}

/** Sends a reset link. Same answer whether or not the email has an account. */
export async function resetPassword(email: string, captchaToken?: string) {
  if (!supabase) return
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl('/account'), captchaToken })
  if (error && (error.status === 429 || /captcha|rate|after \d+ seconds/i.test(`${error.code} ${error.message}`))) throw problem(error)
}

/* A password reset is allowed only right after Supabase reports a real recovery link (PASSWORD_RECOVERY). */
const RECOVERY = 'mf.recovery'
export function markRecovery() { try { sessionStorage.setItem(RECOVERY, String(Date.now() + 15 * 60_000)) } catch { /* private window */ } }
export function inRecovery() { try { return Number(sessionStorage.getItem(RECOVERY)) > Date.now() } catch { return false } }
export function endRecovery() { try { sessionStorage.removeItem(RECOVERY) } catch { /* private window */ } }

const NEXT = 'mf.next'
export function rememberNext(next: string) { try { sessionStorage.setItem(NEXT, safeNext(next)) } catch { /* private window */ } }
export function takeNext(fallback?: string | null) {
  let saved: string | null = null
  try { saved = sessionStorage.getItem(NEXT); sessionStorage.removeItem(NEXT) } catch { /* private window */ }
  return safeNext(fallback ?? saved)
}

/** Why an email link or Google sign-in did not work, in plain words. */
export type LinkTrouble = 'expired' | 'other-browser' | 'cancelled' | 'failed'
export class LinkProblem extends Error { constructor(public kind: LinkTrouble) { super(kind) } }
const trouble = (code: string): LinkProblem =>
  new LinkProblem(/otp_expired|expired|invalid.*(token|otp)|already/i.test(code) ? 'expired'
    : /flow_state|code_verifier|pkce/i.test(code) ? 'other-browser'
    : /access_denied|cancel/i.test(code) ? 'cancelled' : 'failed')

let finishing: Promise<{ next: string; recovery: boolean }> | null = null
/** Finishes an email link or Google sign-in on /auth/callback. Runs once, even if the page renders twice. */
export function finishAuthRedirect(search: string, hash: string) {
  finishing ??= (async () => {
    if (!supabase) throw new LinkProblem('failed')
    const q = new URLSearchParams(search), h = new URLSearchParams(hash.replace(/^#/, ''))
    const err = q.get('error_code') || h.get('error_code') || q.get('error') || h.get('error')
    if (err) throw trouble(err)
    let recovery = false
    const { data: sub } = supabase.auth.onAuthStateChange((e) => { if (e === 'PASSWORD_RECOVERY') recovery = true })
    try {
      const code = q.get('code'), tokenHash = q.get('token_hash'), type = q.get('type')
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) throw trouble(error.code ?? error.message)
      } else if (tokenHash && type && ['signup', 'email', 'recovery', 'invite', 'email_change', 'magiclink'].includes(type)) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as 'email' })
        if (error) throw trouble(error.code ?? error.message)
        if (type === 'recovery') recovery = true
      } else if ((await supabase.auth.getSession()).data.session) {
        // Already signed in (for example the page was refreshed): carry on.
      } else throw new LinkProblem('failed')
    } finally { sub.subscription.unsubscribe() }
    if (recovery) markRecovery()
    return { next: takeNext(q.get('next')), recovery }
  })()
  return finishing
}

/** Supabase's assurance levels: aal2 means the authenticator code was entered in this session. */
export async function mfaLevel(): Promise<{ current: string; next: string; factors: { id: string; name: string }[] }> {
  if (!supabase) return { current: 'aal2', next: 'aal2', factors: [] }
  const [{ data: aal }, { data: f }] = await Promise.all([supabase.auth.mfa.getAuthenticatorAssuranceLevel(), supabase.auth.mfa.listFactors()])
  const factors = (f?.totp ?? []).filter((x) => x.status === 'verified').map((x) => ({ id: x.id, name: x.friendly_name ?? 'Authenticator app' }))
  return { current: aal?.currentLevel ?? 'aal1', next: aal?.nextLevel ?? 'aal1', factors }
}

/** Checks a 6-digit code and lifts this session to aal2. */
export async function verifyMfa(factorId: string, code: string) {
  if (!supabase) return
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') })
  if (error) throw problem(error)
}

/** Checks a 6-digit code against every authenticator on the account, so a backup works too. */
export async function verifyAnyMfa(code: string) {
  if (!supabase) return
  const { mfa } = supabase.auth
  const { data, error } = await mfa.listFactors()
  if (error) throw problem(error)
  const ids = data.totp.filter((x) => x.status === 'verified').map((x) => x.id)
  const failed = await tryEachFactor(ids, async (factorId) => (await mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') })).error)
  if (failed) throw problem(failed)
}

/** Starts adding an authenticator app. Returns the QR code (an SVG image) and the key to type in by hand. */
export const startMfaSetup = oneAtATime(async (name: string): Promise<{ id: string; qr: string; secret: string }> => {
  if (!supabase) throw new Error('Not available in demo mode.')
  // Clear half-finished attempts first, so the name can be used again.
  const { data: f } = await supabase.auth.mfa.listFactors()
  for (const x of f?.all ?? []) if (x.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: x.id })
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `${name} ${new Date().toISOString().slice(0, 16)}` })
  if (error || !data) throw problem(error)
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
})

export async function removeMfa(factorId: string) {
  if (!supabase) return
  const { error } = await supabase.auth.mfa.unenroll({ factorId })
  if (error) throw problem(error)
}

/** A new password after a reset link. Other devices are signed out afterwards. */
export async function finishPasswordReset(password: string) {
  if (!supabase) return
  if (!inRecovery()) throw new AuthProblem('This reset link has ended. Ask for a new one.', 'expired')
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw problem(error)
  endRecovery()
  await supabase.auth.signOut({ scope: 'others' })
}

/** Proves the person knows their current password (gives a fresh sign-in), then changes it. */
export async function changePassword(email: string, current: string, next: string, captchaToken?: string) {
  if (!supabase) return
  const check = await supabase.auth.signInWithPassword({ email, password: current, options: { captchaToken } })
  if (check.error) throw check.error.code === 'invalid_credentials' ? new AuthProblem('Your current password is not right.', 'invalid') : problem(check.error)
  const { error } = await supabase.auth.updateUser({ password: next, current_password: current })
  if (error) throw problem(error)
  await supabase.auth.signOut({ scope: 'others' })
}

/** For accounts made with Google, which have no password yet: Supabase emails a code first. */
export async function sendSecurityCode() {
  if (!supabase) return
  const { error } = await supabase.auth.reauthenticate()
  if (error) throw problem(error)
}
export async function setPasswordWithCode(code: string, password: string) {
  if (!supabase) return
  const { error } = await supabase.auth.updateUser({ password, nonce: code.trim() })
  if (error) throw problem(error)
  await supabase.auth.signOut({ scope: 'others' })
}

/** Checks the current password again (a fresh sign-in), before a sensitive change. */
export async function confirmPassword(email: string, password: string, captchaToken?: string) {
  if (!supabase) return
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) throw error.code === 'invalid_credentials' ? new AuthProblem('That password is not right.', 'invalid') : problem(error)
}

/** Seconds since this person last proved who they are (password, Google or code). */
export async function secondsSinceSignIn(): Promise<number> {
  if (!supabase) return 0
  const s: Session | null = (await supabase.auth.getSession()).data.session
  try {
    const claims = JSON.parse(atob(s!.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { timestamp: number }[] }
    const last = Math.max(...(claims.amr ?? []).map((a) => a.timestamp))
    return Math.max(0, Date.now() / 1000 - last)
  } catch { return Infinity }
}

export async function changeName(name: string) {
  if (!supabase) { const u = read<User | null>(K.user, null); if (u) write(K.user, { ...u, name }); return }
  const { error } = await supabase.auth.updateUser({ data: { name } })
  if (error) throw problem(error)
}

export async function changeEmail(email: string) {
  if (!supabase) return
  const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: callbackUrl('/account') })
  if (error) throw problem(error)
}

/** Signs out of this device only. */
export async function signOutShopper() {
  if (!supabase) return write(K.user, null)
  await supabase.auth.signOut({ scope: 'local' })
}

/** Signs out of every device and browser. */
export async function signOutEverywhere() {
  if (!supabase) return write(K.user, null)
  const { error } = await supabase.auth.signOut({ scope: 'global' })
  if (error) await supabase.auth.signOut({ scope: 'local' })
}

/** Deletes the login and favourites. Orders stay for the shop's records, without the link to the account. */
export async function deleteMyAccount() {
  if (!supabase) { write(K.user, null); return }
  const r = await api<{ ok: boolean }>('/api/account-delete', { method: 'POST', body: '{}' })
  if (!r.ok) throw new Error(r.body.error || 'Your account could not be deleted. Try again.')
  await supabase.auth.signOut({ scope: 'local' })
}

export async function getFavs(u: User): Promise<string[]> {
  if (!supabase) return read<string[]>(K.favs + u.id, [])
  const rows = check(await supabase.from('favourites').select('product_id').eq('user_id', u.id).order('created_at', { ascending: false })) as { product_id: string }[]
  return rows.map((r) => r.product_id)
}

export async function saveFav(u: User, id: string, on: boolean): Promise<void> {
  if (!supabase) { const l = read<string[]>(K.favs + u.id, []).filter((x) => x !== id); return write(K.favs + u.id, on ? [id, ...l] : l) }
  const { error } = on ? await supabase.from('favourites').upsert({ user_id: u.id, product_id: id }, { ignoreDuplicates: true }) : await supabase.from('favourites').delete().eq('user_id', u.id).eq('product_id', id)
  if (error) throw new Error(error.message)
}

export async function getMyOrders(u: User): Promise<Order[]> {
  if (!supabase) return read<Order[]>(K.orders, []).filter((o) => o.user_id === u.id)
  return check(await supabase.from('orders').select('id,ref,items,total,status,payment_status,created_at').eq('user_id', u.id).order('created_at', { ascending: false }).limit(50)) as Order[]
}

/* ---------- shop team ---------- */

/** The caller's own role, read from the locked admins table. Works before the authenticator code. */
export async function myRole(): Promise<TeamRole | null> {
  if (!supabase) return read(K.admin, false) ? 'owner' : null
  const { data } = await supabase.auth.getSession()
  if (!data.session) return null
  const r = await supabase.rpc('my_role')
  return r.data === 'owner' || r.data === 'staff' ? r.data : null
}

/** Shop manager sign-in: password first. The authenticator code comes next. */
export async function signIn(email: string, password: string, captchaToken?: string): Promise<TeamRole> {
  if (!supabase) { write(K.admin, true); return 'owner' }
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) throw problem(error)
  const role = await myRole()
  if (!role) { await supabase.auth.signOut({ scope: 'local' }); throw new AuthProblem('That email and password do not match a shop team account.', 'invalid') }
  return role
}

export async function signOut() {
  if (!supabase) return write(K.admin, false)
  await supabase.auth.signOut({ scope: 'local' })
}

export async function saveProduct(p: Product): Promise<void> {
  if (!supabase) {
    const all = await getProducts()
    if (all.some((x) => x.slug === p.slug && x.id !== p.id)) throw new Error('Another product already uses this name.')
    return write(K.products, all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? p : x)) : [p, ...all])
  }
  // Row rules decide. If nothing was saved, this account is not allowed to change products.
  const { data, error } = await supabase.from('products').upsert(p).select('id')
  if (error) throw new Error(error.code === '23505' ? 'Another product already uses this name.' : error.code === '42501' ? 'Only the owner can change products.' : error.message)
  if (!data?.length) throw new Error('Only the owner can change products.')
}

export async function deleteProduct(id: string) {
  if (!supabase) return write(K.products, (await getProducts()).filter((p) => p.id !== id))
  const rows = check(await supabase.from('products').delete().eq('id', id).select('id'))
  if (!rows.length) throw new Error('Only the owner can delete products.')
}

/** The owner types in a rating that a customer gave in person or in a message. */
export async function addShopReview(r: Pick<Review, 'product_id' | 'name' | 'stars' | 'comment'> & { source: string }): Promise<void> {
  if (!supabase) return write(K.reviews, [{ ...r, id: crypto.randomUUID(), approved: true, created_at: new Date().toISOString() }, ...read<Review[]>(K.reviews, [])])
  const { error } = await supabase.from('reviews').insert({ ...r, approved: true })
  if (error) throw new Error(error.message)
}

export async function approveReview(id: string): Promise<void> {
  if (!supabase) return write(K.reviews, read<Review[]>(K.reviews, []).map((r) => (r.id === id ? { ...r, approved: true } : r)))
  check(await supabase.from('reviews').update({ approved: true }).eq('id', id).select('id'))
}

export async function deleteReview(id: string): Promise<void> {
  if (!supabase) return write(K.reviews, read<Review[]>(K.reviews, []).filter((r) => r.id !== id))
  check(await supabase.from('reviews').delete().eq('id', id).select('id'))
}

export async function getOrders(): Promise<Order[]> {
  if (!supabase) return read<Order[]>(K.orders, [])
  return check(await supabase.from('orders').select('id,ref,customer_name,phone,fulfilment,area,address,note,items,subtotal,delivery_fee,total,payment_method,payment_status,payment_note,status,created_at,needs_attention,hold_until,hold_ended_at').order('created_at', { ascending: false }).limit(300)) as Order[]
}

/** Cost prices, owner only. null means this database has no costs table yet (migration 0007 was not run). */
export async function getCosts(): Promise<Cost[] | null> {
  if (!supabase) return read<Cost[]>(K.costs, [])
  const all: Cost[] = [], size = 500
  for (;;) {
    const r = await supabase.from('product_costs').select('product_id,since,cost').order('product_id').order('since').range(all.length, all.length + size - 1)
    if (r.error && ['PGRST205', '42P01'].includes(r.error.code)) return null
    const page = check(r) as Cost[]
    all.push(...page)
    if (page.length < size) return all
  }
}

/** Sets a product's cost from today on. Older sales keep the cost they had. */
export async function saveCost(product_id: string, cost: number | null) {
  const row: Cost = { product_id, since: new Date().toISOString().slice(0, 10), cost }
  if (!supabase) return write(K.costs, [...read<Cost[]>(K.costs, []).filter((c) => c.product_id !== product_id || c.since !== row.since), row])
  const { error } = await supabase.from('product_costs').upsert(row)
  if (error) throw new Error(error.code === '42501' ? 'Only the owner can change costs.' : 'The cost could not be saved. Try again.')
}

/** Every order placed between two dates, for the dashboard's figures. Read in pages, so a busy month is never cut short. */
export async function getSales(from: string, to: string): Promise<Sale[]> {
  if (!supabase) return read<Order[]>(K.orders, []).filter((o) => o.created_at >= from && o.created_at < to)
  const all: Sale[] = [], size = 500
  for (;;) {
    const page = check(await supabase.from('orders').select('id,items,total,payment_status,status,created_at,hold_ended_at')
      .gte('created_at', from).lt('created_at', to).order('created_at').order('id').range(all.length, all.length + size - 1)) as Sale[]
    all.push(...page)
    if (page.length < size) return all
  }
}

/** Order changes go through a checked database function: staff move deliveries on, only the owner cancels or marks paid. */
export async function updateOrder(id: string, patch: Partial<Pick<Order, 'status' | 'payment_status'>>) {
  if (!supabase) {
    const orders = await getOrders()
    const before = orders.find((o) => o.id === id)!
    const after = { ...before, ...patch }
    // Count stock down when an order is confirmed, and put it back if it is cancelled.
    const held = (o: Order) => o.status !== 'cancelled' && (o.status !== 'new' || o.payment_status === 'paid')
    const dir = Number(held(before)) - Number(held(after))
    if (dir) write(K.products, (await getProducts()).map((p) => {
      const n = before.items.filter((i) => i.product_id === p.id).reduce((t, i) => t + i.qty, 0)
      return p.stock === null || !n ? p : { ...p, stock: Math.max(0, p.stock + dir * n) }
    }))
    return write(K.orders, orders.map((o) => (o.id === id ? after : o)))
  }
  const { error } = await supabase.rpc('set_order_status', { p_order: id, p_status: patch.status ?? null, p_payment: patch.payment_status ?? null })
  if (error) throw new Error(error.code === 'P0001' || error.code === '42501' ? error.message : 'The order could not be changed. Try again.')
}

/** The owner has looked into a "Needs checking" order. */
export async function clearAttention(id: string) {
  if (!supabase) return write(K.orders, (await getOrders()).map((o) => (o.id === id ? { ...o, needs_attention: '' } : o)))
  const { error } = await supabase.rpc('clear_attention', { p_order: id })
  if (error) throw new Error(error.code === '42501' ? 'Only the owner can do this.' : 'The order could not be changed. Try again.')
}

export async function saveSettings(s: Settings) {
  if (!supabase) return write(K.settings, s)
  const rows = check(await supabase.from('settings').upsert({ id: 1, data: s }).select('id'))
  if (!rows.length) throw new Error('Only the owner can change shop details.')
}

export async function getTeam(): Promise<TeamMember[]> {
  if (!supabase) return [{ user_id: 'demo', email: 'demo@example.com', role: 'owner', added_at: new Date().toISOString() }]
  const r = await api<{ team: TeamMember[] }>('/api/staff')
  if (!r.ok) throw new Error(r.body.error || 'The team list could not load.')
  return r.body.team
}

export async function addStaff(email: string): Promise<string> {
  if (!supabase) throw new Error('Staff accounts work once the shop is connected to its database.')
  const r = await api<{ message: string }>('/api/staff', { method: 'POST', body: JSON.stringify({ email }) })
  if (!r.ok) throw new AuthProblem(r.body.error || 'That person could not be added.', r.body.code ?? '')
  return r.body.message
}

export async function removeStaff(userId: string): Promise<void> {
  if (!supabase) return
  const r = await api<{ ok: boolean }>('/api/staff', { method: 'DELETE', body: JSON.stringify({ userId }) })
  if (!r.ok) throw new AuthProblem(r.body.error || 'That person could not be removed.', r.body.code ?? '')
}

export async function getActivity(): Promise<LogEntry[]> {
  if (!supabase) return []
  return check(await supabase.from('activity_log').select('*').order('at', { ascending: false }).limit(300)) as LogEntry[]
}

/** Shrinks a photo, and lifts dark ones, before it is uploaded. */
export async function preparePhoto(file: File, brighten: boolean): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${file.name} is not a photo this browser can open. Use a JPG or PNG.`) })
  const max = isDemo ? 800 : 1400
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
  const g = cv.getContext('2d')!
  g.drawImage(bmp, 0, 0, cv.width, cv.height)
  if (brighten) {
    const d = g.getImageData(0, 0, cv.width, cv.height), a = d.data
    let sum = 0
    for (let i = 0; i < a.length; i += 16) sum += 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]
    const mean = sum / (a.length / 16) / 255
    // Aim for a mid-bright photo, but never push so far that black fabric turns grey.
    const gamma = Math.min(1, Math.max(0.62, Math.log(0.56) / Math.log(Math.max(0.05, Math.min(0.95, mean)))))
    const lut = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * Math.pow(i / 255, gamma))
    for (let i = 0; i < a.length; i += 4) { a[i] = lut[a[i]]; a[i + 1] = lut[a[i + 1]]; a[i + 2] = lut[a[i + 2]] }
    g.putImageData(d, 0, 0)
  }
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('The photo could not be prepared.'))), 'image/jpeg', 0.84))
}

export async function uploadPhoto(file: File, brighten: boolean): Promise<string> {
  const blob = await preparePhoto(file, brighten)
  if (!supabase) return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(blob) })
  const path = `${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from('products').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw new Error(error.message)
  return supabase.storage.from('products').getPublicUrl(path).data.publicUrl
}
