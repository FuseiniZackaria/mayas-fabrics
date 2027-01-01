import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { contentSecurityPolicy } from '../security-headers.ts'

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const all = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)')!.headers.map((h) => [h.key.toLowerCase(), h.value]))

test('the live site sends every security header', () => {
  for (const k of ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'strict-transport-security', 'x-frame-options'])
    assert.ok(all[k], `missing ${k}`)
  assert.equal(all['x-content-type-options'], 'nosniff')
  assert.match(all['strict-transport-security'], /max-age=\d{7,}/)
})

test('the content security policy is strict', () => {
  const csp = all['content-security-policy']
  assert.ok(!csp.includes('unsafe-eval'), 'no unsafe-eval')
  assert.match(csp, /frame-ancestors 'none'/)
  assert.match(csp, /object-src 'none'/)
  const script = csp.split(';').find((d) => d.trim().startsWith('script-src'))!
  assert.ok(!script.includes('unsafe-inline'), 'no inline scripts')
  assert.ok(!/\*/.test(csp.replace(/https:\/\/[a-z0-9-]+\.supabase\.co/g, '')), 'no wildcards')
})

test('vercel.json matches security-headers.ts', () => {
  const host = all['content-security-policy'].match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0] ?? ''
  assert.ok(host, 'names the exact Supabase project')
  assert.equal(all['content-security-policy'], contentSecurityPolicy(host))
})

test('.env is not tracked by git', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /^\.env$/m)
})

test('no server secret is inside the built site', () => {
  if (!existsSync('dist') || !existsSync('.env')) return
  const env = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter((m): m is RegExpMatchArray => !!m).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]))
  const secrets = Object.entries(env).filter(([k, v]) => !k.startsWith('VITE_') && v.length >= 8).map(([k, v]) => [k, v] as const)
  const files: string[] = []
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|html|css|json|txt|map)$/.test(f)) files.push(p) } }
  walk('dist')
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    for (const [k, v] of secrets) assert.ok(!text.includes(v), `${k} was found in ${f}`)   // the value itself is never printed
    assert.ok(!/SUPABASE_SERVICE_ROLE_KEY|PAYSTACK_SECRET_KEY|PAYSTACK_WEBHOOK_SECRET|RATE_LIMIT_SALT/.test(text), `a server setting name appears in ${f}`)
  }
})
