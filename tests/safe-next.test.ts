import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeNext } from '../src/lib/safeNext.ts'

test('keeps a normal path inside the site', () => {
  assert.equal(safeNext('/checkout'), '/checkout')
  assert.equal(safeNext('/shop?find=red%20lace#top'), '/shop?find=red%20lace#top')
  assert.equal(safeNext('/order/MF123'), '/order/MF123')
  assert.equal(safeNext('/'), '/')
})

test('a next address cannot lead to another website', () => {
  const bad = [
    'https://evil.example', 'http://evil.example/x', '//evil.example', '///evil.example', '/\\evil.example', '\\\\evil.example',
    '%2F%2Fevil.example', '/%2F/evil.example', '/%252F%252Fevil.example', '%5C%5Cevil.example', '/%5Cevil.example',
    'javascript:alert(1)', '/javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,hi', ' /checkout',
    '/check\nout', '/check%0Aout', '/check%09out', '/check\u0000out', '/x%E2%80%A8y', 'evil.example', '', '%', '/%E0%A4%A',
  ]
  for (const b of bad) assert.equal(safeNext(b), '/account', `should refuse ${JSON.stringify(b)}`)
})

test('refuses values that are not text', () => {
  for (const b of [null, undefined, 42, {}, ['/checkout']]) assert.equal(safeNext(b), '/account')
})

test('refuses sign-in pages that would loop', () => {
  for (const b of ['/login', '/login/', '/LOGIN', '/register?next=/x', '/auth/callback', '/reset-password', '/verify-email', '/forgot-password'])
    assert.equal(safeNext(b), '/account', b)
})

test('uses the fallback given', () => {
  assert.equal(safeNext('//x', '/shop'), '/shop')
})

test('refuses very long values', () => {
  assert.equal(safeNext('/' + 'a'.repeat(600)), '/account')
})
