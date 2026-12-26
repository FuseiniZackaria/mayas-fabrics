import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Problem, Done } from '../../components/auth/parts'
import { addStaff, getTeam, mfaLevel, removeStaff, verifyMfa } from '../../lib/db'
import type { TeamMember } from '../../lib/types'

/** Owner only. Every change asks for a fresh code from the authenticator app; the server checks it too. */
export default function Staff() {
  const [team, setTeam] = useState<TeamMember[] | null>(null)
  const [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const [code, setCode] = useState(''), [email, setEmail] = useState('')
  const load = useCallback(() => getTeam().then(setTeam, (x) => setError((x as Error).message)), [])
  useEffect(() => { void load() }, [load])

  const fresh = async () => {
    const m = await mfaLevel()
    if (!m.factors[0]) throw new Error('Set up your authenticator app first (Your security).')
    await verifyMfa(m.factors[0].id, code)
  }
  const add = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setNote('')
    try { await fresh(); setNote(await addStaff(email.trim())); setEmail(''); await load() } catch (x) { setError((x as Error).message) }
    setCode(''); setBusy(false)
  }
  const remove = async (m: TeamMember) => {
    if (!code) return setError('Type a fresh code from your authenticator app in the box above first.')
    if (!confirm(`Remove ${m.email} from the team? They lose access at once.`)) return
    setBusy(true); setError(''); setNote('')
    try { await fresh(); await removeStaff(m.user_id); setNote(`${m.email} was removed. Their access has ended.`); await load() } catch (x) { setError((x as Error).message) }
    setCode(''); setBusy(false)
  }
  return (
    <>
      <h1 className="text-4xl">Staff</h1>
      <p className="mt-2 max-w-2xl text-soft">Staff can see products and orders, and move orders through confirmed, ready and completed. They cannot change prices, stock, products, shop details, ratings or payments, cannot cancel orders, and cannot see this page or the activity log.</p>

      <form onSubmit={add} className="mt-8 max-w-xl space-y-4 rounded-md bg-mist p-5">
        <h2 className="font-sans text-lg font-bold">Add a staff member</h2>
        <p className="text-soft">They need an account on the shop with a confirmed email first. Once email sending is set up, you can also invite people who have no account yet.</p>
        <label className="block"><span className="label">Their email</span><input type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" className="field" /></label>
        <label className="block"><span className="label">A fresh code from your authenticator app</span>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))} required inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} className="field w-40 tracking-[.3em]" /></label>
        <button disabled={busy} className="btn-main">{busy ? 'One moment…' : 'Add to the team'}</button>
      </form>
      <div className="mt-4 max-w-xl space-y-3"><Problem>{error}</Problem><Done>{note}</Done></div>

      <h2 className="mt-10 text-2xl">The team</h2>
      {!team && !error && <p className="mt-4" role="status">Loading…</p>}
      <ul className="mt-4 max-w-xl divide-y divide-line">
        {team?.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div><p className="font-semibold">{m.email}</p><p className="text-sm text-soft">{m.role === 'owner' ? 'Owner' : 'Staff'}, since {new Date(m.added_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })}</p></div>
            {m.role === 'staff' && <button type="button" disabled={busy} onClick={() => remove(m)} className="btn-line min-h-11 py-2">Remove<span className="sr-only"> {m.email}</span></button>}
          </li>
        ))}
      </ul>
    </>
  )
}
