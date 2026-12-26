import type { Fabric } from '../lib/fabrics'
import { mountMannequin } from './mannequin'

/** Takes a square picture of the mannequin wearing a product, for cards and lists. */
export async function mannequinPicture(who: 'women' | 'men', fabrics: Fabric[], size = 760): Promise<Blob> {
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;opacity:0;pointer-events:none;z-index:-1`
  document.body.appendChild(host)
  try {
    const view = await mountMannequin(host, who, fabrics, { still: true })
    try { await view.ready; return await view.snapshot() } finally { view.dispose() }
  } finally { host.remove() }
}
