import { createHmac } from 'node:crypto'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

/** Every reply: never cached, never guessed as another type. */
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } })

/** The same answer for "does not exist" and "not yours", so nothing can be learned by guessing. */
export const notFound = () => json({ error: 'Order not found.' }, 404)

export function db(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase keys are missing on the server.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/** Reads a JSON body. Only JSON, and only up to `max` bytes. Returns a Response when it cannot. */
export async function readJson<T>(req: Request, max = 16_384): Promise<T | Response> {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return json({ error: 'Send JSON.' }, 415)
  if (Number(req.headers.get('content-length') ?? 0) > max) return json({ error: 'That request is too large.' }, 413)
  const text = await req.text()
  if (text.length > max) return json({ error: 'That request is too large.' }, 413)
  try { return JSON.parse(text) as T } catch { return json({ error: 'That request could not be read.' }, 400) }
}

export type Claims = { aal?: string; amr?: { method: string; timestamp: number }[]; session_id?: string }
export type Caller = { user: User; claims: Claims }

/**
 * Who is calling. Supabase checks the pass (and that its session is still open), so it cannot be faked.
 * The claims are read from that same checked pass.
 */
export async function caller(sb: SupabaseClient, req: Request): Promise<Caller | null> {
  const pass = req.headers.get('authorization')?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/)?.[1]
  if (!pass || pass.length > 8000) return null
  const { data, error } = await sb.auth.getUser(pass)
  if (error || !data.user) return null
  let claims: Claims = {}
  try { claims = JSON.parse(Buffer.from(pass.split('.')[1], 'base64url').toString('utf8')) as Claims } catch { /* keep empty */ }
  return { user: data.user, claims }
}

/** Seconds since the caller last proved who they are (optionally with one method, such as 'totp'). */
export function secondsSince(c: Caller, method?: string): number {
  const times = (c.claims.amr ?? []).filter((a) => !method || a.method === method).map((a) => a.timestamp)
  return times.length ? Date.now() / 1000 - Math.max(...times) : Infinity
}

/** The caller's role, read from the locked admins table, but only for a session that passed MFA (aal2). */
export async function teamRole(sb: SupabaseClient, c: Caller): Promise<'owner' | 'staff' | null> {
  if (c.claims.aal !== 'aal2') return null
  const { data } = await sb.from('admins').select('role').eq('user_id', c.user.id).maybeSingle()
  return data?.role === 'owner' || data?.role === 'staff' ? data.role : null
}

/** A scrambled form of the visitor's address, for rate limits. The raw address is never stored. */
export function ipKey(req: Request): string {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const salt = process.env.RATE_LIMIT_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || 'local'
  return createHmac('sha256', salt).update(ip).digest('hex').slice(0, 32)
}

/** Counts one request in the database. Returns a 429 reply with Retry-After when the limit is reached. */
export async function limit(sb: SupabaseClient, bucket: string, max: number, windowSeconds: number): Promise<Response | null> {
  const { data, error } = await sb.rpc('hit_rate_limit', { p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds })
  if (error) { console.error('Rate limit check failed', error.code); return null }
  const wait = Number(data) || 0
  if (!wait) return null
  const words = wait < 90 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`
  return json({ error: `Too many tries. Wait ${words}, then try again.`, code: 'rate_limit' }, 429, { 'retry-after': String(wait) })
}

/** The live address: from settings, never from the request when SITE_URL is set. */
export const siteUrl = (req: Request) => (process.env.SITE_URL || new URL(req.url).origin).replace(/\/+$/, '')

export const hubtelAuth = () => 'Basic ' + Buffer.from(`${process.env.HUBTEL_API_ID}:${process.env.HUBTEL_API_KEY}`).toString('base64')

export const hubtelConfigured = () => !!(process.env.HUBTEL_API_ID && process.env.HUBTEL_API_KEY && process.env.HUBTEL_MERCHANT_ACCOUNT)
