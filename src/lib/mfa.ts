/**
 * While one call is running, further calls get its result instead of starting again. React can mount the setup
 * screen twice at once in development; a second setup would delete the QR code the first one is showing.
 */
export function oneAtATime<A extends unknown[], T>(run: (...a: A) => Promise<T>): (...a: A) => Promise<T> {
  let running: Promise<T> | null = null
  return (...a) => running ??= run(...a).finally(() => { running = null })
}

/** Plain words for authenticator problems that a new code cannot fix. Empty for anything else. */
export function mfaMessage(code: string): string {
  if (code === 'mfa_factor_not_found') return 'This setup code is no longer valid. Delete the Maya’s Fabrics entry you just added in your authenticator app, refresh this page, and scan the new QR code.'
  if (code === 'mfa_factor_name_conflict') return 'Setup was started twice. Wait one minute, then refresh this page.'
  if (code === 'mfa_ip_address_mismatch') return 'Your internet connection changed during the check. Turn off any VPN, stay on one network, refresh this page and try again.'
  if (code === 'mfa_totp_enroll_not_enabled' || code === 'mfa_totp_verify_not_enabled') return 'Authenticator apps are turned off for this shop. Turn on both enrolling and verifying in Supabase, under Authentication > Multi-Factor.'
  return ''
}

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
