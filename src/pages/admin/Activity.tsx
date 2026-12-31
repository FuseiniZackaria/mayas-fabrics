import { useCallback, useEffect, useState } from 'react'
import { getActivity } from '../../lib/db'
import { logLines, logWho } from '../../lib/logwords'
import { useShop } from '../../lib/shop'
import type { LogEntry } from '../../lib/types'
import { CountCard, Icon, icons, Pager, periodStart, Progress, TitleBar, usePages } from './board'

const kinds: Record<string, { one: string; name: string; icon: string; colour: string }> = {
  products: { one: 'Product', name: 'Products', icon: icons.products, colour: 'bg-orange text-navy' },
  orders: { one: 'Order', name: 'Orders', icon: icons.orders, colour: 'bg-[#2558b8] text-white' },
  product_costs: { one: 'Cost price', name: 'Cost prices', icon: icons.tag, colour: 'bg-gold text-navy' },
  settings: { one: 'Shop details', name: 'Shop details', icon: icons.shop, colour: 'bg-leaf text-white' },
  admins: { one: 'Team', name: 'Team', icon: icons.staff, colour: 'bg-soft text-white' },
}
const acts: Record<string, { name: string; colour: string }> = {
  insert: { name: 'Added', colour: 'bg-leaf text-white' }, update: { name: 'Changed', colour: 'bg-[#2558b8] text-white' }, delete: { name: 'Removed', colour: 'bg-[#b3261e] text-white' },
}

/** Owner only. Read-only: nobody can edit or delete entries through the site. */
export default function Activity() {
  const { products } = useShop()
  const [log, setLog] = useState<LogEntry[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [find, setFind] = useState(''), [period, setPeriod] = useState(''), [who, setWho] = useState(''), [kind, setKind] = useState('')
  const load = useCallback(async () => {
    setBusy(true)
    try { setLog(await getActivity()); setError('') } catch { setError('The activity log could not load.') }
    setBusy(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const nameOf = (e: LogEntry) => {
    const id = e.new_values?.product_id ?? e.old_values?.product_id ?? e.entity_id
    return String((e.new_values?.name ?? e.old_values?.name ?? e.new_values?.ref ?? e.old_values?.ref ?? products.find((p) => p.id === id)?.name) || '')
  }
  const all = log ?? [], text = find.trim().toLowerCase(), start = periodStart(period)
  const base = all.filter((e) => Date.parse(e.at) >= start && (!who || e.actor_label === who) &&
    (!text || [nameOf(e), logWho(e.actor_label), ...logLines(e).map((l) => `${l.name} ${l.from ?? ''} ${l.to}`)].join(' ').toLowerCase().includes(text)))
  const list = base.filter((e) => !kind || e.entity === kind)
  const page = usePages(list, 20, [text, period, who, kind].join('|'))
  const auto = base.filter((e) => e.actor_label === 'system').length
  const cols = 'xl:grid-cols-[9rem_12rem_1fr_1.500fr]'
  return (
    <>
      <TitleBar title="Activity"><button type="button" disabled={busy} onClick={() => void load()} className="flex min-h-11 items-center gap-2 rounded-md bg-mist px-4 font-semibold text-navy hover:bg-line"><Icon d={icons.refresh} />{busy ? 'Refreshing…' : 'Refresh'}</button></TitleBar>
      {error && <p role="alert" className="mt-3 rounded-md bg-white px-4 py-3 font-semibold text-[#b3261e]">{error}</p>}

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-[2fr_1fr_1fr_1fr]">
        <input type="search" aria-label="Search activity" placeholder="Search product, order, person or change" value={find} onChange={(e) => setFind(e.target.value)} className="field max-sm:col-span-2" />
        <select aria-label="Who" value={who} onChange={(e) => setWho(e.target.value)} className="field max-sm:col-span-2"><option value="">Everyone</option>{[...new Set(all.map((e) => e.actor_label))].map((x) => <option key={x} value={x}>{logWho(x)}</option>)}</select>
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)} className="field"><option value="">Any date</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="month">This month</option></select>
        <select aria-label="Show" value={kind} onChange={(e) => setKind(e.target.value)} className="field"><option value="">Everything</option>{Object.entries(kinds).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</select>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <Progress title="Who made the changes" rows={[{ name: 'People', done: base.length - auto, of: base.length, pc: base.length ? 100 - Math.round((auto / base.length) * 100) : 0 }, { name: 'Automatic', done: auto, of: base.length }]} />
        {Object.entries(kinds).map(([k, x]) => <CountCard key={k} name={x.name} n={base.filter((e) => e.entity === k).length} icon={x.icon} colour={x.colour} on={kind === k} press={() => setKind(kind === k ? '' : k)} />)}
      </div>

      <section aria-label="Activity list" className="mt-3 rounded-md bg-white px-4 sm:px-5">
        <p role="status" className="pt-4 text-sm text-soft">{!log && !error ? 'Loading…' : list.length ? `Showing ${page.from} to ${page.to} of ${list.length} ${list.length === 1 ? 'entry' : 'entries'}` : ''}</p>
        <div aria-hidden className={`hidden gap-4 border-b border-line py-3 text-sm font-bold text-[#2558b8] xl:grid ${cols}`}><span>When</span><span>Who</span><span>What</span><span>Details</span></div>
        <ul className="divide-y divide-line">
          {page.rows.map((e) => {
            const lines = logLines(e), act = acts[e.action], name = nameOf(e)
            return (
              <li key={e.id} className={`grid gap-2 py-4 xl:gap-4 ${cols}`}>
                <p className="text-sm text-soft">{new Date(e.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                <p className="min-w-0 font-semibold break-words text-navy">{logWho(e.actor_label)}</p>
                <p className="min-w-0"><span className={`mr-2 rounded-full px-3 py-1 text-sm font-semibold ${act?.colour ?? 'bg-mist'}`}>{act?.name ?? e.action}</span><span className="text-soft">{kinds[e.entity]?.one ?? e.entity}</span>{name && <strong className="mt-1 block break-words text-navy">{name}</strong>}</p>
                {lines.length ? <ul className="min-w-0 space-y-1">{lines.slice(0, 8).map((l) => <li key={l.name} className="break-words"><span className="text-soft">{l.name}:</span> {l.from !== null && <>{l.from} <span aria-hidden>→</span><span className="sr-only">to</span> </>}<strong className="text-navy">{l.to}</strong></li>)}{lines.length > 8 && <li className="text-sm text-soft">and {lines.length - 8} more</li>}</ul> : <span className="max-xl:hidden" />}
              </li>
            )
          })}
        </ul>
        {log && !list.length && <p className="py-10 text-center">{log.length ? 'Nothing matches. Clear the search, or pick another filter.' : 'Nothing yet.'}</p>}
      </section>
      <Pager {...page} />
      <p className="mt-4 text-sm text-white/80">“Automatic” means the site did it by itself, such as holding stock for an order. Nobody can edit or delete this list from the site.{all.length >= 300 && ' It shows the latest 300 entries.'}</p>
    </>
  )
}
