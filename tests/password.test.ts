import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { leakCount, passwordProblem, strength } from '../src/lib/password.ts'

test('length rules: 8 to 72, spaces and symbols allowed', () => {
  assert.match(passwordProblem('short'), /at least 8/)
  assert.equal(passwordProblem('eight ch'), '')
  assert.equal(passwordProblem('a'.repeat(72)), '')
  assert.match(passwordProblem('a'.repeat(73)), /72/)
  assert.match(passwordProblem('é'.repeat(40)), /72/) // 80 bytes
  assert.equal(passwordProblem('blue kente & lace!'), '')
})

test('strength uses words as well as a level', () => {
  assert.equal(strength('abc').word, 'Too short')
  assert.equal(strength('password123').word, 'Weak')
  assert.equal(strength('12345678').word, 'Weak')
  assert.equal(strength('aaaaaaaaaa').word, 'Weak')
  assert.equal(strength('tl5vqmhz').word, 'Weak')
  assert.equal(strength('tl5vqmhzpw').word, 'Fair')
  assert.equal(strength('Tl5vqmhzpw!').word, 'Good')
  assert.equal(strength('purple goat sings in kumasi').word, 'Strong')
})

test('strength notices the person’s own name or email', () => {
  assert.equal(strength('Akosua-river-2026', 'Akosua Mensah', 'ak@x.com').word, 'Weak')
  assert.equal(strength('mensahisgreat!!', 'Akosua Mensah').word, 'Weak')
  assert.equal(strength('kofi.boateng99x', 'Kofi', 'kofi.boateng@example.com').word, 'Weak')
  assert.notEqual(strength('quiet harbour lamps', 'Akosua Mensah', 'ak@x.com').word, 'Weak')
})

test('leak check sends only the first 5 hash characters, with padding', async () => {
  const pw = 'correct horse battery staple'
  const hex = createHash('sha1').update(pw).digest('hex').toUpperCase()
  let url = '', headers: Headers | undefined
  const fake = (async (u: string, init: RequestInit) => {
    url = u; headers = new Headers(init.headers)
    return new Response(`0000000000000000000000000000000000A:0\n${hex.slice(5)}:42\n`)
  }) as unknown as typeof fetch
  assert.equal(await leakCount(pw, fake), 42)
  assert.equal(url, `https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`)
  assert.ok(!url.includes(hex.slice(5)), 'the rest of the hash is never sent')
  assert.ok(!url.includes(pw) && !url.includes(encodeURIComponent(pw)), 'the password is never sent')
  assert.equal(headers?.get('Add-Padding'), 'true')
})

test('leak check: not found gives 0, padded lines count as 0', async () => {
  const pw = 'some unlisted phrase'
  const hex = createHash('sha1').update(pw).digest('hex').toUpperCase()
  const fake = (async () => new Response(`${hex.slice(5)}:0\nABC:5\n`)) as unknown as typeof fetch
  assert.equal(await leakCount(pw, fake), 0)
  const none = (async () => new Response('ABC:5\n')) as unknown as typeof fetch
  assert.equal(await leakCount(pw, none), 0)
})

test('leak check lets the person continue when the service is down', async () => {
  const down = (async () => { throw new Error('offline') }) as unknown as typeof fetch
  assert.equal(await leakCount('anything long', down), null)
  const err = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
  assert.equal(await leakCount('anything long', err), null)
})
