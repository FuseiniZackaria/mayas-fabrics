import { createHmac, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import pg from 'pg'
import { onlyLocal } from './only-local.ts'

/**
 * A small stand-in for Supabase's web address, for local work and tests. It speaks the same language to the site, and
 * runs every request in the real database as the real role (anon, authenticated or service_role), so our grants and row
 * rules decide, exactly as they do live. It does not copy Supabase's own sign-in protections, emails or limits.
 */

const SECRET = 'local-only-signing-key'
const b64 = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
const mac = (s: string) => createHmac('sha256', SECRET).update(s).digest('base64url')
export const sign = (claims: object) => { const s = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`; return `${s}.${mac(s)}` }
type Claims = { sub?: string; role: string; aal?: string; session_id?: string; exp?: number; amr?: { method: string; timestamp: number }[] }
function read(token: string): Claims | null {
  const [h, p, s] = token.split('.')
  if (!s || mac(`${h}.${p}`) !== s) return null
  const c = JSON.parse(Buffer.from(p, 'base64url').toString()) as Claims
  return c.exp && c.exp < Date.now() / 1000 ? null : c
}
const hash = (pw: string) => scryptSync(pw, 'local', 32).toString('hex')

const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
/** The 6-digit code an authenticator app would show */
export function totp(secret: string, at = Date.now()): string {
  let bits = ''
  for (const c of secret) bits += A32.indexOf(c).toString(2).padStart(5, '0')
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2))), msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(Math.floor(at / 30000)))
  const h = createHmac('sha1', key).update(msg).digest(), o = h[19] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0')
}

const ident = (s: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error('Bad name'), { code: '42703' }); return `"${s}"` }

export type Person = { email: string; password: string; name: string; role?: 'owner' | 'staff'; confirmed?: boolean }

export async function startSupabase(connectionString: string, port = 0, easyCode = '') {
  onlyLocal()
  const pool = new pg.Pool({ connectionString, max: 20 })
  pool.on('error', () => {})
  const anonKey = sign({ role: 'anon' }), serviceKey = sign({ role: 'service_role' })
  const sessions = new Map<string, { user: string; refresh: string; aal: string; amr: { method: string; timestamp: number }[] }>()
  const factors = new Map<string, { id: string; user: string; secret: string; status: string; friendly_name: string }>()

  const userJson = async (id: string) => {
    const u = (await pool.query('select * from auth.users where id = $1', [id])).rows[0]
    return u && {
      id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, user_metadata: u.raw_user_meta_data,
      app_metadata: { provider: 'email', providers: ['email'] }, identities: [{ provider: 'email' }], created_at: u.created_at,
      factors: [...factors.values()].filter((f) => f.user === id).map((f) => ({ id: f.id, factor_type: 'totp', status: f.status, friendly_name: f.friendly_name })),
    }
  }
  const session = async (sid: string) => {
    const s = sessions.get(sid)!, exp = Math.floor(Date.now() / 1000) + 3600
    return { access_token: sign({ sub: s.user, role: 'authenticated', aal: s.aal, amr: s.amr, session_id: sid, exp }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: s.refresh, user: await userJson(s.user) }
  }
  const open = (user: string) => { const id = randomUUID(); sessions.set(id, { user, refresh: randomUUID(), aal: 'aal1', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] }); return session(id) }
  const addUser = async (p: Person) => {
    const id = (await pool.query('insert into auth.users (email, encrypted_password, raw_user_meta_data, email_confirmed_at) values ($1,$2,$3,$4) returning id',
      [p.email, hash(p.password), { name: p.name }, p.confirmed === false ? null : new Date()])).rows[0].id as string
    if (p.role) await pool.query('insert into public.admins (user_id, role) values ($1,$2)', [id, p.role])
    return id
  }
  const addFactor = (user: string, secret = 'JBSWY3DPEHPK3PXP', status = 'verified', friendly_name = 'Phone') => { const f = { id: randomUUID(), user, secret, status, friendly_name }; factors.set(f.id, f); return f }

  type Out = { status: number; body?: unknown; headers?: Record<string, string> }
  const fail = (status: number, code: string, message: string): Out => ({ status, body: { code, error_code: code, message, msg: message } })

  async function auth(path: string, q: URLSearchParams, method: string, body: Record<string, unknown>, c: Claims | null): Promise<Out> {
    if (path === '/token') {
      if (q.get('grant_type') === 'refresh_token') {
        const sid = [...sessions].find(([, s]) => s.refresh === body.refresh_token)?.[0]
        return sid ? { status: 200, body: await session(sid) } : fail(400, 'refresh_token_not_found', 'Invalid Refresh Token')
      }
      const u = (await pool.query('select id, encrypted_password, email_confirmed_at from auth.users where email = $1', [body.email])).rows[0]
      if (!u?.encrypted_password || !timingSafeEqual(Buffer.from(u.encrypted_password), Buffer.from(hash(String(body.password))))) return fail(400, 'invalid_credentials', 'Invalid login credentials')
      if (!u.email_confirmed_at) return fail(400, 'email_not_confirmed', 'Email not confirmed')
      return { status: 200, body: await open(u.id) }
    }
    if (path === '/signup') {
      await addUser({ email: String(body.email), password: String(body.password), name: String((body.data as { name?: string })?.name ?? '') }).catch(() => {})
      return { status: 200, body: { id: randomUUID(), aud: 'authenticated', email: body.email, identities: [] } }
    }
    if (['/recover', '/resend', '/otp'].includes(path)) return { status: 200, body: {} }
    if (path.startsWith('/admin/users/') && c?.role === 'service_role' && method === 'DELETE') {
      try { await pool.query('delete from auth.users where id = $1', [path.slice(13)]) } catch (e) { return fail(500, 'unexpected_failure', (e as Error).message) }
      return { status: 200, body: {} }
    }
    const s = c?.session_id ? sessions.get(c.session_id) : undefined
    if (!c?.sub || !s) return fail(403, 'session_not_found', 'Session not found')
    if (path === '/user') {
      if (method === 'PUT') {
        if (body.password) await pool.query('update auth.users set encrypted_password = $2 where id = $1', [c.sub, hash(String(body.password))])
        if (body.data) await pool.query('update auth.users set raw_user_meta_data = raw_user_meta_data || $2 where id = $1', [c.sub, body.data])
      }
      const u = await userJson(c.sub)
      return u ? { status: 200, body: u } : fail(403, 'user_not_found', 'User not found')
    }
    if (path === '/logout') {
      const scope = q.get('scope') ?? 'global'
      for (const [id, x] of sessions) if (x.user === c.sub && (scope === 'global' || (scope === 'local') === (id === c.session_id))) sessions.delete(id)
      return { status: 204 }
    }
    if (path === '/factors' && method === 'POST') { const f = addFactor(c.sub, undefined, 'unverified', String(body.friendly_name)); return { status: 200, body: { id: f.id, type: 'totp', friendly_name: f.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret: f.secret, uri: '' } } } }
    const m = path.match(/^\/factors\/([\w-]+)(\/challenge|\/verify)?$/), f = m && factors.get(m[1])
    if (m && f && f.user === c.sub) {
      if (method === 'DELETE') { factors.delete(f.id); return { status: 200, body: { id: f.id } } }
      if (m[2] === '/challenge') return { status: 200, body: { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 } }
      const code = String(body.code)
      if (code !== totp(f.secret) && !(easyCode && code === easyCode)) return fail(422, 'mfa_verification_failed', 'Invalid TOTP code entered')
      f.status = 'verified'; s.aal = 'aal2'; s.amr = [...s.amr.filter((a) => a.method !== 'totp'), { method: 'totp', timestamp: Math.floor(Date.now() / 1000) }]
      return { status: 200, body: await session(c.session_id!) }
    }
    return fail(404, 'not_found', 'Not found')
  }

  const keys = new Map<string, string[]>()
  async function rest(path: string, q: URLSearchParams, req: IncomingMessage, body: unknown, claims: Claims): Promise<Out> {
    const client = await pool.connect(), prefer = String(req.headers.prefer ?? '')
    const args: unknown[] = [], arg = (v: unknown) => `$${args.push(v)}`
    const where = () => {
      const parts: string[] = []
      for (const [k, v] of q) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
        const [, op, val] = v.match(/^(eq|neq|gte|lte|gt|lt|is|in|like)\.(.*)$/s) ?? []
        if (!op) throw new Error(`The local stand-in does not know the filter ${k}=${v}`)
        const col = ident(k)
        parts.push(op === 'is' ? `${col} is ${val === 'null' ? 'null' : val === 'true'}`
          : op === 'in' ? `${col}::text = any(${arg(val.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')))})`
          : op === 'like' ? `${col} like ${arg(val.replaceAll('*', '%'))}` : `${col} ${{ eq: '=', neq: '<>', gte: '>=', lte: '<=', gt: '>', lt: '<' }[op]} ${arg(val)}`)
      }
      return parts.length ? ` where ${parts.join(' and ')}` : ''
    }
    const cols = () => { const s = q.get('select') ?? '*'; return s === '*' ? '*' : s.split(',').map((c) => ident(c.trim())).join(', ') }
    try {
      await client.query('begin')
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)])
      await client.query(`set local role ${ident(claims.role)}`)
      let out: Out
      const fn = path.match(/^\/rpc\/(\w+)$/)?.[1]
      if (fn) {
        const info = (await client.query(`select proretset, proargnames, proargtypes::regtype[]::text[] as types from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [fn])).rows[0]
        if (!info) out = fail(404, 'PGRST202', `Could not find the function public.${fn}`)
        else {
          const given = Object.entries((body ?? {}) as Record<string, unknown>).map(([k, v]) => `${ident(k)} := ${arg(v !== null && typeof v === 'object' ? JSON.stringify(v) : v)}`).join(', ')
          const r = await client.query(info.proretset ? `select coalesce(json_agg(x), '[]') as v from public.${ident(fn)}(${given}) x` : `select to_json(public.${ident(fn)}(${given})) as v`, args)
          out = { status: 200, body: r.rows[0]?.v === '' ? null : r.rows[0]?.v ?? null }
        }
      } else {
        const name = path.slice(1), table = `public.${ident(name)}`
        if (req.method === 'GET' || req.method === 'HEAD') {
          const order = (q.get('order') ?? '').split(',').filter(Boolean).map((o) => { const [c, d] = o.split('.'); return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}` }).join(', ')
          const w = where(), total = /count=/.test(prefer) ? Number((await client.query(`select count(*) from ${table}${w}`, args)).rows[0].count) : null
          const r = await client.query(`select coalesce(json_agg(t), '[]') as v from (select ${cols()} from ${table}${w}${order ? ` order by ${order}` : ''}${q.get('limit') ? ` limit ${Number(q.get('limit'))}` : ''}${q.get('offset') ? ` offset ${Number(q.get('offset'))}` : ''}) t`, args)
          const rows = r.rows[0].v as unknown[]
          out = { status: 200, body: rows, headers: total === null ? {} : { 'content-range': `0-${rows.length}/${total}` } }
        } else {
          const back = /return=representation/.test(prefer) ? ` returning ${cols()}` : ''
          const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[]
          let sql: string
          if (req.method === 'POST') {
            const names = [...new Set(rows.flatMap((x) => Object.keys(x)))].map(ident)
            if (!keys.has(name)) keys.set(name, (await pool.query(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary`, [table])).rows.map((x) => x.attname))
            const on = (q.get('on_conflict')?.split(',') ?? keys.get(name)!).map(ident).join(', ')
            const clash = /merge-duplicates/.test(prefer) ? ` on conflict (${on}) do update set ${names.map((n) => `${n} = excluded.${n}`).join(', ')}` : /ignore-duplicates/.test(prefer) ? ` on conflict (${on}) do nothing` : ''
            sql = `insert into ${table} (${names.join(', ')}) select ${names.join(', ')} from json_populate_recordset(null::${table}, ${arg(JSON.stringify(rows))})${clash}${back}`
          } else if (req.method === 'PATCH') {
            const names = Object.keys(rows[0]).map(ident), data = arg(JSON.stringify(rows[0]))
            sql = `update ${table} set ${names.map((n) => `${n} = (select d.${n} from json_populate_record(null::${table}, ${data}) d)`).join(', ')}${where()}${back}`
          } else sql = `delete from ${table}${where()}${back}`
          if (back) out = { status: 200, body: (await client.query(`with x as (${sql}) select coalesce(json_agg(x), '[]') as v from x`, args)).rows[0].v }
          else { await client.query(sql, args); out = { status: req.method === 'POST' ? 201 : 204 } }
        }
        if (/vnd\.pgrst\.object/.test(String(req.headers.accept)) && Array.isArray(out.body))
          out = out.body.length === 1 ? { ...out, body: out.body[0] } : fail(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned')
      }
      await client.query('commit')
      return out
    } catch (e) {
      await client.query('rollback').catch(() => {})
      const x = e as pg.DatabaseError
      return { status: x.code === '42501' ? 403 : 400, body: { code: x.code ?? 'XX000', message: x.message, hint: x.hint ?? null, details: x.detail ?? null } }
    } finally { client.release() }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x'), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
    let text = ''
    for await (const c of req) text += c
    let out: Out
    try {
      const body = text ? JSON.parse(text) : {}
      const claims = read((req.headers.authorization ?? '').replace(/^Bearer /, '') || String(req.headers.apikey ?? ''))
      if (url.pathname.startsWith('/auth/v1/')) out = await auth(url.pathname.slice(8), url.searchParams, req.method!, body, claims)
      else if (url.pathname.startsWith('/rest/v1/')) out = claims ? await rest(url.pathname.slice(8), url.searchParams, req, body, claims) : fail(401, 'PGRST301', 'JWT invalid')
      else out = fail(404, 'not_found', 'Not in the local stand-in')
    } catch (e) { console.error('local stand-in:', (e as Error).message); out = fail(500, 'local', (e as Error).message) }
    res.writeHead(out.status, { ...cors, 'content-type': 'application/json', ...out.headers })
    res.end(out.body === undefined || req.method === 'HEAD' ? undefined : JSON.stringify(out.body))
  })
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const stop = async () => { server.closeAllConnections(); await new Promise((ok) => server.close(ok)); await pool.end() }
  return { url, anonKey, serviceKey, pool, addUser, addFactor, stop }
}
