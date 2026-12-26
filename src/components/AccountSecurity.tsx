import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  changeEmail, changeName, changePassword, confirmPassword, deleteMyAccount, getUser, isDemo, secondsSinceSignIn,
  sendSecurityCode, setPasswordWithCode, signInWithGoogle, signOutEverywhere,
} from '../lib/db'
import { leakCount, passwordProblem } from '../lib/password'
import { useShop } from '../lib/shop'
import { useCaptcha } from './auth/Captcha'
import { Done, PasswordField, Problem, StrengthMeter } from './auth/parts'

/** One part of the security section. Its form is only built when opened, so robot checks load only when needed. */
function Part({ title, summary, children }: { title: string; summary: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="border-b border-line py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-sans text-lg font-bold text-navy">{title}</h3><p className="text-soft">{summary}</p></div>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-line min-h-11 py-2">{open ? 'Close' : 'Change'}</button>
      </div>
      {open && <div className="mt-5 max-w-md">{children(() => setOpen(false))}</div>}
    </section>
  )
}

function useBusy() {
  const [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const run = async (job: () => Promise<string | void>) => {
    setBusy(true); setError(''); setNote('')
    try { const m = await job(); if (m) setNote(m) } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  return { error, setError, note, busy, run }
}

export default function AccountSecurity() {
  const { user, setUser, leave } = useShop()
  const go = useNavigate()
  if (!user) return null
  const hasPassword = isDemo || (user.providers ?? []).includes('email')
  return (
    <section aria-labelledby="security" className="mt-14">
      <h2 id="security" className="text-3xl">Account and security</h2>
      <Part title="Your name" summary={user.name}>{(close) => <NameForm close={close} />}</Part>
      <Part title="Password" summary={hasPassword ? 'Change your password' : 'You sign in with Google. You can add a password too.'}>
        {() => (hasPassword ? <PasswordForm /> : <CodePasswordForm />)}
      </Part>
      <Part title="Email" summary={user.email}>{() => <EmailForm hasPassword={hasPassword} />}</Part>
      <section className="border-b border-line py-5">
        <h3 className="font-sans text-lg font-bold text-navy">Signing out</h3>
        <p className="text-soft">“Sign out” leaves you signed in on your other devices. Use the second button if you lost a phone or used a shared computer.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={async () => { await leave(); go('/') }} className="btn-line">Sign out on this device</button>
          <button type="button" onClick={async () => { await signOutEverywhere(); setUser(null); go('/') }} className="btn-line">Sign out on all devices</button>
        </div>
      </section>
      <Part title="Delete my account" summary="Removes your login and favourites.">{() => <DeleteForm hasPassword={hasPassword} />}</Part>
    </section>
  )
}

function NameForm({ close }: { close: () => void }) {
  const { user, setUser } = useShop()
  const b = useBusy()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
    if (!name || name.length > 60) return b.setError('Enter your name, up to 60 characters.')
    void b.run(async () => { await changeName(name); setUser(await getUser()); close() })
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className="label">Your name</span><input name="name" defaultValue={user?.name} required maxLength={60} autoComplete="name" className="field" /></label>
      <Problem>{b.error}</Problem>
      <button disabled={b.busy} className="btn-main">Save</button>
    </form>
  )
}

function PasswordForm() {
  const { user } = useShop()
  const captcha = useCaptcha()
  const b = useBusy()
  const [pw, setPw] = useState('')
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), current = String(f.get('current') ?? ''), again = String(f.get('again') ?? '')
    const bad = passwordProblem(pw)
    if (bad) return b.setError(bad)
    if (pw !== again) return b.setError('The two new passwords are not the same.')
    if (pw === current) return b.setError('Choose a password that is different from your current one.')
    void b.run(async () => {
      if (await leakCount(pw)) throw new Error('This password has appeared in a data leak on another website. Please choose a different one.')
      try { await changePassword(user!.email, current, pw, captcha.token || undefined) } finally { captcha.reset() }
      ;(e.target as HTMLFormElement).reset(); setPw('')
      return 'Your password is changed. Your other devices have been signed out.'
    })
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <input type="email" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
      <PasswordField name="current" label="Current password" autoComplete="current-password" />
      <PasswordField name="next" label="New password" autoComplete="new-password" value={pw} onChange={setPw} hint={<StrengthMeter pw={pw} name={user?.name} email={user?.email} />} />
      <PasswordField name="again" label="Type the new password again" autoComplete="new-password" />
      {captcha.widget}
      <Problem>{b.error}</Problem>
      <Done>{b.note}</Done>
      <button disabled={b.busy || !captcha.ready} className="btn-main">{b.busy ? 'Saving…' : 'Change password'}</button>
    </form>
  )
}

/** Google-only accounts have no password to check, so Supabase emails a one-time code first. */
function CodePasswordForm() {
  const { user } = useShop()
  const b = useBusy()
  const [sent, setSent] = useState(false), [pw, setPw] = useState('')
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const code = String(new FormData(e.currentTarget).get('code') ?? '')
    const bad = passwordProblem(pw)
    if (bad) return b.setError(bad)
    void b.run(async () => {
      if (await leakCount(pw)) throw new Error('This password has appeared in a data leak on another website. Please choose a different one.')
      await setPasswordWithCode(code, pw)
      return 'Your password is saved. You can now sign in with Google or with your email and password.'
    })
  }
  if (!sent) return (
    <div className="space-y-4">
      <p>We will email a code to {user?.email} to make sure it is you.</p>
      <Problem>{b.error}</Problem>
      <button type="button" disabled={b.busy} onClick={() => b.run(async () => { await sendSecurityCode(); setSent(true) })} className="btn-main">Email me a code</button>
    </div>
  )
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className="label">Code from the email</span><input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={10} className="field" /></label>
      <input type="email" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
      <PasswordField name="next" label="New password" autoComplete="new-password" value={pw} onChange={setPw} hint={<StrengthMeter pw={pw} name={user?.name} email={user?.email} />} />
      <Problem>{b.error}</Problem>
      <Done>{b.note}</Done>
      <button disabled={b.busy} className="btn-main">Save password</button>
    </form>
  )
}

/** Before changing the email or deleting the account: the password again, or a fresh Google sign-in. */
function ProveItsYou({ hasPassword }: { hasPassword: boolean }) {
  return hasPassword
    ? <PasswordField name="current" label="Your password, to confirm it is you" autoComplete="current-password" />
    : <p className="text-soft">Because you sign in with Google, we may ask you to sign in with Google again first.</p>
}
async function proveIt(hasPassword: boolean, email: string, password: string, captchaToken?: string) {
  if (hasPassword) return confirmPassword(email, password, captchaToken)
  if ((await secondsSinceSignIn()) > 600) {
    await signInWithGoogle('/account')
    throw new Error('Taking you to Google to confirm it is you…')
  }
}

function EmailForm({ hasPassword }: { hasPassword: boolean }) {
  const { user } = useShop()
  const captcha = useCaptcha(hasPassword)
  const b = useBusy()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), email = String(f.get('email') ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return b.setError('Enter a full email address.')
    if (email === user?.email) return b.setError('That is already your email.')
    void b.run(async () => {
      try { await proveIt(hasPassword, user!.email, String(f.get('current') ?? ''), captcha.token || undefined) } finally { captcha.reset() }
      await changeEmail(email)
      return 'We sent a link to your old and your new email. Your email changes once you open them.'
    })
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className="label">New email</span><input name="email" type="email" required maxLength={254} autoComplete="email" className="field" /></label>
      <ProveItsYou hasPassword={hasPassword} />
      {captcha.widget}
      <Problem>{b.error}</Problem>
      <Done>{b.note}</Done>
      <button disabled={b.busy || !captcha.ready} className="btn-main">Change email</button>
    </form>
  )
}

function DeleteForm({ hasPassword }: { hasPassword: boolean }) {
  const { user, setUser } = useShop()
  const go = useNavigate()
  const captcha = useCaptcha(hasPassword)
  const b = useBusy()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (String(f.get('confirm') ?? '').trim().toUpperCase() !== 'DELETE') return b.setError('Type DELETE in the box to confirm.')
    void b.run(async () => {
      try { await proveIt(hasPassword, user!.email, String(f.get('current') ?? ''), captcha.token || undefined) } finally { captcha.reset() }
      await deleteMyAccount()
      setUser(null)
      go('/', { replace: true })
    })
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-md bg-mist p-4">
        <p className="font-semibold text-navy">What happens</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Your login and your favourites are removed. This cannot be undone.</li>
          <li>Your past orders stay in the shop’s records, because the shop must keep sales records. They are no longer linked to an account.</li>
          <li>Ratings you gave stay on the products, under the name you gave.</li>
        </ul>
      </div>
      <ProveItsYou hasPassword={hasPassword} />
      <label className="block"><span className="label">Type DELETE to confirm</span><input name="confirm" required autoComplete="off" className="field" /></label>
      {captcha.widget}
      <Problem>{b.error}</Problem>
      <button disabled={b.busy || !captcha.ready} className="btn-main bg-[#8c1d18] hover:bg-[#6d1612]">{b.busy ? 'Deleting…' : 'Delete my account'}</button>
    </form>
  )
}
