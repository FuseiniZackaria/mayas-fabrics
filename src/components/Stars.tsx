const PATH = 'M10 1.6l2.6 5.3 5.8.8-4.200 4.100 1 5.800L10 14.900l-5.200 2.700 1-5.800L1.600 7.700l5.800-.8z'
const Row = ({ color }: { color: string }) => <span className="flex shrink-0">{[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 20 20" className="h-[1em] w-[1em] shrink-0" fill={color}><path d={PATH} /></svg>)}</span>

/** Five stars, filled to match the rating */
export default function Stars({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`relative inline-flex leading-none ${className}`}>
      <Row color="#d3d9e4" />
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}><Row color="#f5a100" /></span>
    </span>
  )
}

export function Rating({ stat, short, className = '' }: { stat?: { avg: number; n: number }; short?: boolean; className?: string }) {
  if (!stat) return <span className={`flex items-center gap-1.5 text-soft ${className}`}><Stars value={0} />{short ? <><span aria-hidden="true">(0)</span><span className="sr-only">No ratings yet</span></> : 'No ratings yet'}</span>
  return <span className={`flex items-center gap-1.5 ${className}`}><Stars value={stat.avg} /><strong className="text-navy">{stat.avg.toFixed(1)}</strong><span className="text-soft">({stat.n})</span><span className="sr-only">out of 5</span></span>
}
