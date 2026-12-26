/** Pages that sign someone in. Sending a person back to one of these after signing in would loop. */
const AUTH_PAGES = ['/login', '/register', '/verify-email', '/forgot-password', '/reset-password', '/auth/callback']

/**
 * Where to go after signing in. Accepts only a path inside this site that starts with a single "/".
 * Anything else (another website, "//", backslashes, encoded tricks, control characters, javascript:) gives the fallback.
 */
export function safeNext(raw: unknown, fallback = '/account'): string {
  if (typeof raw !== 'string' || !raw || raw.length > 512) return fallback
  // Decode a few times, so "%2F%2F" or "%252F" cannot hide a second slash.
  let s = raw
  for (let i = 0; i < 3; i++) {
    let d: string
    try { d = decodeURIComponent(s) } catch { return fallback }
    if (d === s) break
    s = d
  }
  for (const v of [raw, s]) {
    if (!v.startsWith('/') || v.startsWith('//')) return fallback
    if (/[\\\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v)) return fallback
    if (/^\/+[a-z][a-z0-9+.-]*:/i.test(v)) return fallback
  }
  let url: URL
  try { url = new URL(s, 'https://example.invalid') } catch { return fallback }
  if (url.origin !== 'https://example.invalid') return fallback
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (AUTH_PAGES.includes(path.toLowerCase())) return fallback
  return url.pathname + url.search + url.hash
}

export { AUTH_PAGES }
