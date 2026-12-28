import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mfaMessage, oneAtATime, tryEachFactor } from '../src/lib/mfa.ts'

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

test('starting setup twice at once makes only one QR code', async () => {
  let made = 0
  const start = oneAtATime(async (_name: string) => { await new Promise((r) => setTimeout(r, 5)); return ++made })
  assert.deepEqual(await Promise.all([start('a'), start('a')]), [1, 1])
  assert.equal(await start('a'), 2)
})

test('a failed setup can be started again', async () => {
  let n = 0
  const start = oneAtATime(async () => { if (++n === 1) throw new Error('offline'); return n })
  await assert.rejects(start())
  assert.equal(await start(), 2)
})

test('a deleted setup tells the owner to scan again', () => {
  assert.match(mfaMessage('mfa_factor_not_found'), /scan the new QR code/)
  assert.equal(mfaMessage('mfa_verification_failed'), '')
})
