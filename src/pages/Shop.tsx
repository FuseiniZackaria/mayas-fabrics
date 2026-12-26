import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import FragranceHero from '../components/FragranceHero'
import PrintHero from '../components/PrintHero'
import ProductCard from '../components/ProductCard'
import { useShop } from '../lib/shop'
import { FRAGRANCE } from '../lib/seed'
import { useTitle, waLink } from '../lib/util'

export default function Shop() {
  const { products, settings, loading } = useShop()
  const [q, setQ] = useSearchParams()
  const cat = q.get('category') ?? '', group = q.get('group') ?? '', type = q.get('type') ?? '', find = q.get('find') ?? '', sort = q.get('sort') ?? ''
  const set = (patch: Record<string, string>) => {
    const n = new URLSearchParams(q)
    for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k)
    setQ(n, { replace: 'find' in patch, preventScrollReset: true })
  }
  const live = useMemo(() => products.filter((p) => p.published), [products])
  const cats = useMemo(() => {
    const used = new Set(live.map((p) => p.category))
    return [...settings.categories.filter((c) => used.has(c)), ...[...used].filter((c) => !settings.categories.includes(c))]
  }, [live, settings])
  const inGroup = live.filter((p) =>
    cat ? p.category === cat : group === 'lace' ? /lace/i.test(p.category) : group === 'fragrance' ? FRAGRANCE.includes(p.category) : group === 'fabric' ? !FRAGRANCE.includes(p.category) : true)
  const types = [...new Set(inGroup.map((p) => p.type).filter(Boolean))].sort()
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const list = inGroup
    .filter((p) => !type || p.type === type)
    .filter((p) => { const t = `${p.name} ${p.type} ${p.category} ${p.description} ${p.options.map((o) => o.name).join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)) })
    .sort((a, b) => sort === 'low' ? (a.price ?? 1e9) - (b.price ?? 1e9) : sort === 'high' ? (b.price ?? -1) - (a.price ?? -1) : 0)
  const title = cat || (group === 'lace' ? 'Lace' : group === 'fragrance' ? 'Fragrance' : group === 'fabric' ? 'All fabrics' : 'All products')
  useTitle(title)
  const pick = (on: boolean) => `block w-full rounded-md px-3 py-2 text-left whitespace-nowrap ${on ? 'bg-navy font-semibold text-white' : 'hover:bg-mist'}`
  const prints = /african/i.test(cat), scents = !cat && group === 'fragrance', hero = prints || scents
  return (
    <>
    {prints && <PrintHero title={title} />}
    {scents && <FragranceHero title={title} />}
    <div id={hero ? 'products' : undefined} className="wrap grid scroll-mt-24 gap-8 pt-10 lg:grid-cols-[230px_1fr] lg:gap-12">
      <nav aria-label="Categories" className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:overflow-visible lg:px-0">
        <ul className="flex gap-1 pb-2 lg:sticky lg:top-28 lg:block lg:space-y-0.5">
          <li><button className={pick(!cat && !group)} aria-pressed={!cat && !group} onClick={() => set({ category: '', group: '', type: '' })}>All products</button></li>
          {cats.map((c) => <li key={c}><button className={pick(c === cat)} aria-pressed={c === cat} onClick={() => set({ category: c, group: '', type: '' })}>{c}</button></li>)}
        </ul>
      </nav>
      <div>
        {!hero && <h1 className="mb-6 text-4xl sm:text-5xl">{title}</h1>}
        <div className="grid gap-3 border-b border-line pb-6 sm:grid-cols-[1fr_auto_auto]">
          <input type="search" aria-label="Search products" placeholder="Search by colour, scent or fabric" value={find} onChange={(e) => set({ find: e.target.value })} className="field" />
          <select aria-label="Type" value={type} onChange={(e) => set({ type: e.target.value })} className="field sm:w-52">
            <option value="">Every type</option>{types.map((t) => <option key={t}>{t}</option>)}
          </select>
          <select aria-label="Sort by" value={sort} onChange={(e) => set({ sort: e.target.value })} className="field sm:w-48">
            <option value="">Newest first</option><option value="low">Lowest price</option><option value="high">Highest price</option>
          </select>
        </div>
        <p className="mt-4 text-soft" aria-live="polite">{loading ? 'Loading products…' : `${list.length} ${list.length === 1 ? 'product' : 'products'}`}</p>
        {!loading && !list.length && (
          <div className="mt-6 rounded-md bg-mist p-8">
            <p className="mb-5 text-lg">Nothing here matches that yet. The shop has more than we have photographed, so ask us.</p>
            <a className="btn-main" href={waLink(settings, `Hello Maya’s Fabrics, do you have ${find || type || title}?`)}>Ask on WhatsApp</a>
          </div>
        )}
        <div className="cards mt-6 lg:!grid-cols-3 xl:!grid-cols-4">{list.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      </div>
    </div>
    </>
  )
}
