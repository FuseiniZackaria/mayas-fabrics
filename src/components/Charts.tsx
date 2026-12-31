import { useState } from 'react'
import { ticks } from '../lib/figures'

/* Charts for the shop manager's dark board. Colours were checked for colour-blind readers on #05163a. */
export const PAID = '#e97d32', DUE = '#3f7fe0', QUIET = '#7484a8'

export interface Part { name: string; value: number; colour: string }
export interface Col { label: string; title: string; parts: Part[]; show?: boolean }

const short = (n: number) => (n >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : n.toLocaleString('en-GB'))

export function Legend({ items }: { items: { name: string; colour: string }[] }) {
  return <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/80">{items.map((i) => <li key={i.name} className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px]" style={{ background: i.colour }} />{i.name}</li>)}</ul>
}

/** Upright bars, stacked when a column has more than one part. Point at a bar, tab to it or tap it for its numbers. */
export function Columns({ cols, format, label, thin, tall }: { cols: Col[]; format: (n: number) => string; label: string; thin?: boolean; tall?: boolean }) {
  const [on, setOn] = useState<number | null>(null)
  const sum = (c: Col) => c.parts.reduce((t, p) => t + p.value, 0)
  const steps = ticks(Math.max(...cols.map(sum))), top = steps[steps.length - 1]
  const high = tall ? 'h-48 xl:h-72' : 'h-48'
  const c = on === null ? null : cols[on]
  return (
    <div role="group" aria-label={label} className="flex gap-2 pt-5 text-sm">
      <div aria-hidden className={`relative w-10 shrink-0 text-right text-white/70 tabular-nums ${high}`}>
        {steps.map((s) => <span key={s} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(s / top) * 100}%` }}>{short(s)}</span>)}
      </div>
      <div className="relative min-w-0 flex-1">
        <div aria-hidden className={`absolute inset-x-0 top-0 ${high}`}>{steps.map((s) => <span key={s} className={`absolute inset-x-0 border-t ${s ? 'border-white/10' : 'border-white/40'}`} style={{ bottom: `${(s / top) * 100}%` }} />)}</div>
        <div className="relative flex">
          {cols.map((x, i) => {
            const total = sum(x), parts = x.parts.filter((p) => p.value > 0)
            return (
              <button key={x.title} type="button" aria-label={`${x.title}: ${x.parts.map((p) => `${p.name} ${format(p.value)}`).join(', ')}`}
                onPointerEnter={() => setOn(i)} onPointerLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)}
                className={`group min-w-0 flex-1 rounded-sm ${on === i ? 'bg-white/10' : ''}`}>
                <span className={`flex flex-col items-center justify-end ${high}`}>
                  <span className={`relative flex w-3/5 shrink-0 flex-col-reverse gap-0.5 ${thin ? 'max-w-3' : 'max-w-6'}`} style={{ height: `${(total / top) * 100}%` }}>
                    {/* Sits above the bar without taking height from it, so the bar stays true to the axis. */}
                    {x.show && total > 0 && <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 leading-none font-semibold whitespace-nowrap text-white">{short(total)}</span>}
                    {parts.map((p, n) => <span key={p.name} className={`w-full ${n === parts.length - 1 ? 'rounded-t-[4px]' : ''}`} style={{ background: p.colour, flex: `${p.value} 0 0` }} />)}
                  </span>
                </span>
                <span className="block h-6 pt-1.5 text-center text-xs leading-none whitespace-nowrap text-white/80 sm:text-sm">{x.label}</span>
              </button>
            )
          })}
        </div>
        {c && on !== null && (
          <div aria-hidden className="pointer-events-none absolute top-0 z-10 rounded-md bg-white px-3 py-2 whitespace-nowrap text-ink shadow-xl"
            style={on < cols.length / 2 ? { left: `${((on + 1) / cols.length) * 100}%` } : { right: `${(1 - on / cols.length) * 100}%` }}>
            <p className="text-soft">{c.title}</p>
            {c.parts.map((p) => <p key={p.name} className="flex items-center gap-2"><span className="h-[3px] w-3" style={{ background: p.colour }} /><strong>{format(p.value)}</strong> <span className="text-soft">{p.name}</span></p>)}
          </div>
        )}
      </div>
    </div>
  )
}

/** Lying bars with the name above and the amount at the end, for names too long to stand under a column. */
export function Bars({ rows, format }: { rows: { name: string; value: number; note?: string; colour?: string; zero?: string }[]; format: (n: number) => string }) {
  const max = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.name}>
          <p className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate" title={r.name}>{r.name}</span>{r.note && <span className="shrink-0 text-sm text-white/70">{r.note}</span>}</p>
          <p className="mt-1 flex items-center gap-2"><span className="h-3 rounded-r-[4px]" style={{ background: r.colour ?? PAID, width: `${(r.value / max) * 72}%`, minWidth: 2 }} /><strong className="text-sm whitespace-nowrap">{r.value ? format(r.value) : r.zero ?? 'Price to agree'}</strong></p>
        </li>
      ))}
    </ul>
  )
}
