import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'

export const HeartIcon = ({ full, className = 'h-5 w-5' }: { full?: boolean; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={`pointer-events-none ${className}`} fill={full ? '#e3261f' : 'none'} stroke={full ? '#e3261f' : 'currentColor'} strokeWidth="2" strokeLinejoin="round"><path d="M12 20.500S3.500 15.500 3.500 9.300A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.500 2.700c0 6.200-8.500 11.200-8.500 11.200z" /></svg>
)

/** Round favourite button. On cards it sits outside the tilting layer, so nothing can cover it on a phone. */
export default function Heart({ p, className = '' }: { p: Product; className?: string }) {
  const { favs, toggleFav } = useShop(), on = favs.includes(p.id)
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleFav(p.id) }} aria-pressed={on} aria-label={`${on ? 'Remove from' : 'Add to'} favourites: ${p.name}`}
      className={`grid h-12 w-12 touch-manipulation place-items-center rounded-full bg-white text-navy shadow-md active:scale-90 ${on ? 'pop' : ''} ${className}`}><HeartIcon full={on} className="h-6 w-6" /></button>
  )
}
