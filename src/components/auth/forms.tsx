import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthProblem, isDemo, resendConfirmation, resetPassword, signInShopper, signUpShopper } from '../../lib/db'
import { leakCount, passwordProblem } from '../../lib/password'
import { useShop } from '../../lib/shop'
import { useCaptcha } from './Captcha'
import { Done, PasswordField, Problem, StrengthMeter } from './parts'

const clean = (v: FormDataEntryValue | null) => String(v ?? '').trim()
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254

/** Sign in with email and password. */
export function SignInForm({ done, forgot, after }: { done: () => void; forgot: ReactNode; after?: ReactNode }) {
  const { setUser } = useShop()
  const captcha = useCaptcha()
  const [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(''), [email, setEmail] = useState('')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), mail = clean(f.get('email')).toLowerCase()
    setBusy(true); setError(''); setNote(''); setUnconfirmed('')
    try { setUser(await signInShopper(mail, String(f.get('password') ?? ''), captcha.token || undefined)); done() }
    catch (x) {
      const p = x as AuthProblem
      setError(p.message)
      if (p.code === 'unconfirmed') setUnconfirmed(mail)
    }
    captcha.reset(); setBusy(false)
  }
  const resend = async () => {
    setBusy(true); setError('')
    try { await resendConfirmation(unconfirmed, captcha.token || undefined); setNote('If that account still needs confirming, a new link is on its way. Check your spam folder too.'); setUnconfirmed('') }
    catch (x) { setError((x as Error).message) }
    captcha.reset(); setBusy(false)
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate={false}>
      <label className="block"><span className="label">Email</span>
        <input name="email" type="email" required maxLength={254} autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" /></label>
      <PasswordField name="password" label="Password" autoComplete="current-password" />
      {captcha.widget}
      <Problem>{error}</Problem>
      {unconfirmed && <button type="button" onClick={resend} disabled={busy || !captcha.ready} className="btn-line w-full">Send the confirmation link again</button>}
      <Done>{note}</Done>
      <button disabled={busy || !captcha.ready} className="btn-sun w-full">{busy ? 'One moment…' : 'Sign in'}</button>
      {isDemo && <p className="text-sm text-soft">Demo: accounts stay in this browser. Any password works for an account made here.</p>}
      <div className="flex flex-wrap justify-between gap-3">{forgot}{after}</div>
    </form>
  )
}

/** Create an account. Always ends with "check your email", whether or not the email already has an account. */
export function RegisterForm({ next, done, after }: { next: string; done: () => void; after?: ReactNode }) {
  const { setUser } = useShop()
  const go = useNavigate()
  const captcha = useCaptcha()
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState('')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), mail = email.trim().toLowerCase(), who = name.trim()
    setError('')
    if (!who || who.length > 60) return setError('Enter your name, up to 60 characters.')
    if (!emailOk(mail)) return setError('Enter a full email address, like ama@example.com.')
    const bad = passwordProblem(pw)
    if (bad) return setError(bad)
    if (pw !== pw2) return setError('The two passwords are not the same.')
    if (!f.get('agree')) return setError('Tick the box to agree to the terms and privacy policy.')
    setBusy(true)
    const leaks = await leakCount(pw)
    if (leaks) { setBusy(false); return setError('This password has appeared in a data leak on another website, so it is not safe to use. Please choose a different one. Your password was not sent anywhere to check this.') }
    try {
      const user = await signUpShopper(who, mail, pw, captcha.token || undefined, next)
      if (user) { setUser(user); done() } else go(`/verify-email?email=${encodeURIComponent(mail)}`)
    } catch (x) { setError((x as Error).message) }
    captcha.reset(); setBusy(false)
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className="label">Your name</span><input name="name" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="field" /></label>
      <label className="block"><span className="label">Email</span><input name="email" type="email" required maxLength={254} autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" /></label>
      <PasswordField name="password" label="Password" autoComplete="new-password" value={pw} onChange={setPw} hint={<StrengthMeter pw={pw} name={name} email={email} />} />
      <PasswordField name="password2" label="Type the password again" autoComplete="new-password" value={pw2} onChange={setPw2} invalid={!!pw2 && pw !== pw2}
        hint={pw2 && pw !== pw2 ? <span className="font-semibold text-[#8c1d18]">The two passwords are not the same yet.</span> : undefined} />
      <label className="flex items-start gap-3">
        <input type="checkbox" name="agree" required className="mt-1 h-5 w-5 shrink-0 accent-navy" />
        <span>I agree to the <Link to="/terms" target="_blank" className="link">terms</Link> and the <Link to="/privacy" target="_blank" className="link">privacy policy</Link>.</span>
      </label>
      {captcha.widget}
      <Problem>{error}</Problem>
      <button disabled={busy || !captcha.ready} className="btn-sun w-full">{busy ? 'One moment…' : 'Create account'}</button>
      {after}
    </form>
  )
}

/** Ask for a password reset link. Same message whether or not the email has an account. */
export function ForgotForm({ after }: { after?: ReactNode }) {
  const captcha = useCaptcha()
  const [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const mail = clean(new FormData(e.currentTarget).get('email')).toLowerCase()
    if (!emailOk(mail)) return setError('Enter a full email address, like ama@example.com.')
    setBusy(true); setError(''); setNote('')
    try { await resetPassword(mail, captcha.token || undefined); setNote('If that email has an account, a link to choose a new password is on its way. It works for one hour. Check your spam folder too.') }
    catch (x) { setError((x as Error).message) }
    captcha.reset(); setBusy(false)
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className="label">Email</span><input name="email" type="email" required maxLength={254} autoComplete="email" inputMode="email" className="field" /></label>
      {captcha.widget}
      <Problem>{error}</Problem>
      <Done>{note}</Done>
      <button disabled={busy || !captcha.ready} className="btn-sun w-full">{busy ? 'One moment…' : 'Send the link'}</button>
      {after}
    </form>
  )
}
