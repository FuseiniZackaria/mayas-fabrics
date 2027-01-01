import type { FakePaystack } from './fake-paystack.ts'

/** The pretend payment page. It exists only inside the local server in dev/site.ts, so it cannot be opened on the live site. */
export const DEMO_PATH = '/__demo-paystack/'
export const DEMO_WORDS = 'Demo payment, no money is taken'
const BUTTONS = [
  ['paid', 'Paid'], ['failed', 'Failed'], ['cancelled', 'Cancelled (go back without paying)'],
  ['late', 'Late (the news comes 20 seconds later)'], ['too-late', 'Too late (paid after the 30 minutes ended)'],
] as const

const page = (inside: string) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${DEMO_WORDS}</title>
<style>body{font:16px/1.5 system-ui;margin:0;background:#fff8e1;color:#222}main{max-width:26rem;margin:2rem auto;padding:1.25rem}h1{font-size:1.5rem;margin:0 0 1rem}button{display:block;width:100%;margin:.6rem 0;padding:.8rem;font:inherit;border:2px solid #222;border-radius:.6rem;background:#fff;cursor:pointer}</style>
<main>${inside}</main></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })

type Tools = { paystack: FakePaystack; origin: string; endHold: (reference: string) => Promise<void> }

export async function demoPage(req: Request, { paystack, origin, endHold }: Tools): Promise<Response> {
  const [code, action] = new URL(req.url).pathname.slice(DEMO_PATH.length).split('/'), t = paystack.byCode(code)
  if (!t) return page(`<h1>${DEMO_WORDS}</h1><p>This demo payment is not known. Start again from the shop.</p>`)
  if (req.method !== 'POST')
    return page(`<h1>${DEMO_WORDS}</h1><p>GH₵ ${(t.amount / 100).toFixed(2)}<br>Payment ${t.reference}</p><p>Choose what should happen:</p>
      ${BUTTONS.map(([id, words]) => `<form method="post" action="${DEMO_PATH}${code}/${id}"><button>${words}</button></form>`).join('')}`)

  const tell = async () => { const m = paystack.paid(t.reference); await fetch(`${origin}/api/paystack-webhook`, { method: 'POST', headers: m.headers, body: m.raw }).catch(() => {}) }
  if (action === 'paid') { paystack.pay(t.reference); await tell() }
  if (action === 'failed') paystack.fail(t.reference)
  if (action === 'late') setTimeout(() => { paystack.pay(t.reference); void tell() }, 20_000).unref()
  if (action === 'too-late') { await endHold(t.reference); paystack.pay(t.reference); await tell() }
  return new Response(null, { status: 303, headers: { location: `${t.callback}?trxref=${t.reference}&reference=${t.reference}` } })
}
