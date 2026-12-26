import { useId, useState, type ReactNode } from 'react'
import { isDemo, signInWithGoogle } from '../../lib/db'
import { strength } from '../../lib/password'

/** Password box with a Show / Hide button. Pasting and password managers work as normal. */
export function PasswordField({ name, label, autoComplete, value, onChange, hint, invalid }: {
  name: string; label: string; autoComplete: 'current-password' | 'new-password'; value?: string
  onChange?: (v: string) => void; hint?: ReactNode; invalid?: boolean
}) {
  const [show, setShow] = useState(false)
  const id = useId(), hintId = `${id}-hint`
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input id={id} name={name} type={show ? 'text' : 'password'} required autoComplete={autoComplete} maxLength={200}
          value={value} onChange={onChange && ((e) => onChange(e.target.value))} aria-describedby={hint ? hintId : undefined}
          aria-invalid={invalid || undefined} spellCheck={false} autoCapitalize="none" className="field pr-24" />
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show} aria-controls={id}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute inset-y-1 right-1 rounded-md px-3 text-sm font-semibold text-navy hover:bg-mist">{show ? 'Hide' : 'Show'}</button>
      </div>
      {hint && <div id={hintId} className="mt-1.5 text-sm text-soft">{hint}</div>}
    </div>
  )
}

const tone = ['bg-line', 'bg-[#b3261e]', 'bg-orange', 'bg-gold', 'bg-leaf']
/** Strength in words and colour. Notices the person's own name or email inside the password. */
export function StrengthMeter({ pw, name, email }: { pw: string; name?: string; email?: string }) {
  const s = strength(pw, name, email)
  if (!pw) return <span>Use at least 8 characters. A short sentence is easy to remember and hard to guess.</span>
  return (
    <span className="block" aria-live="polite">
      <span className="mb-1 flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= s.level ? tone[s.level] : 'bg-line'}`} />)}
      </span>
      <span><strong className="text-ink">Strength: {s.word}.</strong> {s.tip}</span>
    </span>
  )
}

export const Problem = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="rounded-md bg-[#fdecea] px-4 py-3 font-semibold text-[#8c1d18]">{children}</p> : null

export const Done = ({ children }: { children: ReactNode }) =>
  children ? <p role="status" className="rounded-md bg-[#e7f4ec] px-4 py-3 font-semibold text-leaf">{children}</p> : null

/** "Continue with Google". Hidden in demo mode, where it cannot work. */
export function GoogleButton({ next, before }: { next: string; before?: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  if (isDemo) return null
  const go = async () => {
    setBusy(true); setError('')
    try { before?.(); await signInWithGoogle(next) } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <div className="space-y-3">
      <button type="button" onClick={go} disabled={busy} className="btn-line w-full gap-3">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.400h6.500a5.500 5.500 0 0 1-2.400 3.600v3h3.900c2.300-2.100 3.500-5.200 3.500-8.700z" /><path fill="#34A853" d="M12 24c3.200 0 6-1.100 8-2.900l-3.900-3c-1.100.7-2.500 1.200-4.100 1.200-3.100 0-5.800-2.100-6.700-5H1.300v3.100A12 12 0 0 0 12 24z" /><path fill="#FBBC05" d="M5.300 14.300a7.200 7.200 0 0 1 0-4.600V6.600H1.300a12 12 0 0 0 0 10.800z" /><path fill="#EA4335" d="M12 4.800c1.800 0 3.300.6 4.600 1.800l3.400-3.400A12 12 0 0 0 1.300 6.600l4 3.100c.9-2.900 3.600-4.900 6.700-4.900z" /></svg>
        {busy ? 'Opening Google…' : 'Continue with Google'}
      </button>
      <Problem>{error}</Problem>
      <p className="flex items-center gap-3 text-sm text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or use your email</p>
    </div>
  )
}
