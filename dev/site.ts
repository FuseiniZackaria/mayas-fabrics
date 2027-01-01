import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import { build } from 'vite'
import { securityHeaders } from '../security-headers.ts'
import { connection, startDb } from './local-db.ts'
import { startSupabase } from './local-supabase.ts'
import { FakePaystack } from './fake-paystack.ts'
import { DEMO_PATH, demoPage } from './demo-page.ts'
import { onlyLocal } from './only-local.ts'

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon', '.txt': 'text/plain' }
export const PASSWORD = 'demo shop password'

/**
 * The whole shop on this computer: the real built site, the real /api functions, the real database rules in a temporary
 * database, and a fake Paystack. Every setting is given here, so nothing in .env (which may name the live shop) is used.
 */
export async function openSite({ payments, port = 0, easyCode = '000000' }: { payments: 'on' | 'off'; port?: number; easyCode?: string }) {
  onlyLocal()
  // Blank everything named in .env first, so no live address or key can slip in.
  for (const f of ['.env', '.env.local', '.env.production', '.env.production.local'])
    if (existsSync(f)) for (const m of readFileSync(f, 'utf8').matchAll(/^\s*([A-Z0-9_]+)\s*=/gm)) process.env[m[1]] = ''
  const db = await startDb(), sb = await startSupabase(connection(db.port, 'shop'), 0, easyCode)
  const people: Record<string, string> = {}
  for (const [who, role] of [['customer', undefined], ['second', undefined], ['staff', 'staff'], ['owner', 'owner']] as const) {
    people[who] = await sb.addUser({ email: `${who}@demo.invalid`, password: PASSWORD, name: who === 'customer' ? 'Demo Customer' : who, role })
    if (role) sb.addFactor(people[who])
  }

  await sb.pool.query(`update public.products set sample = false, price = coalesce(price, 45.50), stock = greatest(coalesce(stock, 0), 50)`)     // placeholder prices count as confirmed here

  const on = payments === 'on', key = 'sk_test_demo00000000', hook = 'whsec_demo00000000', paystack = new FakePaystack(key, hook), uninstall = paystack.install()
  Object.assign(process.env, {
    VITE_SUPABASE_URL: sb.url, VITE_SUPABASE_ANON_KEY: sb.anonKey, SUPABASE_SERVICE_ROLE_KEY: sb.serviceKey, RATE_LIMIT_SALT: 'local', VITE_TURNSTILE_SITE_KEY: '', VITE_ALLOW_DEMO: '',
    VITE_PAYSTACK_ENABLED: String(on), PAYSTACK_MODE: on ? 'test' : '', PAYSTACK_SECRET_KEY: on ? key : '', PAYSTACK_WEBHOOK_SECRET: on ? hook : '',
  })
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(sb.url)) throw new Error('The local shop may only use the local database')
  const dist = mkdtempSync(join(tmpdir(), 'mayas-site-'))
  await build({ logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } })

  const headers = securityHeaders(sb.url)
  delete headers['Strict-Transport-Security']                                                                        // there is no https on this computer
  headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace('; upgrade-insecure-requests', '')
  let origin = ''
  const endHold = async (reference: string) => {
    await sb.pool.query(`update public.orders set hold_until = now() - interval '1 minute' where id = (select order_id from public.payment_attempts where reference = $1)`, [reference])
    await sb.pool.query('select public.release_expired_holds()')
  }

  const answer = async (req: Request): Promise<Response> => {
    const { pathname } = new URL(req.url)
    if (pathname.startsWith(DEMO_PATH)) return demoPage(req, { paystack, origin, endHold })
    if (pathname.startsWith('/api/')) {
      const name = pathname.match(/^\/api\/([a-z-]+)$/)?.[1]
      if (!name || !existsSync(`api/${name}.ts`)) return new Response(null, { status: 404 })
      const handler = (await import(`../api/${name}.ts`) as Record<string, ((r: Request) => Promise<Response>) | undefined>)[req.method]
      if (!handler) return new Response(null, { status: 405 })
      const res = await handler(req)
      // The server code always sends customers to the real address. Only here, the browser is sent to the demo page instead.
      const text = (await res.text()).replaceAll('https://checkout.paystack.com/', origin + DEMO_PATH)
      return new Response(text, { status: res.status, headers: res.headers })
    }
    const file = normalize(join(dist, decodeURIComponent(pathname)))
    const real = file.startsWith(dist + sep) && extname(file) && existsSync(file) ? file : join(dist, 'index.html')
    return new Response(readFileSync(real), { headers: { 'content-type': TYPES[extname(real)] ?? 'application/octet-stream' } })
  }
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    try {
      const h = new Headers()
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) h.set(k, String(v))
      h.set('x-forwarded-for', '127.0.0.1')
      const out = await answer(new Request(new URL(req.url!, origin), { method: req.method, headers: h, body: chunks.length ? Buffer.concat(chunks) : undefined }))
      res.writeHead(out.status, { ...headers, ...Object.fromEntries(out.headers) })
      res.end(Buffer.from(await out.arrayBuffer()))
    } catch (e) { console.error('local site:', (e as Error).message); res.writeHead(500); res.end() }
  })
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok))
  origin = process.env.SITE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const stop = async () => { uninstall(); server.closeAllConnections(); server.close(); await sb.stop(); await db.stop(); rmSync(dist, { recursive: true, force: true }) }
  return { url: origin, dist, sb, paystack, people, stop }
}
