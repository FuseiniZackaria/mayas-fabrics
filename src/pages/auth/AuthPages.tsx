import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ForgotForm, RegisterForm, SignInForm } from '../../components/auth/forms'
import { useCaptcha } from '../../components/auth/Captcha'
import { Done, GoogleButton, PasswordField, Problem, StrengthMeter } from '../../components/auth/parts'
import {
  AuthProblem, endRecovery, finishAuthRedirect, finishPasswordReset, getUser, inRecovery, isDemo, LinkProblem, mfaLevel,
  rememberNext, resendConfirmation, verifyMfa, type LinkTrouble,
} from '../../lib/db'
import { leakCount, passwordProblem } from '../../lib/password'
import { safeNext } from '../../lib/safeNext'
import { useShop } from '../../lib/shop'
import { useTitle } from '../../lib/util'

function Shell({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  useTitle(title)
  return (
    <div className="wrap max-w-md pt-8 pb-4 sm:pt-12">
      <h1 className="text-4xl leading-tight">{title}</h1>
      {intro && <div className="mt-3 text-lg text-soft">{intro}</div>}
      <div className="mt-7">{children}</div>
    </div>
  )
}

const useNext = () => safeNext(useSearchParams()[0].get('next'))

export function Login() {
  const { user, userReady, keepForRedirect } = useShop()
  const next = useNext(), go = useNavigate()
  if (userReady && user) return <Navigate to={next} replace />
  return (
    <Shell title="Sign in" intro="Your account keeps your orders and favourites together.">
      <div className="mb-4"><GoogleButton next={next} before={keepForRedirect} /></div>
      <SignInForm done={() => go(next, { replace: true })}
        forgot={<Link to="/forgot-password" className="link">Forgot your password?</Link>}
        after={<Link to={`/register?next=${encodeURIComponent(next)}`} className="link">Create an account</Link>} />
    </Shell>
  )
}

export function Register() {
  const { user, userReady, keepForRedirect } = useShop()
  const next = useNext(), go = useNavigate()
  if (userReady && user) return <Navigate to={next} replace />
  return (
    <Shell title="Create an account" intro="It takes a minute. We will send a link to confirm your email.">
      <div className="mb-4"><GoogleButton next={next} before={keepForRedirect} /></div>
      <RegisterForm next={next} done={() => go(next, { replace: true })}
        after={<p>Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`} className="link">Sign in</Link></p>} />
    </Shell>
  )
}

export function ForgotPassword() {
  return (
    <Shell title="Forgot your password?" intro="Enter your email and we will send you a link to choose a new one.">
      <ForgotForm after={<Link to="/login" className="link">Back to sign in</Link>} />
    </Shell>
  )
}

/** After registering: check your email, with a resend button that waits 60 seconds between sends. */
export function VerifyEmail() {
  const [q] = useSearchParams()
  const [email, setEmail] = useState(q.get('email') ?? '')
  const captcha = useCaptcha()
  const [wait, setWait] = useState(60), [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t) }, [wait])
  const expired = q.get('problem') === 'expired'
  const resend = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(''); setNote('')
    try { await resendConfirmation(email.trim().toLowerCase(), captcha.token || undefined); setNote('If that account still needs confirming, a new link is on its way.'); setWait(60) }
    catch (x) { setError((x as Error).message); const w = (x as AuthProblem).wait; if (w) setWait(w) }
    captcha.reset(); setBusy(false)
  }
  return (
    <Shell title={expired ? 'That link has expired' : 'Check your email'}
      intro={expired ? 'Links work once, for a limited time. Ask for a new one below.' : <>If this email can be used, we have sent a link to confirm it. Open it on this device to finish. Check your spam folder too.</>}>
      <form onSubmit={resend} className="space-y-4">
        <label className="block"><span className="label">Email</span><input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" /></label>
        {captcha.widget}
        <Problem>{error}</Problem>
        <Done>{note}</Done>
        <button disabled={busy || wait > 0 || !captcha.ready || !email} className="btn-line w-full" aria-describedby="wait">
          {wait > 0 && !expired ? `Send again in ${wait} s` : 'Send the link again'}
        </button>
        <p id="wait" className="sr-only" aria-live="polite">{wait > 0 && !expired ? `You can ask again in ${wait} seconds.` : 'You can ask for a new link now.'}</p>
      </form>
      <p className="mt-6">Already confirmed? <Link to="/login" className="link">Sign in</Link></p>
    </Shell>
  )
}

const troubleText: Record<LinkTrouble, [string, string]> = {
  expired: ['This link has expired or was already used', 'Each link works once, for a limited time. Ask for a new one.'],
  'other-browser': ['Open the link on the same device', 'For your safety, this link only works in the browser where you asked for it. Open it there, or sign in again.'],
  cancelled: ['Sign-in was cancelled', 'Nothing was changed. You can try again.'],
  failed: ['That did not work', 'The link may be incomplete. Try again, or ask for a new link.'],
}

/** Where email links and Google send people back to. Finishes sign-in, then goes on safely. */
export function AuthCallback() {
  const loc = useLocation(), go = useNavigate()
  const { setUser } = useShop()
  const [trouble, setTrouble] = useState<LinkTrouble | null>(null)
  useTitle('Signing you in')
  useEffect(() => {
    let gone = false
    finishAuthRedirect(loc.search, loc.hash).then(
      async ({ next, recovery }) => {
        if (gone) return
        setUser(await getUser())
        go(recovery ? '/reset-password' : next, { replace: true })
      },
      (e) => !gone && setTrouble(e instanceof LinkProblem ? e.kind : 'failed'),
    )
    return () => { gone = true }
    // Runs once for this page visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!trouble) return <p className="wrap py-20" role="status">Signing you in…</p>
  const [head, body] = troubleText[trouble]
  return (
    <Shell title={head} intro={body}>
      <div className="flex flex-wrap gap-3">
        <Link to="/login" className="btn-main">Sign in</Link>
        <Link to="/forgot-password" className="btn-line">New password link</Link>
        <Link to="/verify-email?problem=expired" className="btn-line">New confirmation link</Link>
      </div>
    </Shell>
  )
}

/** Choose a new password. Only shown during a real recovery session from a reset link. */
export function ResetPassword() {
  const { user, userReady } = useShop()
  const [state, setState] = useState<'checking' | 'code' | 'form' | 'done' | 'ended'>('checking')
  const [factor, setFactor] = useState(''), [code, setCode] = useState('')
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useTitle('Choose a new password')
  useEffect(() => {
    if (!userReady) return
    if (isDemo || !user || !inRecovery()) { if (state !== 'done') setState('ended'); return }
    if (state !== 'checking') return
    // With an authenticator app on the account, the code comes first.
    mfaLevel().then((m) => {
      if (m.next === 'aal2' && m.current !== 'aal2' && m.factors[0]) { setFactor(m.factors[0].id); setState('code') } else setState('form')
    }, () => setState('form'))
  }, [user, userReady, state])

  const sendCode = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await verifyMfa(factor, code); setState('form') } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  const save = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    const bad = passwordProblem(pw)
    if (bad) return setError(bad)
    if (pw !== pw2) return setError('The two passwords are not the same.')
    setBusy(true)
    if (await leakCount(pw)) { setBusy(false); return setError('This password has appeared in a data leak on another website. Please choose a different one.') }
    try { await finishPasswordReset(pw); setState('done') }
    catch (x) { setError((x as Error).message); if ((x as AuthProblem).code === 'expired') setState('ended') }
    setBusy(false)
  }

  if (state === 'checking') return <p className="wrap py-20" role="status">One moment…</p>
  if (state === 'ended') return (
    <Shell title="This reset link has ended" intro="For your safety, a reset link works once and only for a short time. Ask for a new one.">
      <Link to="/forgot-password" onClick={endRecovery} className="btn-main">Send me a new link</Link>
    </Shell>
  )
  if (state === 'done') return (
    <Shell title="Your password is changed" intro="You are signed in here. Any other devices that were signed in have been signed out.">
      <Link to="/account" className="btn-main">Go to your account</Link>
    </Shell>
  )
  if (state === 'code') return (
    <Shell title="Enter your code" intro="Your account uses an authenticator app. Enter the 6-digit code from it.">
      <form onSubmit={sendCode} className="space-y-4">
        <label className="block"><span className="label">6-digit code</span><input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="\s*\d{3}\s*\d{3}\s*" required maxLength={8} className="field text-2xl tracking-[.3em]" /></label>
        <Problem>{error}</Problem>
        <button disabled={busy} className="btn-sun w-full">{busy ? 'Checking…' : 'Continue'}</button>
      </form>
    </Shell>
  )
  return (
    <Shell title="Choose a new password">
      <form onSubmit={save} className="space-y-4">
        <input type="email" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
        <PasswordField name="password" label="New password" autoComplete="new-password" value={pw} onChange={setPw} hint={<StrengthMeter pw={pw} name={user?.name} email={user?.email} />} />
        <PasswordField name="password2" label="Type it again" autoComplete="new-password" value={pw2} onChange={setPw2} invalid={!!pw2 && pw !== pw2} />
        <Problem>{error}</Problem>
        <button disabled={busy} className="btn-sun w-full">{busy ? 'Saving…' : 'Save my new password'}</button>
      </form>
    </Shell>
  )
}

/** Wraps pages that need a signed-in customer. Waits for the session check, so nothing private flashes on screen. */
export function RequireUser({ children }: { children: ReactNode }) {
  const { user, userReady } = useShop()
  const loc = useLocation()
  if (!userReady) return <p className="wrap py-20" role="status" aria-busy="true">Loading…</p>
  if (!user) {
    const next = loc.pathname + loc.search
    rememberNext(next)
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }
  return <>{children}</>
}
