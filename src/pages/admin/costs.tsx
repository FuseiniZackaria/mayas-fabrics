import { useCallback, useEffect, useState } from 'react'
import { getCosts, saveCost } from '../../lib/db'
import { costOn, type Cost } from '../../lib/figures'
import type { Product } from '../../lib/types'

/** The owner's cost prices. `null` means the database does not have the costs table yet (migration 0007). */
export function useCosts(on = true) {
  const [costs, setCosts] = useState<Cost[] | null | undefined>(undefined), [error, setError] = useState('')
  const load = useCallback(async () => {
    try { setCosts(await getCosts()); setError('') } catch { setError('Cost prices could not load. Check your connection, then open this page again.') }
  }, [])
  useEffect(() => { if (on) void load() }, [on, load])
  return { costs, error, load }
}

export const today = () => new Date().toISOString().slice(0, 10)

/** "" means not known. Anything that is not an amount gives undefined. */
export const readCost = (v: string): number | null | undefined => {
  if (!v.trim()) return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined
}

/** A cost box that saves when you leave it or press Enter. */
export function CostBox({ p, costs, reload }: { p: Product; costs: Cost[]; reload: () => Promise<void> }) {
  const now = costOn(costs.filter((c) => c.product_id === p.id), today())
  const [v, setV] = useState(now?.toString() ?? ''), [state, setState] = useState('')
  const save = async () => {
    const n = readCost(v)
    if (n === undefined) return setState('Enter an amount')
    if (n === now) return setState('')
    try { await saveCost(p.id, n); await reload(); setState('saved'); setTimeout(() => setState(''), 1800) } catch (e) { setState((e as Error).message) }
  }
  return (
    <div>
      <label className="flex items-center gap-2"><span className="w-20 text-sm text-soft xl:sr-only">Cost<span className="sr-only"> for {p.name}</span></span>
        <input inputMode="decimal" value={v} placeholder="Not set" onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="field w-32 py-2 xl:w-full" /></label>
      <p role="status" className={`text-sm ${state === 'saved' ? 'text-leaf' : 'text-[#b3261e]'}`}>{state === 'saved' ? 'Saved' : state}</p>
    </div>
  )
}
