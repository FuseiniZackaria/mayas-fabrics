/** Password rules and helpers. No odd character mixes are forced: length matters most. */

export const MIN = 8
/** Supabase stores passwords with bcrypt, which reads at most 72 bytes. */
export const MAX_BYTES = 72

export type Strength = { level: 0 | 1 | 2 | 3 | 4; word: 'Too short' | 'Weak' | 'Fair' | 'Good' | 'Strong'; tip: string }

const bytes = (s: string) => new TextEncoder().encode(s).length

/** The reason a password cannot be used, or '' when it is fine. */
export function passwordProblem(pw: string): string {
  if (pw.length < MIN) return `Use at least ${MIN} characters.`
  if (bytes(pw) > MAX_BYTES) return 'Use 72 characters or fewer. Emoji and some letters count as more than one.'
  return ''
}

const COMMON = ['password', 'passw0rd', 'qwerty', 'azerty', 'letmein', 'welcome', 'iloveyou', 'admin', 'abc123', 'monkey', 'dragon',
  'football', 'baseball', 'sunshine', 'princess', 'mayasfabrics', 'mayafabrics', 'fabrics', 'accra', 'ghana']

/** Words from the person's own name and email that should not be inside their password. */
export function personalWords(name = '', email = ''): string[] {
  const local = email.split('@')[0] ?? ''
  return [...new Set([...name.split(/[^\p{L}\p{N}]+/u), ...local.split(/[^\p{L}\p{N}]+/u), local])]
    .map((w) => w.toLowerCase()).filter((w) => w.length >= 3)
}

function sequence(s: string): boolean {
  // "1234", "abcd", "4321", or one character repeated
  if (/^(.)\1+$/.test(s)) return true
  let up = 0, down = 0
  for (let i = 1; i < s.length; i++) {
    const d = s.charCodeAt(i) - s.charCodeAt(i - 1)
    if (d === 1) up++; else if (d === -1) down++
  }
  return up >= s.length - 2 || down >= s.length - 2
}

export function strength(pw: string, name = '', email = ''): Strength {
  if (pw.length < MIN) return { level: 0, word: 'Too short', tip: `Use at least ${MIN} characters.` }
  const low = pw.toLowerCase()
  const mine = personalWords(name, email).find((w) => low.includes(w))
  if (mine) return { level: 1, word: 'Weak', tip: 'Do not use your name or email in your password.' }
  if (COMMON.some((w) => low.replace(/[^a-z0-9]/g, '').includes(w)) || sequence(low)) return { level: 1, word: 'Weak', tip: 'This is easy to guess. Try a few unrelated words.' }
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(pw)).length
  const unique = new Set(pw).size
  let score = pw.length >= 16 ? 4 : pw.length >= 12 ? 3 : pw.length >= 10 ? 2 : 1
  if (kinds >= 3 && score < 4) score++
  if (unique < 5) score = Math.min(score, 1)
  const level = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4
  const word = (['Weak', 'Fair', 'Good', 'Strong'] as const)[level - 1]
  const tip = level >= 3 ? 'Good choice.' : 'Longer is stronger. A short sentence works well.'
  return { level, word, tip }
}

/**
 * How many times this password appears in known data leaks, using Have I Been Pwned.
 * Only the first 5 characters of its SHA-1 hash leave the browser, with padding so the reply size gives nothing away.
 * Returns null when the service cannot be reached, so the person can still continue.
 */
export async function leakCount(pw: string, fetchFn: typeof fetch = fetch): Promise<number | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw))
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
    const prefix = hex.slice(0, 5), suffix = hex.slice(5)
    const res = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(5000), referrerPolicy: 'no-referrer', credentials: 'omit',
    })
    if (!res.ok) return null
    for (const line of (await res.text()).split('\n')) {
      const [s, c] = line.trim().split(':')
      if (s?.toUpperCase() === suffix) return Number(c) || 0   // padded lines have a count of 0
    }
    return 0
  } catch {
    return null
  }
}
