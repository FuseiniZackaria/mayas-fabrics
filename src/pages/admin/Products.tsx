import { useState } from 'react'
import { Link } from 'react-router-dom'
import { saveProduct } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Product } from '../../lib/types'
import { useRole } from './Admin'

/** A price or stock box that saves when you leave it or press Enter. */
function Quick({ p, field, label }: { p: Product; field: 'price' | 'stock'; label: string }) {
  const { reload } = useShop()
  const owner = useRole() === 'owner'
  const [v, setV] = useState(p[field]?.toString() ?? '')
  const [state, setState] = useState<'' | 'saved' | string>('')
  const save = async () => {
    const n = v.trim() === '' ? null : Number(v)
    if (n === p[field]) return
    if (n !== null && (!Number.isFinite(n) || (field === 'price' ? n <= 0 : n < 0 || !Number.isInteger(n)))) return setState(field === 'price' ? 'Enter a price above 0' : 'Enter a whole number')
    try { await saveProduct({ ...p, [field]: n }); await reload(); setState('saved'); setTimeout(() => setState(''), 1800) } catch (e) { setState((e as Error).message) }
  }
  if (!owner) return <p><span className="w-20 text-sm text-soft md:sr-only">{label}: </span>{p[field] ?? (field === 'price' ? 'Not set' : 'Not counted')}</p>
  return (
    <div>
      <label className="flex items-center gap-2"><span className="w-20 text-sm text-soft md:sr-only">{label}<span className="sr-only"> for {p.name}</span></span>
        <input inputMode="decimal" value={v} placeholder={field === 'price' ? 'Not set' : 'Not counted'} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="field w-32 py-2" /></label>
      <p role="status" className={`text-sm ${state === 'saved' ? 'text-leaf' : 'text-[#b3261e]'}`}>{state === 'saved' ? 'Saved' : state}</p>
    </div>
  )
}

export default function Products() {
  const { products, settings, reload } = useShop()
  const owner = useRole() === 'owner'
  const [find, setFind] = useState(''), [cat, setCat] = useState(''), [only, setOnly] = useState('')
  const [error, setError] = useState('')
  const toCheck = products.filter((p) => p.sample).length
  const noPrice = products.filter((p) => p.price === null).length
  const list = products.filter((p) => (!cat || p.category === cat) && `${p.name} ${p.type}`.toLowerCase().includes(find.toLowerCase()) &&
    (only === 'check' ? p.sample : only === 'price' ? p.price === null : only === 'hidden' ? !p.published : only === 'low' ? p.stock !== null && p.stock <= 5 : true))
  const cats = [...new Set([...settings.categories, ...products.map((p) => p.category)])]
  const confirm = async (p: Product) => {
    try { await saveProduct({ ...p, sample: false }); await reload(); setError('') } catch (e) { setError((e as Error).message) }
  }
  const toggle = async (p: Product) => {
    try { await saveProduct({ ...p, published: !p.published }); await reload(); setError('') } catch (e) { setError((e as Error).message) }
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">Products</h1>
        {owner && <Link to="/admin/products/new" className="btn-main">Add a product</Link>}
      </div>
      {!owner && <p className="mt-2 text-soft">You can look up products here. Only the owner can change them.</p>}
      {toCheck > 0 && <p className="mt-4 rounded-md bg-gold/40 px-4 py-3"><strong>{toCheck} {toCheck === 1 ? 'product has' : 'products have'} a placeholder price or stock.</strong> Put in the real numbers, then press Confirm. Online payment stays off for a product until you do. <button className="link" onClick={() => setOnly('check')}>Show them</button></p>}
      {noPrice > 0 && <p className="mt-4">{noPrice} {noPrice === 1 ? 'product has' : 'products have'} no price yet, so shoppers see “Price on request”. <button className="link" onClick={() => setOnly('price')}>Show them</button></p>}
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <input type="search" aria-label="Search products" placeholder="Search products" value={find} onChange={(e) => setFind(e.target.value)} className="field" />
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="field"><option value="">Every category</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value)} className="field"><option value="">Everything</option><option value="check">Needs checking</option><option value="price">No price yet</option><option value="low">Low or out of stock</option><option value="hidden">Hidden from shop</option></select>
      </div>
      {error && <p role="alert" className="mt-4 font-semibold text-[#b3261e]">{error}</p>}
      <div className="mt-6 hidden grid-cols-[1fr_140px_140px_290px] gap-4 border-b-2 border-navy pb-2 font-semibold text-navy md:grid"><span>Product</span><span>Price (GH₵)</span><span>Stock</span><span /></div>
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.id} className={`grid items-center gap-3 py-4 md:grid-cols-[1fr_140px_140px_290px] md:gap-4 ${p.published ? '' : 'bg-mist'}`}>
            <div className="flex items-center gap-4">
              {p.images[0] ? <img src={p.display || p.images[0]} alt="" loading="lazy" className="h-16 w-14 rounded-sm object-cover" /> : <span className="h-16 w-14 rounded-sm bg-mist" />}
              <div>{owner ? <Link to={`/admin/products/${p.id}`} className="font-semibold text-navy hover:underline">{p.name}</Link> : <span className="font-semibold text-navy">{p.name}</span>}<p className="text-sm text-soft">{p.category}{!p.published && ', hidden'}{p.sample && <span className="text-lace">, needs checking</span>}</p></div>
            </div>
            <Quick key={`p${p.price}`} p={p} field="price" label="Price" />
            <Quick key={`s${p.stock}`} p={p} field="stock" label="Stock" />
            {owner ? <div className="flex items-center gap-4 md:justify-end"><Link to={`/admin/ratings?product=${p.id}`} className="underline">Rate<span className="sr-only"> {p.name}</span></Link>{p.sample && <button onClick={() => confirm(p)} className="min-h-9 rounded-md bg-gold px-3 font-semibold text-navy">Confirm<span className="sr-only"> {p.name}</span></button>}<Link to={`/admin/products/${p.id}`} className="link">Edit</Link><button onClick={() => toggle(p)} className="link">{p.published ? 'Hide' : 'Show'}<span className="sr-only"> {p.name}</span></button></div> : <span />}
          </li>
        ))}
      </ul>
      {!list.length && <p className="py-10">No products match. Clear the search, or add a new product.</p>}
    </>
  )
}
