import { useEffect, useState, type ReactNode } from 'react'

/* The pieces the Orders and Products pages are built from. */

export const icons = {
  dash: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  products: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10',
  ratings: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.100 19.200 8 13.700 4 9.800 9.500 9z',
  shop: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6',
  staff: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M16 4.500a3.500 3.500 0 0 1 0 6M18 14.500c2 .8 3 2.800 3 5.500',
  activity: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  security: 'M12 3l8 3v6c0 4.500-3.200 7.500-8 9-4.800-1.500-8-4.500-8-9V6zM9 12l2 2 4-4',
  tick: 'M20 6 9 17l-5-5',
  box: 'M4 9h16v11H4zM3 5h18v4H3zM10 13h4',
  stop: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.700 5.700l12.600 12.600',
  tag: 'M3 12V4h8l10 10-8 8zM7.500 8.500v.01',
  low: 'M12 4v13M6 11l6 6 6-6M5 21h14',
  hidden: 'M3 3l18 18M10 6.200A10 10 0 0 1 22 12a14 14 0 0 1-3 3.800M6 7.500A14 14 0 0 0 2 12c2 4 6 6.500 10 6.500a10 10 0 0 0 4-.9',
  refresh: 'M20 11a8 8 0 0 0-14.500-4L3 9.500M3 4v5.500h5.500M4 13a8 8 0 0 0 14.500 4l2.500-2.500M21 20v-5.500h-5.500',
}
export const Icon = ({ d }: { d: string }) => <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>

export function TitleBar({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-white px-5 py-4"><h1 className="text-3xl sm:text-4xl">{title}</h1>{children}</header>
}

/** A titled white sheet for a form or a group of settings */
export function Sheet({ id, title, note, className = '', children }: { id?: string; title: string; note?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={`min-w-0 scroll-mt-4 rounded-md bg-white p-5 ${className}`}>
      <h2 className="font-sans text-lg font-bold">{title}</h2>
      {note && <p className="text-sm text-soft">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

/** How far along something is, as filled bars */
export function Progress({ title, rows }: { title: string; rows: { name: string; done: number; of: number; pc?: number }[] }) {
  return (
    <section className="col-span-2 rounded-md bg-white p-5 sm:col-span-3 xl:col-span-2">
      <h2 className="font-sans text-lg font-bold">{title}</h2>
      {rows.map((r) => {
        const pc = r.pc ?? (r.of ? Math.round((r.done / r.of) * 100) : 0)
        return (
          <div key={r.name} className="mt-3">
            <p className="flex justify-between gap-3 text-sm"><span className="text-soft">{r.name}</span><strong className="text-navy">{r.of ? `${pc}%` : '–'}<span className="sr-only">, {r.done} of {r.of}</span></strong></p>
            <div aria-hidden className="mt-1 h-3 overflow-hidden rounded-full bg-line/70"><div className="h-full rounded-full bg-navy" style={{ width: `${pc}%` }} /></div>
          </div>
        )
      })}
    </section>
  )
}

/** A count that also filters the list. Pressing it again shows the usual list. Without `press` it only shows the number. */
export function CountCard({ name, n, icon, colour, on, press }: { name: string; n: number | string; icon: string; colour: string; on?: boolean; press?: () => void }) {
  const Tag = press ? 'button' : 'div'
  return (
    <Tag {...(press && { type: 'button' as const, 'aria-pressed': on, onClick: press })} className={`flex items-center gap-3 rounded-md bg-white p-3 text-left ring-orange ring-inset last:even:col-span-2 sm:flex-col sm:items-start sm:gap-0 sm:p-4 sm:last:even:col-span-1 ${press ? 'hover:bg-mist' : ''} ${on ? 'ring-4' : ''}`}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-md ${colour}`}><Icon d={icon} /></span>
      <span className="flex min-w-0 flex-col-reverse text-navy sm:mt-3 sm:flex-col"><span className="text-sm leading-tight font-semibold sm:text-base">{name}</span><span className="text-xl font-bold sm:text-3xl">{n}</span></span>
    </Tag>
  )
}

/** The first moment of a period. Ghana is on UTC all year. */
export const periodStart = (period: string) => {
  const d = new Date(), day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  return period === 'month' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) : period ? day - (Number(period) - 1) * 864e5 : 0
}

/** Cuts a list into pages. Goes back to page 1 when `key` (the filters) changes. */
export function usePages<T>(list: T[], size: number, key: string) {
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [key])
  const pages = Math.max(1, Math.ceil(list.length / size)), at = Math.min(page, pages)
  return { rows: list.slice((at - 1) * size, at * size), from: list.length ? (at - 1) * size + 1 : 0, to: Math.min(at * size, list.length), page: at, pages, setPage }
}

export function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (n: number) => void }) {
  if (pages < 2) return null
  const go = (n: number) => { setPage(n); window.scrollTo({ top: 0, behavior: 'instant' }) }
  const near = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) < 2)
  const box = 'grid h-11 min-w-11 place-items-center rounded-md px-3 font-semibold'
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center gap-2">
      <button type="button" disabled={page === 1} onClick={() => go(page - 1)} className={`${box} text-white hover:bg-white/10 disabled:opacity-40`}>Back</button>
      {near.map((n, i) => (
        <span key={n} className="flex items-center gap-2">
          {i > 0 && n - near[i - 1] > 1 && <span aria-hidden className="text-white">…</span>}
          <button type="button" aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined} onClick={() => go(n)} className={`${box} ${n === page ? 'bg-orange text-navy' : 'border border-white/50 text-white hover:bg-white/10'}`}>{n}</button>
        </span>
      ))}
      <button type="button" disabled={page === pages} onClick={() => go(page + 1)} className={`${box} text-white hover:bg-white/10 disabled:opacity-40`}>Next</button>
    </nav>
  )
}
