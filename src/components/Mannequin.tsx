import { useEffect, useRef, useState } from 'react'
import type { Fabric } from '../lib/fabrics'
import { reducedMotion } from '../lib/util'
import type { MannequinView } from '../three/mannequin'

/** The live 3D mannequin with its pile of folded fabrics. */
export default function Mannequin({ who, fabrics, wear, onWear, onPick, className = '', fallback }: {
  who: 'women' | 'men'; fabrics: Fabric[]; wear?: number; onWear?: (i: number) => void; onPick?: (i: number) => void; className?: string; fallback: string
}) {
  const host = useRef<HTMLDivElement>(null), view = useRef<MannequinView>(null)
  const chosen = useRef(wear); chosen.current = wear
  const calls = useRef({ onWear, onPick }); calls.current = { onWear, onPick }
  const [now, setNow] = useState(0), [flat, setFlat] = useState(false)
  const key = JSON.stringify(fabrics)
  useEffect(() => {
    const list: Fabric[] = JSON.parse(key)
    if (!list.length) return
    let gone = false
    setNow(0)
    import('../three/mannequin').then(async ({ mountMannequin }) => {
      if (gone) return
      const v = await mountMannequin(host.current!, who, list, { still: reducedMotion(), cancelled: () => gone, onWear: (i) => { setNow(i); calls.current.onWear?.(i) }, onPick: (i) => calls.current.onPick?.(i) })
      if (gone) v.dispose(); else { view.current = v; if (chosen.current !== undefined && chosen.current >= 0) v.wear(chosen.current) }
    }).catch(() => { if (!gone) setFlat(true) })
    return () => { gone = true; view.current?.dispose(); view.current = null }
  }, [who, key])
  useEffect(() => { if (wear !== undefined && wear >= 0) view.current?.wear(wear) }, [wear])
  if (flat) return <img src={fallback} alt="" className={`${className} object-cover`} />
  return <div ref={host} role="img" aria-label={`A ${who === 'women' ? "women's" : "men's"} mannequin draped in ${fabrics[now]?.name ?? 'fabric'}, beside a pile of folded fabrics`} style={{ touchAction: 'pan-y' }} className={`${className} cursor-grab overflow-hidden bg-[#efd6b9] select-none`} />
}
