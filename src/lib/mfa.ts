type Failure = { code?: string; message?: string; status?: number }

/**
 * Tries a code against each authenticator until one accepts it, so a backup works as well as the first one.
 * Only a wrong code moves on to the next. Anything else (too many tries, no connection) stops at once.
 * Returns null when a code was accepted, or the problem.
 */
export async function tryEachFactor(ids: string[], verify: (id: string) => Promise<Failure | null>): Promise<Failure | null> {
  let last: Failure = { code: 'mfa_verification_failed' }
  for (const id of ids) {
    const e = await verify(id)
    if (!e) return null
    if (e.code !== 'mfa_verification_failed') return e
    last = e
  }
  return last
}
