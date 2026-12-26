import { Link } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import { useShop } from '../lib/shop'
import { useTitle } from '../lib/util'

/** Only reached through RequireUser. */
export default function Favourites() {
  useTitle('Favourites')
  const { products, favs, loading } = useShop()
  const list = favs.flatMap((id) => products.filter((p) => p.id === id && p.published))
  return (
    <div className="wrap pt-10">
      <h1 className="text-4xl sm:text-5xl">Your favourites</h1>
      {loading ? <p className="mt-6">Loading…</p> : list.length
        ? <div className="cards mt-8">{list.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        : <><p className="mt-5 mb-8 max-w-md text-lg">Nothing saved yet. Tap the heart on any product and it will wait for you here.</p><Link to="/shop" className="btn-main">Find something you like</Link></>}
    </div>
  )
}
