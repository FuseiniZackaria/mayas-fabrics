import { choiceWord } from '../lib/fabrics'
import { scentOf } from '../lib/scents'
import type { Product } from '../lib/types'

export const amount = (p: Product) => (p.stock === null ? 'Ask us' : `${p.stock} ${p.unit}${p.stock === 1 ? '' : 's'}`)
export function StockLine({ p }: { p: Product }) {
  if (p.stock === 0) return <span className="font-semibold text-[#b3261e]">Sold out</span>
  if (p.stock !== null && p.stock <= 5) return <span className="font-semibold text-lace">Nearly gone</span>
  return <span className="font-semibold text-leaf">In stock</span>
}

/** Type, colours or designs, how much is available, and stock. */
export default function Facts({ p, small }: { p: Product; small?: boolean }) {
  const scent = scentOf(p)
  const word = choiceWord(p), many = `${word.charAt(0).toUpperCase()}${word.slice(1)}s`
  const row = small ? 'text-sm leading-snug' : 'grid grid-cols-[7.5rem_1fr] gap-3 border-b border-line py-2.5'
  const dt = small ? 'inline font-semibold text-navy' : 'font-semibold text-navy', dd = small ? 'inline' : ''
  const gap = small ? ' ' : null
  return (
    <dl className={small ? 'space-y-1' : 'border-t border-line'}>
      <div className={row}><dt className={dt}>Type{small && ':'}</dt>{gap}<dd className={dd}>{p.type || p.category}</dd></div>
      {scent && <div className={row}><dt className={dt}>Scent{small && ':'}</dt>{gap}<dd className={dd}>{scent.name}</dd></div>}
      {!!p.options.length && <div className={row}><dt className={dt}>{many}{small && ':'}</dt>{gap}<dd className={dd}>{p.options.map((o) => o.name).join(', ')}</dd></div>}
      <div className={row}><dt className={dt}>Available{small && ':'}</dt>{gap}<dd className={dd}>{amount(p)}</dd></div>
      <div className={row}><dt className={dt}>Stock{small && ':'}</dt>{gap}<dd className={dd}><StockLine p={p} /></dd></div>
    </dl>
  )
}
