import type { Product } from '../lib/types'
import { money } from '../lib/util'

/** Percent off, when the owner has put in an old price that is higher */
export const offer = (p: Product) => (p.price !== null && p.was_price && Number(p.was_price) > Number(p.price) ? Math.round((1 - Number(p.price) / Number(p.was_price)) * 100) : 0)

export default function Price({ p }: { p: Product }) {
  if (p.price === null) return <span className="text-soft">Price on request</span>
  const off = offer(p)
  return (
    <>
      {money(p.price)}{p.unit === 'yard' && <span className="text-[.8em] font-normal text-soft"> a yard</span>}
      {off > 0 && <span className="block text-[.8em] font-normal text-soft"><span className="sr-only">Was </span><s>{money(Number(p.was_price))}</s> <span className="ml-1 rounded-full bg-orange/20 px-2 py-0.5 font-semibold text-lace">-{off}%</span></span>}
    </>
  )
}
