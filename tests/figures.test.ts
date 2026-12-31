import { test } from 'node:test'
import assert from 'node:assert/strict'
import { costOn, figures, monthOf, shiftMonth, ticks, type Sale } from '../src/lib/figures.ts'

let n = 0
const sale = (p: Partial<Sale>, price: number | null = 100, qty = 2, product_id = 'a'): Sale => ({
  id: String(n++), items: [{ product_id, name: product_id, option: null, qty, unit: 'yard', price }], total: (price ?? 0) * qty,
  payment_status: 'unpaid', status: 'confirmed', created_at: '2026-12-10T10:00:00Z', hold_ended_at: null, ...p,
})
const products = [{ id: 'a', category: 'Lace' }, { id: 'b', category: 'Prints' }]

test('paid and still to collect always add up to the order value', () => {
  const f = figures([sale({ payment_status: 'paid' }), sale({}), sale({ status: 'new' })], products, '2026-12')
  assert.deepEqual([f.orders, f.value, f.paid, f.due, f.average, f.yards], [3, 600, 200, 400, 200, 6])
  assert.equal(f.paidShare, 1 / 3)
})

test('cancelled, failed and lapsed orders are not sales, but a paid order always is', () => {
  const gone = [sale({ status: 'cancelled' }), sale({ payment_status: 'failed', status: 'new' }), sale({ status: 'new', hold_ended_at: '2026-12-11T10:00:00Z' })]
  const f = figures([...gone, sale({ status: 'new', payment_status: 'paid', hold_ended_at: '2026-12-11T10:00:00Z' })], products, '2026-12')
  assert.equal(f.orders, 1)
  assert.equal(f.value, 200)
  assert.deepEqual([f.stages.cancelled, f.stages.lapsed, f.stages.new], [1, 2, 1])
})

test('months: edges, year change and the six-month run', () => {
  assert.equal(monthOf('2026-12-31T23:59:59Z'), '2026-12')
  assert.equal(shiftMonth('2027-01', -1), '2026-12')
  const f = figures([sale({ created_at: '2026-12-31T23:59:59Z' }), sale({ created_at: '2027-01-01T00:00:00Z' })], products, '2027-01')
  assert.equal(f.value, 200)
  assert.deepEqual(f.months.map((m) => m.value), [0, 0, 0, 0, 200, 200])
  assert.equal(f.days.length, 31)
  assert.equal(f.days[0].value, 200)
})

test('categories, removed products and items without a price', () => {
  const f = figures([sale({}, 50, 2, 'b'), sale({}, 100, 3, 'a'), sale({}, null, 4, 'a'), sale({}, 10, 1, 'zzz')], products, '2026-12')
  assert.deepEqual(f.categories, [{ name: 'Lace', value: 300 }, { name: 'Prints', value: 100 }, { name: 'Removed products', value: 10 }])
  assert.equal(f.unpriced, 1)
  assert.deepEqual(f.best[0], { name: 'a', value: 300, qty: 7, unit: 'yard' })
})

test('an empty month gives no made-up averages, and axes stay round', () => {
  const f = figures([], products, '2026-02')
  assert.deepEqual([f.value, f.average, f.paidShare, f.days.length], [0, null, null, 28])
  assert.deepEqual(ticks(0), [0, 1])
  assert.deepEqual(ticks(3), [0, 1, 2, 3])
  assert.deepEqual(ticks(1730), [0, 500, 1000, 1500, 2000])
})

test('profit uses the cost on the day of the sale', () => {
  const costs = [{ product_id: 'a', since: '2026-12-15', cost: 70 }, { product_id: 'a', since: '2026-12-05', cost: 60 }]
  assert.deepEqual([costOn(costs, '2026-12-01'), costOn(costs, '2026-12-14'), costOn(costs, '2026-12-15'), costOn([], '2026-12-15')], [60, 60, 70, null])
  assert.equal(costOn([...costs, { product_id: 'a', since: '2026-12-20', cost: null }], '2026-12-21'), null)
  const f = figures([sale({}), sale({ created_at: '2026-12-15T00:00:00Z' })], products, '2026-12', costs)
  assert.deepEqual([f.cost, f.profit, f.margin, f.uncosted], [260, 140, 0.35, 0])
})

test('items with no cost or no price never count as profit', () => {
  const costs = [{ product_id: 'a', since: '2026-12-01', cost: 60 }]
  const f = figures([sale({}), sale({}, 500, 1, 'b'), sale({}, null, 3, 'a'), sale({ status: 'cancelled' })], products, '2026-12', costs)
  assert.deepEqual([f.value, f.cost, f.profit, f.uncosted], [700, 120, 80, 1])
  const none = figures([sale({})], products, '2026-12')
  assert.deepEqual([none.cost, none.profit, none.margin], [null, null, null])
  assert.equal(figures([sale({}, 50)], products, '2026-12', costs).profit, -20)
})
