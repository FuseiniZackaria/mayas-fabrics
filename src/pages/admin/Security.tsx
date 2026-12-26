import { useCallback, useEffect, useState } from 'react'
import { Done, Problem } from '../../components/auth/parts'
import { isDemo, mfaLevel, removeMfa } from '../../lib/db'
import { MfaSetup } from './Admin'

/** Your authenticator apps. A second one is a backup if a phone is lost. */
export default function Security() {
  const [factors, setFactors] = useState<{ id: string; name: string }[] | null>(null)
  const [adding, setAdding] = useState(false), [error, setError] = useState(''), [note, setNote] = useState('')
  const load = useCallback(() => mfaLevel().then((m) => setFactors(m.factors), () => setError('Could not load your authenticators.')), [])
  useEffect(() => { void load() }, [load])
  if (adding) return <MfaSetup title="Add a backup authenticator" done={() => { setAdding(false); setNote('Backup authenticator added.'); void load() }} cancel={() => setAdding(false)} />
  const remove = async (id: string) => {
    if ((factors?.length ?? 0) < 2) return setError('Keep at least one authenticator. Add a new one before removing this one.')
    if (!confirm('Remove this authenticator? Codes from it will stop working.')) return
    try { await removeMfa(id); setNote('Removed.'); await load() } catch (x) { setError((x as Error).message) }
  }
  return (
    <>
      <h1 className="text-4xl">Your security</h1>
      <p className="mt-2 max-w-2xl text-soft">The shop manager asks for a code from an authenticator app each time you sign in. Add a second authenticator (for example on another phone or a tablet) so you are not locked out if you lose your phone.</p>
      {isDemo && <p className="mt-4">Demo mode: authenticators work once the shop is connected to its database.</p>}
      <ul className="mt-6 max-w-xl divide-y divide-line">
        {factors?.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 py-4"><span className="font-semibold">{f.name}</span>
            <button type="button" onClick={() => remove(f.id)} className="link">Remove</button></li>
        ))}
      </ul>
      {factors && factors.length < 2 && <p className="mt-4 rounded-md bg-gold/40 px-4 py-3 font-semibold">You have only one authenticator. Add a backup now.</p>}
      {!isDemo && <button type="button" onClick={() => setAdding(true)} className="btn-main mt-6">Add a backup authenticator</button>}
      <div className="mt-4 max-w-xl space-y-3"><Problem>{error}</Problem><Done>{note}</Done></div>
    </>
  )
}
