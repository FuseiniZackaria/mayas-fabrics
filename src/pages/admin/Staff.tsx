import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Problem, Done } from '../../components/auth/parts'
import { addStaff, getTeam, mfaLevel, removeStaff, verifyAnyMfa } from '../../lib/db'
import type { TeamMember } from '../../lib/types'
import { CountCard, Icon, icons, Sheet, TitleBar } from './board'

const can = ['See orders and products', 'Move orders to confirmed, ready and completed', 'Message or call customers about an order']
const cannot = ['Change prices, stock or products', 'Cancel orders or mark them paid', 'See the dashboard, costs or profit', 'Open ratings, shop details, staff or activity']

function Rules({ title, list, icon, colour }: { title: string; list: string[]; icon: string; colour: string }) {
  return (
    <Sheet title={title} className="col-span-2 xl:col-span-1">
      <ul className="space-y-2">{list.map((x) => <li key={x} className="flex gap-3"><span className={colour}><Icon d={icon} /></span>{x}</li>)}</ul>
    </Sheet>
  )
}

function Code({ value, set, focus }: { value: string; set: (v: string) => void; focus?: boolean }) {
  return (
    <label className="block"><span className="label">A fresh code from your authenticator app</span>
      <input value={value} onChange={(e) => set(e.target.value.replace(/[^\d]/g, ''))} required autoFocus={focus} inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} className="field w-44 tracking-[.3em]" /></label>
  )
}

/** Owner only. Every change asks for a fresh code from the authenticator app; the server checks it too. */
export default function Staff() {
  const [team, setTeam] = useState<TeamMember[] | null>(null)
  const [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const [code, setCode] = useState(''), [email, setEmail] = useState('')
  /** Who is about to be removed, and the code typed for that */
  const [leaving, setLeaving] = useState(''), [leaveCode, setLeaveCode] = useState('')
  const load = useCallback(() => getTeam().then(setTeam, (x) => setError((x as Error).message)), [])
  useEffect(() => { void load() }, [load])

  const fresh = async (c: string) => {
    const m = await mfaLevel()
    if (!m.factors[0]) throw new Error('Set up your authenticator app first (Your security).')
    await verifyAnyMfa(c)
  }
  const add = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setNote('')
    try { await fresh(code); setNote(await addStaff(email.trim())); setEmail(''); await load() } catch (x) { setError((x as Error).message) }
    setCode(''); setBusy(false)
  }
  const remove = async (e: FormEvent, m: TeamMember) => {
    e.preventDefault(); setBusy(true); setError(''); setNote('')
    try { await fresh(leaveCode); await removeStaff(m.user_id); setNote(`${m.email} was removed. Their access has ended.`); setLeaving(''); await load() } catch (x) { setError((x as Error).message) }
    setLeaveCode(''); setBusy(false)
  }
  const n = (role: string) => team?.filter((m) => m.role === role).length ?? 0
  const cols = 'md:grid-cols-[1fr_7rem_9rem_8rem]'
  return (
    <>
      <TitleBar title="Staff"><p className="text-soft">Who can open the shop manager</p></TitleBar>
      {(error || note) && <div className="mt-3 space-y-3"><Problem>{error}</Problem><Done>{note}</Done></div>}

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-[1fr_1fr_3fr_3fr]">
        <CountCard name={n('owner') === 1 ? 'Owner' : 'Owners'} n={n('owner')} icon={icons.security} colour="bg-orange text-navy" />
        <CountCard name="Staff" n={n('staff')} icon={icons.staff} colour="bg-[#2558b8] text-white" />
        <Rules title="Staff can" list={can} icon={icons.tick} colour="text-leaf" />
        <Rules title="Staff cannot" list={cannot} icon={icons.stop} colour="text-[#b3261e]" />
      </div>

      <section aria-labelledby="team" className="mt-3 rounded-md bg-white px-4 py-5 sm:px-5">
        <h2 id="team" className="font-sans text-lg font-bold">The team</h2>
        {!team && !error && <p className="mt-4" role="status">Loading…</p>}
        <div aria-hidden className={`mt-2 hidden gap-4 border-b border-line py-3 text-sm font-bold text-[#2558b8] md:grid ${cols}`}><span>Person</span><span>Role</span><span>Since</span><span className="text-right">Actions</span></div>
        <ul className="divide-y divide-line">
          {team?.map((m) => (
            <li key={m.user_id} className="py-4">
              <div className={`grid items-center gap-3 md:gap-4 ${cols}`}>
                <div className="flex min-w-0 items-center gap-4"><span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy font-bold text-white uppercase">{m.email[0]}</span><p className="min-w-0 font-bold break-words text-navy">{m.email}</p></div>
                <p><span className={`rounded-full px-3 py-1 text-sm font-semibold ${m.role === 'owner' ? 'bg-orange text-navy' : 'bg-[#2558b8] text-white'}`}>{m.role === 'owner' ? 'Owner' : 'Staff'}</span></p>
                <p className="text-soft"><span className="md:sr-only">Since </span>{new Date(m.added_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })}</p>
                <p className="md:text-right">{m.role === 'staff' && leaving !== m.user_id && <button type="button" disabled={busy} onClick={() => { setLeaving(m.user_id); setLeaveCode('') }} className="min-h-11 font-semibold text-[#b3261e] underline underline-offset-4">Remove<span className="sr-only"> {m.email}</span></button>}</p>
              </div>
              {leaving === m.user_id && (
                <form onSubmit={(e) => remove(e, m)} className="mt-3 rounded-md bg-[#fdecea] p-4">
                  <p className="mb-3 font-semibold text-[#8c1d18]">Remove {m.email} from the team? They lose access at once.</p>
                  <div className="flex flex-wrap items-end gap-3"><Code value={leaveCode} set={setLeaveCode} focus />
                    <button disabled={busy} className="btn border-2 border-transparent bg-[#b3261e] text-white hover:bg-[#8c1d18]">{busy ? 'One moment…' : 'Remove'}</button>
                    <button type="button" disabled={busy} onClick={() => setLeaving('')} className="btn-line">Keep</button></div>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <Sheet title="Add a staff member" note="They need an account on the shop with a confirmed email first. Once email sending is set up, you can also invite people who have no account yet." className="mt-3">
        <form onSubmit={add} className="flex flex-wrap items-end gap-4">
          <label className="block w-full max-w-md"><span className="label">Their email</span><input type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" className="field" /></label>
          <Code value={code} set={setCode} />
          <button disabled={busy} className="btn-main">{busy ? 'One moment…' : 'Add to the team'}</button>
        </form>
      </Sheet>
    </>
  )
}
