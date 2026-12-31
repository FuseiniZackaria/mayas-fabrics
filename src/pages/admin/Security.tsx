import { useCallback, useEffect, useState } from 'react'
import { Done, Problem } from '../../components/auth/parts'
import { isDemo, mfaLevel, removeMfa } from '../../lib/db'
import { MfaSetup, useRole } from './Admin'
import { CountCard, Icon, icons, Sheet, TitleBar } from './board'

/** Names look like "Authenticator 2026-12-10T10:30". Shows the date as a person would write it. */
const added = (name: string) => {
  const m = name.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
  return m && `Added ${new Date(`${m[0]}:00Z`).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })}`
}

/** Your authenticator apps. A second one is a backup if a phone is lost. */
export default function Security() {
  const role = useRole()
  const [factors, setFactors] = useState<{ id: string; name: string }[] | null>(null)
  const [adding, setAdding] = useState(false), [error, setError] = useState(''), [note, setNote] = useState('')
  const load = useCallback(() => mfaLevel().then((m) => setFactors(m.factors), () => setError('Could not load your authenticators.')), [])
  useEffect(() => { void load() }, [load])
  if (adding) return <div className="overflow-hidden rounded-md"><MfaSetup title="Add a backup authenticator" done={() => { setAdding(false); setNote('Backup authenticator added.'); void load() }} cancel={() => setAdding(false)} /></div>
  const remove = async (id: string) => {
    if ((factors?.length ?? 0) < 2) return setError('Keep at least one authenticator. Add a new one before removing this one.')
    if (!confirm('Remove this authenticator? Codes from it will stop working.')) return
    try { await removeMfa(id); setError(''); setNote('Removed.'); await load() } catch (x) { setError((x as Error).message) }
  }
  const n = factors?.length ?? 0
  const checks = [
    { ok: n > 0, name: 'Authenticator app', text: n > 0 ? 'You need a code each time you sign in.' : 'Not set up yet.' },
    { ok: n > 1, name: 'Backup authenticator', text: n > 1 ? 'You can still sign in if you lose one phone.' : 'Add one, so a lost phone does not lock you out.' },
    { ok: true, name: 'Automatic sign-out', text: 'You are signed out after 30 minutes without activity.' },
  ]
  return (
    <>
      <TitleBar title="Your security">{!isDemo && <button type="button" onClick={() => { setNote(''); setError(''); setAdding(true) }} className="btn-main">Add a backup authenticator</button>}</TitleBar>
      {(error || note) && <div className="mt-3 space-y-3"><Problem>{error}</Problem><Done>{note}</Done></div>}
      {isDemo && <p className="mt-3 rounded-md bg-white px-4 py-3">Demo mode: authenticators work once the shop is connected to its database.</p>}
      {factors && n === 1 && <p className="mt-3 rounded-md bg-gold px-4 py-3 font-semibold text-navy">You have only one authenticator. Add a backup now.</p>}

      {factors && (
        <div className="mt-3 grid gap-3 xl:grid-cols-[1fr_3fr]">
          <div className="flex gap-3 *:flex-1 xl:flex-col">
            <CountCard name={n === 1 ? 'Authenticator' : 'Authenticators'} n={n} icon={icons.security} colour={n > 1 ? 'bg-leaf text-white' : 'bg-orange text-navy'} />
            <CountCard name="Your role" n={role === 'owner' ? 'Owner' : 'Staff'} icon={icons.staff} colour="bg-[#2558b8] text-white" />
          </div>
          <Sheet title="Safety check">
            <ul className="divide-y divide-line">
              {checks.map((c) => (
                <li key={c.name} className="flex items-center gap-4 py-3">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-md ${c.ok ? 'bg-leaf text-white' : 'bg-orange text-navy'}`}><Icon d={c.ok ? icons.tick : icons.stop} /></span>
                  <p><strong className="text-navy">{c.name}</strong><span className="sr-only">{c.ok ? ': on' : ': not on'}</span><span className="block text-sm text-soft">{c.text}</span></p>
                </li>
              ))}
            </ul>
          </Sheet>
        </div>
      )}

      <Sheet title="Your authenticators" note="The shop manager asks for a code from an authenticator app each time you sign in. Add a second one, for example on another phone or a tablet." className="mt-3">
        {!factors && !error && <p role="status">Loading…</p>}
        {factors && !n && <p>None yet.</p>}
        <ul className="divide-y divide-line">
          {factors?.map((f, i) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-4"><span className="grid h-11 w-11 place-items-center rounded-full bg-navy text-white"><Icon d={icons.security} /></span>
                <p className="font-bold text-navy">{added(f.name) ? `Authenticator ${i + 1}` : f.name}<span className="block text-sm font-normal text-soft">{added(f.name)}</span></p></div>
              <button type="button" onClick={() => remove(f.id)} className="min-h-11 font-semibold text-[#b3261e] underline underline-offset-4">Remove<span className="sr-only"> authenticator {i + 1}</span></button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
