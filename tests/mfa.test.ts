import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tryEachFactor } from '../src/lib/mfa.ts'

const wrong = { code: 'mfa_verification_failed' }

test('a code from the backup authenticator is accepted', async () => {
  const tried: string[] = []
  const e = await tryEachFactor(['first', 'backup'], async (id) => { tried.push(id); return id === 'backup' ? null : wrong })
  assert.equal(e, null)
  assert.deepEqual(tried, ['first', 'backup'])
})

test('stops at the first authenticator that accepts the code', async () => {
  const tried: string[] = []
  assert.equal(await tryEachFactor(['first', 'backup'], async (id) => { tried.push(id); return null }), null)
  assert.deepEqual(tried, ['first'])
})

test('a code that no authenticator accepts is refused', async () => {
  assert.deepEqual(await tryEachFactor(['first', 'backup'], async () => wrong), wrong)
})

test('no authenticators means refused, never accepted', async () => {
  assert.deepEqual(await tryEachFactor([], async () => null), wrong)
})

test('too many tries stops at once', async () => {
  const limit = { code: 'over_request_rate_limit', status: 429 }
  const tried: string[] = []
  assert.deepEqual(await tryEachFactor(['first', 'backup'], async (id) => { tried.push(id); return limit }), limit)
  assert.deepEqual(tried, ['first'])
})
