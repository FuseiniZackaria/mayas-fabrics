import { useEffect, useRef, useState } from 'react'
import { house, scentPhoto, type Scent } from '../lib/scents'
import { reducedMotion } from '../lib/util'
import type { Showcase } from '../three/showcase'

const LINE = { quescent: 'Quescent', ikeda: 'Ikeda', eyfel: 'Eyfel', tesla: 'Tesla', pump: 'Eyfel room spray', splash: 'Body splash' } as Record<string, string>
const scentPhotoName = (s: Scent) => `${LINE[s.kind]} ${s.name}`

/** The live 3D box and bottle, on a wall in the colour of the scent. */
export default function Showcase3D({ scent, className = '' }: { scent: Scent; className?: string }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<Showcase>(null), now = useRef(scent)
  const [flat, setFlat] = useState(false)
  now.current = scent
  useEffect(() => {
    let gone = false
    import('../three/showcase').then(({ mountShowcase }) => { if (!gone) view.current = mountShowcase(host.current!, now.current, reducedMotion()) }).catch(() => { if (!gone) setFlat(true) })
    return () => { gone = true; view.current?.dispose(); view.current = null }
  }, [])
  useEffect(() => { view.current?.show(scent) }, [scent])
  if (flat) return <img src={scentPhoto(scent, false)} alt="" className={`${className} object-cover`} />
  return (
    <div ref={host} role="img" aria-label={`${scent.kind in house ? scentPhotoName(scent) : scent.kind === 'spray' ? `Loris ${scent.name} room spray` : scent.kind === 'loris' ? `Loris ${scent.name} reed diffuser` : `Très Bien ${scent.name} perfume`}${scent.kind === 'spray' || scent.kind === 'splash' ? '' : scent.cap === 'box' ? ' box' : ' and its box'}, turning`}
      style={{ touchAction: 'pan-y', backgroundColor: scent.hex }}
      className={`${className} cursor-grab overflow-hidden transition-colors duration-700 select-none`} />
  )
}
