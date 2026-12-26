import { useNavigate } from 'react-router-dom'
import { useShop } from './shop'
import type { Product } from './types'

/** Add to cart and Buy now. Both open the quick-add box when the shopper has to choose something first. */
export function useAdd(p: Product) {
  const { add, lines, setCartOpen, setQuick, need } = useShop()
  const go = useNavigate()
  const run = (then: () => void, skipIfThere: boolean) => () => need('to shop', () => {
    const inCart = lines.filter((l) => l.productId === p.id).reduce((t, l) => t + l.qty, 0)
    if (p.options.length) return setQuick(p)
    if (skipIfThere && inCart) return then()
    if (p.stock !== null && inCart + p.min_qty > p.stock) return setQuick(p)
    add({ productId: p.id, option: null, qty: p.min_qty }); then()
  })
  return { add: run(() => setCartOpen(true), false), buy: run(() => go('/checkout'), true) }
}
