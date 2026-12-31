import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Stars from '../../components/Stars'
import { saveProduct } from '../../lib/db'
import { useShop } from '../../lib/shop'
import { plural } from '../../lib/util'
import type { Product } from '../../lib/types'
import { costOn } from '../../lib/figures'
import { useRole } from './Admin'
import { CountCard, icons, Pager, Progress, TitleBar, usePages } from './board'
import { CostBox, today, useCosts } from './costs'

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
  if (!owner) return <p><span className="block text-sm text-soft xl:sr-only">{label}</span>{p[field] ?? (field === 'price' ? 'Not set' : 'Not counted')}</p>
  return (
    <div>
      <label><span className="block text-sm text-soft xl:sr-only">{label}<span className="sr-only"> for {p.name}</span></span>
        <input inputMode="decimal" value={v} placeholder="Not set" onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="field px-2.5 py-2" /></label>
      <p role="status" className={`text-sm ${state === 'saved' ? 'text-leaf' : 'text-[#b3261e]'}`}>{state === 'saved' ? 'Saved' : state}</p>
    </div>
  )
}

/** What shoppers see of a product right now */
const state = (p: Product) => (!p.published ? { name: 'Hidden', colour: 'bg-soft text-white' } : p.stock === 0 ? { name: 'Sold out', colour: 'bg-[#b3261e] text-white' } : { name: 'In the shop', colour: 'bg-leaf text-white' })
const low = (p: Product) => p.stock !== null && p.stock <= 5

export default function Products() {
  const { products, settings, ratings, reload } = useShop()
  const owner = useRole() === 'owner'
  const [find, setFind] = useState(''), [cat, setCat] = useState(''), [sort, setSort] = useState('')
  // The filter is in the address, so the dashboard can link straight to it.
  const [q, setQ] = useSearchParams(), only = q.get('show') ?? ''
  const setOnly = (v: string) => setQ(v ? { show: v } : {}, { replace: true })
  const [error, setError] = useState('')
  const { costs, error: costError, load: loadCosts } = useCosts(owner)
  const noCost = (p: Product) => !!costs && costOn(costs.filter((c) => c.product_id === p.id), today()) === null
  const tests: Record<string, (p: Product) => boolean> = { shop: (p) => p.published, check: (p) => p.sample, price: (p) => p.price === null, cost: noCost, low, hidden: (p) => !p.published }
  const base = products.filter((p) => (!cat || p.category === cat) && `${p.name} ${p.type}`.toLowerCase().includes(find.trim().toLowerCase()))
  const count = (k: string) => base.filter(tests[k]).length
  const last = (n: number | null | undefined) => n ?? Infinity
  const order: Record<string, (a: Product, b: Product) => number> = {
    name: (a, b) => a.name.localeCompare(b.name),
    cheap: (a, b) => last(a.price) - last(b.price) || 0,
    dear: (a, b) => (b.price ?? -1) - (a.price ?? -1),
    stock: (a, b) => last(a.stock) - last(b.stock) || 0,
    rating: (a, b) => (ratings[b.id]?.avg ?? 0) - (ratings[a.id]?.avg ?? 0),
  }
  const found = base.filter(tests[only] ?? (() => true)), list = order[sort] ? found.sort(order[sort]) : found
  const cats = [...new Set([...settings.categories, ...products.map((p) => p.category)])]
  const page = usePages(list, 20, [only, find, cat, sort].join('|'))
  const save = async (p: Product, patch: Partial<Product>) => {
    try { await saveProduct({ ...p, ...patch }); await reload(); setError('') } catch (e) { setError((e as Error).message) }
  }
  const cards = [
    { k: 'shop', name: 'In the shop', icon: icons.shop, colour: 'bg-leaf text-white' },
    { k: 'check', name: 'Needs checking', icon: icons.security, colour: 'bg-gold text-navy' },
    { k: 'price', name: 'No price yet', icon: icons.tag, colour: 'bg-orange text-navy' },
    { k: 'low', name: 'Low or sold out', icon: icons.low, colour: 'bg-[#b3261e] text-white' },
    { k: 'hidden', name: 'Hidden', icon: icons.hidden, colour: 'bg-soft text-white' },
  ]
  const cols = costs ? 'xl:grid-cols-[1fr_5.500rem_5.500rem_5.500rem_7.500rem_5rem_9rem]' : 'xl:grid-cols-[1fr_5.500rem_5.500rem_7.500rem_5rem_9rem]'
  return (
    <>
      <TitleBar title="Products">{owner ? <Link to="/admin/products/new" className="btn-main">Add a product</Link> : <p className="text-soft">Only the owner can change products.</p>}</TitleBar>
      {(error || costError) && <p role="alert" className="mt-3 rounded-md bg-white px-4 py-3 font-semibold text-[#b3261e]">{error || costError}</p>}

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-[2fr_1fr_1fr_1fr]">
        <input type="search" aria-label="Search products" placeholder="Search products" value={find} onChange={(e) => setFind(e.target.value)} className="field max-sm:col-span-2" />
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="field max-sm:col-span-2"><option value="">Every category</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value)} className="field"><option value="">Everything</option>{cards.map((c) => <option key={c.k} value={c.k}>{c.name}</option>)}{costs && <option value="cost">No cost yet</option>}</select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} className="field"><option value="">Shop order</option><option value="name">Name, A to Z</option><option value="cheap">Lowest price first</option><option value="dear">Highest price first</option><option value="stock">Lowest stock first</option><option value="rating">Best rated first</option></select>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <Progress title="Shop setup" rows={[{ name: 'Products with a price', done: base.length - count('price'), of: base.length }, costs ? { name: 'Products with a cost', done: base.length - count('cost'), of: base.length } : { name: 'Products checked', done: base.length - count('check'), of: base.length }]} />
        {cards.map((c) => <CountCard key={c.k} name={c.name} n={count(c.k)} icon={c.icon} colour={c.colour} on={only === c.k} press={() => setOnly(only === c.k ? '' : c.k)} />)}
      </div>
      {owner && count('check') > 0 && <p className="mt-3 rounded-md bg-gold px-4 py-3 text-navy"><strong>Needs checking</strong> means the price or stock is only a placeholder. Put in the real numbers, then press Confirm. Online payment stays off for a product until you do.</p>}

      <section aria-label="Product list" className="mt-3 rounded-md bg-white px-4 sm:px-5">
        <p role="status" className="pt-4 text-sm text-soft">{list.length ? `Showing ${page.from} to ${page.to} of ${plural(list.length, 'product')}` : ''}</p>
        <div aria-hidden className={`hidden gap-3 border-b border-line py-3 text-sm font-bold text-[#2558b8] xl:grid ${cols}`}><span>Product</span><span>Price (GH₵)</span>{costs && <span>Cost (GH₵)</span>}<span>Stock</span><span>Status</span><span>Rating</span><span className="text-right">Actions</span></div>
        <ul className="divide-y divide-line">
          {page.rows.map((p) => {
            const s = state(p), r = ratings[p.id]
            return (
              <li key={p.id} className={`grid items-center gap-3 py-4 ${costs ? 'grid-cols-3' : 'grid-cols-2'} ${cols}`}>
                <div className="col-span-full flex min-w-0 items-center gap-4 xl:col-span-1">
                  {p.images[0] ? <img src={p.display || p.images[0]} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-md border border-line object-cover" /> : <span className="h-16 w-16 shrink-0 rounded-md bg-mist" />}
                  <div className="min-w-0">{owner ? <Link to={`/admin/products/${p.id}`} className="font-bold text-navy hover:underline">{p.name}</Link> : <span className="font-bold text-navy">{p.name}</span>}<p className="text-sm text-soft">{p.category}</p></div>
                </div>
                <Quick key={`p${p.price}`} p={p} field="price" label="Price" />
                {costs && <CostBox p={p} costs={costs} reload={loadCosts} />}
                <Quick key={`s${p.stock}`} p={p} field="stock" label="Stock" />
                <div className="col-span-full flex flex-wrap items-center gap-2 xl:col-span-1">
                  <span className={`rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap ${s.colour}`}>{s.name}</span>
                  {p.sample && (owner ? <button onClick={() => save(p, { sample: false })} className="min-h-9 rounded-full bg-gold px-4 text-sm font-semibold text-navy hover:bg-orange">Confirm<span className="sr-only"> {p.name}</span></button> : <span className="text-sm text-lace">Needs checking</span>)}
                </div>
                <p className="col-span-full text-sm xl:col-span-1">{r ? <><Stars value={r.avg} /><br className="hidden xl:block" /> <strong>{r.avg.toFixed(1)}</strong> <span className="text-soft">({r.n})</span></> : <span className="text-soft">No ratings</span>}</p>
                {owner ? <div className="col-span-full flex items-center gap-4 xl:col-span-1 xl:justify-end"><Link to={`/admin/products/${p.id}`} className="link py-2">Edit<span className="sr-only"> {p.name}</span></Link><Link to={`/admin/ratings?product=${p.id}`} className="link py-2">Rate<span className="sr-only"> {p.name}</span></Link><button onClick={() => save(p, { published: !p.published })} className="link py-2">{p.published ? 'Hide' : 'Show'}<span className="sr-only"> {p.name}</span></button></div> : <span />}
              </li>
            )
          })}
        </ul>
        {!list.length && <p className="py-10 text-center">No products match. Clear the search, or pick another filter.</p>}
      </section>
      <Pager {...page} />
      <p className="mt-4 text-sm text-white/80">Leave stock empty if you are not counting it.{costs && ' Cost is what you pay for one yard or piece. Only you can see it. A new cost counts from today, so older sales keep their profit.'}</p>
    </>
  )
}
