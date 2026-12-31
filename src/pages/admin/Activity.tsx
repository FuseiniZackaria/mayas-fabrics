import { useEffect, useState } from 'react'
import { getActivity } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { LogEntry } from '../../lib/types'

const what: Record<string, string> = { products: 'Product', orders: 'Order', settings: 'Shop details', admins: 'Team', product_costs: 'Cost price' }
const verb: Record<string, string> = { insert: 'added', update: 'changed', delete: 'removed' }
const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v).slice(0, 120) : String(v).slice(0, 120))

/** Owner only. Read-only: nobody can edit or delete entries through the site. */
export default function Activity() {
  const { products } = useShop()
  const [log, setLog] = useState<LogEntry[] | null>(null), [error, setError] = useState('')
  useEffect(() => { getActivity().then(setLog, () => setError('The activity log could not load.')) }, [])
  return (
    <>
      <h1 className="text-4xl">Activity</h1>
      <p className="mt-2 max-w-2xl text-soft">Every change to products, prices, stock, orders, shop details and the team, newest first. “system” means an automatic change, such as stock held for an order.</p>
      {error && <p role="alert" className="mt-4 font-semibold text-[#b3261e]">{error}</p>}
      {!log && !error && <p className="mt-6" role="status">Loading…</p>}
      {log && !log.length && <p className="mt-6">Nothing yet.</p>}
      <ul className="mt-6 space-y-3">
        {log?.map((e) => {
          const keys = Object.keys(e.new_values ?? e.old_values ?? {}).filter((k) => !['id', 'created_at'].includes(k)).slice(0, 8)
          const name = String((e.new_values?.name ?? e.old_values?.name ?? e.new_values?.ref ?? e.old_values?.ref ?? products.find((p) => p.id === e.new_values?.product_id)?.name) || '')
          return (
            <li key={e.id} className="rounded-md bg-mist p-4">
              <p><strong>{e.actor_label}</strong> {verb[e.action] ?? e.action} {what[e.entity]?.toLowerCase() ?? e.entity} {name && <strong>{name}</strong>}
                <span className="block text-sm text-soft">{new Date(e.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
              {e.action === 'update' && keys.length > 0 && (
                <ul className="mt-2 text-sm">{keys.map((k) => <li key={k}><span className="font-semibold">{k}</span>: {show(e.old_values?.[k])} → {show(e.new_values?.[k])}</li>)}</ul>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
