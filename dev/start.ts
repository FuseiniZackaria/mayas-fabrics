import { openSite, PASSWORD } from './site.ts'

/** npm run dev:payments — try the whole shop with a fake Paystack. Add "off" to see it with online payment switched off. */
console.log('Starting a local shop. This takes about half a minute.')
const site = await openSite({ payments: process.argv.includes('off') ? 'off' : 'on', port: 5180 })
console.log(`
  Local shop:   ${site.url}
  It uses a temporary database and a fake Paystack. Nothing here touches the live shop, and it is all deleted when you stop.

  Customer:     customer@demo.invalid
  Staff:        staff@demo.invalid      (shop manager: ${site.url}/admin)
  Owner:        owner@demo.invalid
  Password:     ${PASSWORD}
  Authenticator code for staff and owner: 000000

  Press Enter to stop.
`)
let stopping = false
const stop = () => {
  if (stopping) return
  stopping = true
  setTimeout(() => process.exit(1), 15_000).unref()
  void site.stop().catch(() => {}).then(() => { console.log('Stopped. The temporary shop is deleted.'); process.exit(0) })
}
process.stdin.on('data', stop)
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, stop)
