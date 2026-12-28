import { FRAGRANCE } from './seed.ts'
import type { Product } from './types.ts'

/** What the 3D hanger needs to know about one length of cloth */
export interface Fabric {
  name: string
  /** Photo of the fabric */
  src?: string
  /** Colour. On its own it makes plain cloth; with a photo it re-colours the weave. */
  hex?: string
  gloss?: boolean
  /** How it hangs: heavy cloth has fewer folds. Left out means an ordinary print. */
  hang?: 'print' | 'lace' | 'satin' | 'suiting'
}

export const isFabric = (p: Product) => !FRAGRANCE.includes(p.category)
export const choiceWord = (p: Product) => (p.options.some((o) => o.hex) ? 'colour' : isFabric(p) ? 'design' : 'scent')

/** Every colour or design of a product, ready to hang. */
export function fabricsOf(p: Product): Fabric[] {
  const hang = hangOf(p)
  return clothsOf(p).map((f) => ({ ...f, hang }))
}
const hangOf = (p: Product): Fabric['hang'] => {
  const words = `${p.type} ${p.category} ${p.name}`
  return /lace|mesh/i.test(p.type) || /lace/i.test(p.category) ? 'lace' : /satin|crepe|mikado/i.test(words) ? 'satin' : /suit|tweed|men['’]?s/i.test(words) ? 'suiting' : 'print'
}
function clothsOf(p: Product): Fabric[] {
  const plain = /satin|crepe|mikado/i.test(p.type), gloss = /satin|mikado/i.test(p.type)
  if (p.options.length) {
    const base = p.options.find((o) => o.image)?.image ?? p.images[0]
    const list = p.options.flatMap((o): Fabric[] =>
      plain && o.hex ? [{ name: o.name, hex: o.hex, gloss }] : o.image ? [{ name: o.name, src: o.image }] : o.hex ? [{ name: o.name, src: base, hex: o.hex }] : [])
    if (list.length) return list
  }
  // The only photo is of many rolls together, so show the plain colours that are on that shelf.
  if (p.images[0] === '/images/mens-rolls.webp') return ['#22357a', '#2a2b31', '#7f838c', '#5d4738', '#8fa6c4'].map((hex) => ({ name: p.name, hex }))
  return p.images[0] ? [{ name: p.name, src: p.images[0] }] : []
}
