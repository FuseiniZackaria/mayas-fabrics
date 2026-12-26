/**
 * Security headers for every page. Used by `npm run preview`, and copied into vercel.json for the live site
 * (a test checks the two match). Allow only what the site really uses.
 */
export function contentSecurityPolicy(supabaseUrl: string): string {
  const supabase = supabaseUrl.replace(/\/+$/, '')
  const turnstile = 'https://challenges.cloudflare.com'
  return [
    "default-src 'self'",
    `script-src 'self' ${turnstile}`,
    // React sets some styles through the style attribute (for example the 3D tilt on cards).
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase}`.trim(),
    "media-src 'self' blob:",
    "font-src 'self'",
    `connect-src 'self' ${supabase} https://api.pwnedpasswords.com`.replace(/ {2,}/g, ' '),
    `frame-src ${turnstile} https://www.google.com https://maps.google.com`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ')
}

export function securityHeaders(supabaseUrl: string, reportOnly = false): Record<string, string> {
  return {
    [reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy']: contentSecurityPolicy(supabaseUrl),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  }
}
