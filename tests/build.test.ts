/** Builds the real site three times (no settings at all; as today, with Paystack empty; with Paystack on) and searches every file of it. */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const names = ['empty', 'off', 'on'] as const, out = {} as Record<(typeof names)[number], { file: string; text: string }[]>
// Made-up values. If a server setting ever reached the browser, these would show up in the files.
const SECRETS = { SUPABASE_SERVICE_ROLE_KEY: 'leak-check-service', RATE_LIMIT_SALT: 'leak-check-salt', PAYSTACK_SECRET_KEY: 'sk_test_leakcheck0000', PAYSTACK_WEBHOOK_SECRET: 'whsec_leakcheck0000' }
const SETTINGS = [...Object.keys(SECRETS), 'PAYSTACK_MODE', 'EMAIL_SENDING_READY', 'SITE_URL']
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)]))
const dirs: string[] = []

before(async () => {
  for (const n of names) {
    const dir = mkdtempSync(join(tmpdir(), 'mayas-build-')); dirs.push(dir)
    const blank = Object.fromEntries([...readFileSync('.env.example', 'utf8').matchAll(/^([A-Z0-9_]+)=/gm)].map((m) => [m[1], '']))
    const env = { ...process.env, ...blank, NODE_ENV: 'production', ...(n !== 'empty' ? { ...SECRETS, VITE_SUPABASE_URL: 'https://leakcheck.supabase.co', VITE_SUPABASE_ANON_KEY: 'public-anon-key', VITE_PAYSTACK_ENABLED: 'true' } : {}),
      ...(n === 'off' ? { PAYSTACK_SECRET_KEY: '', PAYSTACK_WEBHOOK_SECRET: '', PAYSTACK_MODE: '', VITE_PAYSTACK_ENABLED: 'false' } : {}) }
    await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'warn'], { env })
    out[n] = walk(dir).map((file) => ({ file, text: readFileSync(file, 'latin1') }))
  }
})
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })

test('the site builds with no keys at all, and with online payment on', () => {
  for (const n of names) assert.ok(out[n].some((f) => f.file.endsWith('index.html')) && out[n].some((f) => f.file.endsWith('.js')), n)
  assert.ok(out.off.some((f) => f.text.includes('Online payment is coming soon.')))
  assert.ok(out.on.some((f) => f.text.includes('public-anon-key')), 'this check can see settings that do reach the browser')
})
test('no server setting, by name or value, is in any file of the built site, and there are no source maps', () => {
  for (const n of names) for (const { file, text } of out[n]) {
    for (const s of [...SETTINGS, ...Object.values(SECRETS)]) assert.ok(!text.includes(s), `${s} is in ${file}`)
    assert.ok(!file.endsWith('.map') && !/sourceMappingURL=(?!data:)/.test(text), file)
  }
})
test('no server code and no fake Paystack is in the built site', () => {
  for (const n of names) for (const { file, text } of out[n])
    for (const s of ['api.paystack.co', 'Demo payment', '__demo-paystack', 'whk_fake', 'paystack-signature', 'hit_rate_limit', 'settle_payment', 'create_order', 'local-only']) assert.ok(!text.includes(s), `${s} is in ${file}`)
})
test('the live server code cannot reach the fake: nothing in api, src or the build settings uses dev or tests', () => {
  for (const f of [...walk('api'), ...walk('src'), 'vite.config.ts', 'security-headers.ts', 'index.html', 'vercel.json']) {
    const t = readFileSync(f, 'latin1')
    assert.ok(!/from\s+['"][^'"]*\/(dev|tests)\/|import\(\s*['"`][^'"`]*\/(dev|tests)\//.test(t), f)
    assert.ok(!/demo-paystack|fake-?paystack|Demo payment/i.test(t), f)
  }
  assert.ok(readFileSync('api/_paystack.ts', 'utf8').includes("'https://api.paystack.co'"), 'the address of Paystack is fixed, not a setting')
})
test('the fake refuses to run where the live site runs', async () => {
  const { onlyLocal } = await import('../dev/only-local.ts'), { FakePaystack } = await import('../dev/fake-paystack.ts')
  const keep = { v: process.env.VERCEL, n: process.env.NODE_ENV }
  try {
    process.env.VERCEL = '1'; assert.throws(onlyLocal); assert.throws(() => new FakePaystack('sk_test_x', 'whsec_x'))
    delete process.env.VERCEL; process.env.NODE_ENV = 'production'; assert.throws(onlyLocal)
  } finally { for (const [k, x] of [['VERCEL', keep.v], ['NODE_ENV', keep.n]] as const) if (x === undefined) delete process.env[k]; else process.env[k] = x }
})
test('only VITE_ settings on this list are used in the browser', () => {
  const used = new Set(walk('src').flatMap((f) => [...readFileSync(f, 'latin1').matchAll(/import\.meta\.env\.(VITE_\w+)/g)].map((m) => m[1])))
  assert.deepEqual([...used].sort(), ['VITE_ALLOW_DEMO', 'VITE_PAYSTACK_ENABLED', 'VITE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_URL', 'VITE_TURNSTILE_SITE_KEY'])
  for (const m of readFileSync('.env.example', 'utf8').matchAll(/^(VITE_\w+)=/gm)) assert.ok(!/SECRET|SERVICE|SALT|PASSWORD/.test(m[1]), m[1])
})
test('the old payment company is gone, except in old migrations and the rule that keeps old orders', () => {
  const allowed = ['supabase/setup.sql', 'supabase/migrations/0004_orders_and_stock.sql', 'supabase/migrations/0008_paystack.sql', 'src/lib/types.ts', 'src/pages/admin/Orders.tsx']
  const files = [...['api', 'src', 'dev', 'docs', 'supabase/migrations'].flatMap(walk), 'README.md', '.env.example', '.env.demo', 'package.json', 'vercel.json', 'supabase/setup.sql', 'supabase/seed.sql', 'supabase/update.sql'].map((f) => f.replaceAll('\\', '/'))
  for (const f of files) if (!allowed.includes(f) && f !== 'docs/SECURITY-REPORT.md') assert.ok(!/hubtel/i.test(readFileSync(f, 'latin1')), f)
})
