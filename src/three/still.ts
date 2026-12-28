import type { Fabric } from '../lib/fabrics'
import { mountHanger } from './hanger'

/** Takes a square picture of a product on the hanger, for cards and lists. */
export async function hangerPicture(fabrics: Fabric[], size = 760): Promise<Blob> {
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;opacity:0;pointer-events:none;z-index:-1`
  document.body.appendChild(host)
  try {
    const view = mountHanger(host, fabrics, { still: true, picture: true })
    try { await view.ready; return await view.snapshot() } finally { view.dispose() }
  } finally { host.remove() }
}
