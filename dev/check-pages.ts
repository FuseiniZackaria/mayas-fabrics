import { existsSync, mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import { openSite, PASSWORD } from './site.ts'

/**
 * npm run check:pages -- off shop | off admin | on shop | on admin      (one at a time: each needs a browser and a database)
 * Opens the built site in a real browser at phone and computer width, and goes through the shop like a person.
 * It looks for errors, broken pictures, sideways scrolling and any contact with the real Paystack.
 */
const mode = process.argv.includes('on') ? 'on' : 'off', shots = process.env.SHOTS
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync)
if (!chrome) throw new Error('Google Chrome or Microsoft Edge is needed for this check')
if (shots) mkdirSync(shots, { recursive: true })
const site = await openSite({ payments: mode }), browser = await chromium.launch({ executablePath: chrome, headless: true })
const bad: string[] = [], good: string[] = []
const ok = (yes: boolean, what: string) => { (yes ? good : bad).push(what); console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}`) }

async function person(width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, reducedMotion: 'reduce' }), page = await context.newPage()
  let here = ''
  const note = (x: string) => ok(false, `${width}px ${here}: ${x}`)
  page.on('pageerror', (e) => note(`page error: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && !/maps\.google|google\.com\/maps/.test(m.text() + m.location().url)) note(`console: ${m.text().slice(0, 200)} ${m.location().url}`) })
  page.on('request', (r) => { if (/paystack\.(co|com)/.test(new URL(r.url()).hostname)) note(`contacted ${r.url()}`) })
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(site.url)) note(`${r.status()} ${r.url()}`) })
  /** Scrolls through the page so late pictures load, then checks it. */
  const look = async (name: string) => {
    here = name
    await page.waitForLoadState('load'); await page.waitForTimeout(500)
    const r = await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((d) => setTimeout(d, 60)) }
      const shown = [...document.images].filter((i) => i.getClientRects().length)
      for (const i of shown) i.loading = 'eager'          // also the ones further along in a sideways row
      await Promise.race([Promise.all(shown.map((i) => i.complete || new Promise((d) => { i.onload = i.onerror = d }))), new Promise((d) => setTimeout(d, 15000))])
      const broken = shown.filter((i) => !i.complete || !i.naturalWidth).map((i) => i.currentSrc || i.src)
      const html = document.documentElement, wide = html.scrollWidth - html.clientWidth
      scrollTo(0, 0)
      return { broken, wide, text: document.body.innerText.length, title: document.title }
    })
    ok(!r.broken.length && r.wide <= 0 && r.text > 30, `${width}px ${name} (${shownSize(r)})`)
    if (r.broken.length) console.log('     broken:', r.broken.slice(0, 5))
    if (shots) await page.screenshot({ path: `${shots}/${mode}-${width}-${name.replace(/\W+/g, '-')}.png`, fullPage: name.startsWith('checkout') || name.startsWith('order') || name.startsWith('admin orders') })
  }
  const open = async (path: string, name: string) => { here = name; await page.goto(site.url + path); await look(name) }
  return { page, context, look, open, at: (x: string) => { here = x } }
}
const shownSize = (r: { broken: string[]; wide: number; title: string }) => `${r.broken.length} broken pictures, ${Math.max(0, r.wide)}px sideways`

async function signIn(page: Page, who: string, path: string) {
  await page.goto(site.url + path)
  await page.locator('input[name=email]').first().fill(`${who}@demo.invalid`)
  await page.locator('input[name=password]').first().fill(PASSWORD)
  await page.locator('input[name=password]').first().press('Enter')
}
async function toCheckout(page: Page, slug: string) {
  await page.goto(`${site.url}/shop/${slug}`)
  await page.getByRole('button', { name: 'Add to cart' }).first().click()
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('mf.cart') ?? '[]') as unknown[]).length > 0)
  await page.goto(`${site.url}/checkout`)
  await page.locator('input[name=phone]').fill('0551234567')
  await page.getByText('Shop pickup', { exact: true }).click()
}
const send = (page: Page) => page.locator('form button:not([type=button]):visible').filter({ hasText: /Pay|Place order/ }).first()

const slug = (await site.sb.pool.query(`select slug from products where published and options = '[]' and min_qty = 1 order by slug limit 1`)).rows[0].slug as string

async function shopper(width: number) {
  const p = await person(width), { page } = p
  if (mode === 'off') for (const [path, name] of [['/', 'home'], ['/shop', 'shop'], [`/shop/${slug}`, 'product'], ['/login', 'sign-in'], ['/register', 'create account'], ['/forgot-password', 'forgot password'], ['/privacy', 'privacy'], ['/terms', 'terms'], ['/about', 'about'], ['/contact', 'contact'], ['/nothing-here', 'page not found']]) await p.open(path, name)
  await signIn(page, width < 600 ? 'customer' : 'second', '/login?next=/account')
  await page.waitForURL('**/account'); await p.look('account')
  await p.open('/favourites', 'favourites')
  p.at('cart'); await page.goto(`${site.url}/shop/${slug}`); await page.getByRole('button', { name: 'Add to cart' }).first().click(); await page.waitForTimeout(500); await p.look('cart'); await page.evaluate(() => localStorage.setItem('mf.cart', '[]'))

  p.at('checkout'); await toCheckout(page, slug); await page.waitForTimeout(700); await p.look('checkout')
  const radio = page.locator('label', { hasText: 'Mobile money or card' }).locator('input')
  if (mode === 'off') {
    ok(await radio.isDisabled() && await page.getByText('Online payment is coming soon.').isVisible(), `${width}px checkout: online payment cannot be chosen, "coming soon" is shown`)
    await send(page).click()
    await page.waitForURL('**/order/*'); await p.look('order page after a WhatsApp order')
    return p.context.close()
  }
  for (const [button, words, state] of [['Paid', /paid|thank you/i, 'paid'], ['Failed', /did not go through/i, 'failed'], ['Cancelled', /waiting|not finished|Pay GH/i, 'pending'], ['Late', /./, 'pending'], ['Too late', /./, 'paid']] as const) {
    p.at(`payment: ${button}`)
    if (button !== 'Paid') { await toCheckout(page, slug); await page.waitForTimeout(500) }
    await page.getByText('Mobile money or card', { exact: true }).click()
    const total = (await page.evaluate(() => document.body.innerText)).match(/Total\s*(GH₵[\s\d,.]*\d)/i)?.[1].trim(), words2 = (await send(page).innerText()).trim()
    ok(await page.getByText('Pay now on Paystack’s secure page.').isVisible() && !!total && words2 === `Pay ${total}`, `${width}px ${button}: the button shows the exact total (${words2})`)
    await send(page).click()
    await page.waitForURL('**/__demo-paystack/*')
    if (button === 'Paid') { ok(await page.getByText('Demo payment, no money is taken').first().isVisible(), `${width}px the demo page is clearly marked`); await p.look('demo payment page') }
    await page.getByRole('button', { name: new RegExp(`^${button}`) }).first().click()
    await page.waitForURL('**/order/*'); await page.waitForTimeout(1500)
    const ref = new URL(page.url()).pathname.split('/').pop()!, row = async () => (await site.sb.pool.query('select payment_status, needs_attention from orders where ref = $1', [ref])).rows[0] as { payment_status: string; needs_attention: string }
    ok((await row()).payment_status === state && words.test(await page.locator('main').innerText()), `${width}px ${button}: the order is "${state}" and the page says so`)
    await p.look(`order page, ${button}`)
    if (button === 'Late') { await page.waitForTimeout(21_000); ok((await row()).payment_status === 'paid', `${width}px Late: the order becomes paid by itself`) }
    if (button === 'Too late') ok(/^Needs checking: /.test((await row()).needs_attention), `${width}px Too late: the owner sees "Needs checking"`)
    if (button === 'Cancelled') {
      await page.getByRole('button', { name: /^Pay GH/ }).click(); await page.waitForURL('**/__demo-paystack/*'); await page.getByRole('button', { name: 'Paid', exact: true }).click(); await page.waitForURL('**/order/*'); await page.waitForTimeout(1500)
      ok((await row()).payment_status === 'paid', `${width}px cancelled, then paid from the order page`)
    }
  }
  await p.context.close()
}

/** One WhatsApp order, one paid order and one that needs checking, made the server's way */
async function someOrders() {
  const q = (t: string, a: unknown[]) => site.sb.pool.query(t, a), [p] = (await q('select id from products where slug = $1', [slug])).rows
  for (const [i, kind] of ['whatsapp', 'paid', 'short'].entries()) {
    const o = (await q('select public.create_order($1, gen_random_uuid(), $2, $3, null, $4, $5, $5) as o', [site.people.customer, JSON.stringify([{ productId: p.id, option: null, qty: 1 }]), { payment_method: i ? 'paystack' : 'whatsapp', fulfilment: 'pickup', customer_name: 'Demo Customer', phone: '0551234567' }, `MFDEMO${i}`, 'x'.repeat(48)])).rows[0].o
    if (!i) continue
    const ref = `MFDEMO${i}-000000000${i}`, amount = (await q('select public.begin_payment($1, $2, $3); ', [o.id, ref, 'test']), Math.round(o.total * 100))
    await q('select public.settle_payment($1, $2, $3, $4, $5, $6, $7, now())', [ref, 'success', String(i), kind === 'short' ? 1 : amount, 'GHS', 'card', 'test'])
  }
}
async function manager(width: number) {
  const p = await person(width), { page } = p
  p.at('admin sign-in'); await page.goto(`${site.url}/admin`); await p.look('admin sign-in')
  await signIn(page, 'owner', '/admin')
  await page.locator('input[autocomplete=one-time-code]').fill('000000'); await page.locator('input[autocomplete=one-time-code]').press('Enter')
  await page.waitForTimeout(1500)
  p.at('admin orders'); await page.goto(`${site.url}/admin/orders`); await page.getByText(/^Needs checking: /).first().waitFor({ timeout: 10_000 })
  ok(await page.getByText('TEST payment, no real money.').count() > 0 && await page.getByRole('button', { name: 'I have checked this' }).count() === 1, `${width}px admin: the paid order is marked TEST, and one order needs checking`)
  for (const [path, name] of [['orders', 'admin orders'], ['', 'admin overview'], ['products', 'admin products'], ['ratings', 'admin ratings'], ['details', 'admin details'], ['staff', 'admin staff'], ['activity', 'admin activity'], ['security', 'admin security']]) await p.open(`/admin/${path}`, name)
  await p.context.close()
}

const run = async (f: (w: number) => Promise<void>, w: number) => { try { await f(w) } catch (e) { ok(false, `${f.name} ${w}px stopped: ${(e as Error).message.split('\n').slice(0, 4).join(' ')}`) } }
const part = process.argv.includes('admin') ? manager : shopper
if (part === manager) await someOrders()
await Promise.all([run(part, 360), run(part, 1280)])
ok(mode === 'on' || site.paystack.calls.length === 0, mode === 'on' ? 'only the fake Paystack was used' : 'with payments off, Paystack was never contacted')
await browser.close(); await site.stop()
console.log(`\n${good.length} checks passed, ${bad.length} failed (payments ${mode})`)
process.exit(bad.length ? 1 : 0)
