import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ourSql } from '../dev/local-db.ts'
import { LACE, openShop } from './setup/shop.ts'

/** Runs supabase/tests/permissions.sql in the local test database, never in the live one. */
test('every database permission check passes', async () => {
  const shop = await openShop(true), c = await shop.sb.pool.connect(), ok: string[] = []
  c.on('notice', (n) => { if (n.message?.startsWith('ok: ')) ok.push(n.message) })
  try {
    await c.query(readFileSync('supabase/tests/permissions.sql', 'utf8'))
    assert.ok(ok.length >= 100, `only ${ok.length} checks ran`)
    console.log(`${ok.length} database checks passed`)
  } finally { c.release(); await shop.close() }
})

test('every database file can be run again on a shop with orders, and payments still work after it', async () => {
  const shop = await openShop()
  try {
    const t = (await shop.signIn('a')).token, paid = await shop.order(t), open = await shop.order(t)
    shop.paystack.pay(paid.reference); await shop.webhook(shop.paystack.paid(paid.reference))
    const facts = () => shop.sql('select ref, status, payment_status, total, needs_attention, stock_taken from orders order by ref')
    const before = await facts()
    for (const f of ourSql().filter((x) => x.name.includes('/migrations/'))) await shop.sb.pool.query(f.sql).catch((e: Error) => { throw new Error(`${f.name}: ${e.message}`) })
    assert.deepEqual(await facts(), before)
    shop.paystack.pay(open.reference); await shop.webhook(shop.paystack.paid(open.reference))
    assert.equal((await shop.look(open.ref)).payment_status, 'paid')
    assert.match((await shop.order(t)).url, /^https:\/\/checkout\.paystack\.com/)
    assert.equal(await shop.stock(LACE), 7)
    assert.equal((await shop.sql(`select 1 from pg_proc where proname in ('record_payment', 'system_cancel_order')`)).length, 0)
  } finally { await shop.close() }
})
