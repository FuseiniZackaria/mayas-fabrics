import { useEffect, useRef, useState } from 'react'
import type { Fabric } from '../lib/fabrics'
import { reducedMotion } from '../lib/util'
import type { HangerView } from '../three/hanger'

/** The live 3D hanger with its stack of folded fabrics. */
export default function Hanger({ fabrics, wear, onWear, onPick, className = '', fallback }: {
  fabrics: Fabric[]; wear?: number; onWear?: (i: number) => void; onPick?: (i: number) => void; className?: string; fallback: string
}) {
  const host = useRef<HTMLDivElement>(null), view = useRef<HangerView>(null)
  const chosen = useRef(wear); chosen.current = wear
  const calls = useRef({ onWear, onPick }); calls.current = { onWear, onPick }
  const [now, setNow] = useState(0), [flat, setFlat] = useState(false)
  const key = JSON.stringify(fabrics)
  useEffect(() => {
    const list: Fabric[] = JSON.parse(key)
    if (!list.length) return
    let gone = false
    setNow(0)
    import('../three/hanger').then(({ mountHanger }) => {
      if (gone) return
      const v = mountHanger(host.current!, list, { still: reducedMotion(), onWear: (i) => { setNow(i); calls.current.onWear?.(i) }, onPick: (i) => calls.current.onPick?.(i) })
      view.current = v; if (chosen.current !== undefined && chosen.current >= 0) v.wear(chosen.current)
    }).catch(() => { if (!gone) setFlat(true) })
    return () => { gone = true; view.current?.dispose(); view.current = null }
  }, [key])
  useEffect(() => { if (wear !== undefined && wear >= 0) view.current?.wear(wear) }, [wear])
  if (flat) return <img src={fallback} alt="" className={`${className} object-cover`} />
  return <div ref={host} role="img" aria-label={`${fabrics[now]?.name ?? 'Fabric'} on a wooden hanger, beside a stack of folded fabrics`} style={{ touchAction: 'pan-y' }} className={`${className} cursor-grab overflow-hidden bg-[#f4f2f7] select-none`} />
}
