import { test } from 'node:test'
import assert from 'node:assert/strict'
import { logLines, logValue, logWho } from '../src/lib/logwords.ts'
import type { LogEntry } from '../src/lib/types.ts'

const entry = (p: Partial<LogEntry>): LogEntry => ({ id: 1, at: '2026-12-31T10:00:00Z', actor_label: 'system', action: 'update', entity: 'products', entity_id: 'a', old_values: null, new_values: null, ...p })

test('changes read as plain words', () => {
  assert.deepEqual(logLines(entry({ old_values: { price: null, published: true }, new_values: { price: 250, published: false } })),
    [{ name: 'Price', from: 'empty', to: '250' }, { name: 'In the shop', from: 'yes', to: 'no' }])
  assert.equal(logValue('payment_status', 'unpaid'), 'Not paid')
  assert.equal(logValue('images', ['a', 'b']), '2 photos')
  assert.equal(logValue('zones', [{ name: 'Madina', fee: 25 }]), 'Madina GH₵25')
  assert.equal(logValue('delivery_days', [3, 5]), 'Wed, Fri')
  assert.equal(logValue('stock', 0), '0')
  assert.equal(logWho('customer'), 'A customer')
})

test('shop details list only the parts that changed', () => {
  const e = entry({ entity: 'settings', old_values: { data: { phone: '1', hours: '9 to 5' } }, new_values: { data: { phone: '1', hours: '9 to 8' } } })
  assert.deepEqual(logLines(e), [{ name: 'Opening hours', from: '9 to 5', to: '9 to 8' }])
})

test('a new cost shows its amount, other new things list nothing', () => {
  assert.deepEqual(logLines(entry({ entity: 'product_costs', action: 'insert', new_values: { product_id: 'a', cost: 60 } })), [{ name: 'Cost', from: null, to: '60' }])
  assert.deepEqual(logLines(entry({ action: 'insert', new_values: { name: 'Lace', price: 5 } })), [])
})
