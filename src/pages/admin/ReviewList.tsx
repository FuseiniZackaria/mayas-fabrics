import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import Stars from '../../components/Stars'
import { addShopReview, approveReview, deleteReview, getReviews } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Review } from '../../lib/types'
import { plural } from '../../lib/util'
import { CountCard, icons, Pager, Sheet, TitleBar, usePages } from './board'

const tests: Record<string, (r: Review) => boolean> = {
  waiting: (r) => !r.approved, shown: (r) => r.approved, high: (r) => r.stars >= 4, low: (r) => r.stars <= 3, shop: (r) => !!r.source,
}
const cards = [
  { k: 'waiting', name: 'Waiting for you', icon: icons.activity, colour: 'bg-orange text-navy' },
  { k: 'shown', name: 'Shown to shoppers', icon: icons.tick, colour: 'bg-leaf text-white' },
  { k: 'high', name: '4 or 5 stars', icon: icons.ratings, colour: 'bg-gold text-navy' },
  { k: 'low', name: '3 stars or less', icon: icons.low, colour: 'bg-[#b3261e] text-white' },
  { k: 'shop', name: 'Added by you', icon: icons.shop, colour: 'bg-[#2558b8] text-white' },
]
const sorts: Record<string, (a: Review, b: Review) => number> = {
  wait: (a, b) => Number(a.approved) - Number(b.approved) || b.created_at.localeCompare(a.created_at),
  new: (a, b) => b.created_at.localeCompare(a.created_at),
  high: (a, b) => b.stars - a.stars,
  low: (a, b) => a.stars - b.stars,
}

/** The average shoppers see, and how many people gave each number of stars */
function Breakdown({ list }: { list: Review[] }) {
  const avg = list.length ? list.reduce((t, r) => t + r.stars, 0) / list.length : 0
  return (
    <section className="col-span-2 rounded-md bg-white p-5 sm:col-span-3 xl:col-span-2">
      <h2 className="font-sans text-lg font-bold">Average rating</h2>
      <p className="mt-1 flex items-center gap-2">{list.length ? <><strong className="text-2xl text-navy">{avg.toFixed(1)}</strong><Stars value={avg} /><span className="text-sm text-soft">from {list.length}</span></> : <span className="text-soft">Nothing shown to shoppers yet</span>}</p>
      <ul className="mt-2 space-y-1">
        {[5, 4, 3, 2, 1].map((s) => {
          const n = list.filter((r) => r.stars === s).length
          return (
            <li key={s} className="flex items-center gap-2 text-sm">
              <span className="w-12 whitespace-nowrap text-soft">{plural(s, 'star')}</span>
              <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-line/70"><span className="block h-full rounded-full bg-navy" style={{ width: `${list.length ? (n / list.length) * 100 : 0}%` }} /></span>
              <strong className="w-6 text-right text-navy">{n}</strong>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The owner reads new ratings here and decides which ones shoppers see. */
export default function ReviewList() {
  const { products, reload } = useShop()
  const [list, setList] = useState<Review[] | null>(null), [error, setError] = useState('')
  const load = useCallback(async () => { try { setList(await getReviews(true)); setError('') } catch { setError('Ratings could not load. Check your connection.') } }, [])
  useEffect(() => { void load() }, [load])
  // "Rate" on the Products page links here with a product, ready to add a rating for it.
  const [q, setQ] = useSearchParams(), pick = q.get('product') ?? ''
  const [adding, setAdding] = useState(!!pick), [saved, setSaved] = useState('')
  const [find, setFind] = useState(''), [show, setShow] = useState(''), [sort, setSort] = useState('wait')

  const act = async (job: Promise<void>) => { try { await job; await load(); await reload(); setError(''); return true } catch (e) { setError((e as Error).message); return false } }
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form), v = (k: string) => String(f.get(k) ?? '').trim()
    setSaved('')
    if (await act(addShopReview({ product_id: v('product'), name: v('name'), stars: Number(v('stars')), comment: v('comment'), source: v('source') }))) { form.reset(); setSaved('Added. Shoppers can see it now.') }
  }

  const product = (id: string) => products.find((p) => p.id === id)
  const text = find.trim().toLowerCase()
  const base = (list ?? []).filter((r) => (!pick || r.product_id === pick) && (!text || `${r.name} ${r.comment} ${product(r.product_id)?.name ?? ''}`.toLowerCase().includes(text)))
  const rows = base.filter(tests[show] ?? (() => true)).sort(sorts[sort])
  const page = usePages(rows, 10, [pick, text, show, sort].join('|'))
  const cols = 'xl:grid-cols-[1.200fr_7rem_1.500fr_7rem_9rem]'
  return (
    <>
      <TitleBar title="Ratings"><button type="button" aria-expanded={adding} onClick={() => { setAdding(!adding); setSaved('') }} className={adding ? 'btn-line' : 'btn-main'}>{adding ? 'Close' : 'Add a rating'}</button></TitleBar>
      {error && <p role="alert" className="mt-3 rounded-md bg-white px-4 py-3 font-semibold text-[#b3261e]">{error}</p>}

      {adding && (
        <Sheet title="Add a rating for a customer" note="For what a real customer told you in the shop or in a message. The product page says it was added by the shop." className="mt-3">
          <form onSubmit={add}>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <label className="sm:col-span-2"><span className="label">Product</span><select key={`${pick}${products.length}`} name="product" required defaultValue={pick} className="field"><option value="">Choose a product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label><span className="label">Stars</span><select name="stars" required defaultValue="" className="field"><option value="">Choose</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}</select></label>
              <label><span className="label">Where they told you</span><select name="source" required defaultValue="" className="field"><option value="">Choose</option>{['In the shop', 'WhatsApp', 'Instagram', 'A phone call'].map((n) => <option key={n}>{n}</option>)}</select></label>
              <label className="xl:col-span-1"><span className="label">Customer’s name</span><input name="name" required maxLength={40} className="field" /></label>
              <label className="xl:col-span-3"><span className="label">What they said (optional)</span><input name="comment" maxLength={500} className="field" /></label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4"><button className="btn-main">Add rating</button><p role="status" className="font-semibold text-leaf">{saved}</p></div>
          </form>
        </Sheet>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-[2fr_1fr_1fr_1fr]">
        <input type="search" aria-label="Search ratings" placeholder="Search customer, product or comment" value={find} onChange={(e) => setFind(e.target.value)} className="field max-sm:col-span-2" />
        <select aria-label="Product" value={pick} onChange={(e) => setQ(e.target.value ? { product: e.target.value } : {}, { replace: true })} className="field max-sm:col-span-2"><option value="">Every product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)} className="field"><option value="">All ratings</option>{cards.map((c) => <option key={c.k} value={c.k}>{c.name}</option>)}</select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} className="field"><option value="wait">Waiting first</option><option value="new">Newest first</option><option value="high">Most stars first</option><option value="low">Fewest stars first</option></select>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <Breakdown list={base.filter((r) => r.approved)} />
        {cards.map((c) => <CountCard key={c.k} name={c.name} n={base.filter(tests[c.k]).length} icon={c.icon} colour={c.colour} on={show === c.k} press={() => setShow(show === c.k ? '' : c.k)} />)}
      </div>

      <section aria-label="Rating list" className="mt-3 rounded-md bg-white px-4 sm:px-5">
        <p role="status" className="pt-4 text-sm text-soft">{!list && !error ? 'Loading…' : rows.length ? `Showing ${page.from} to ${page.to} of ${plural(rows.length, 'rating')}` : ''}</p>
        <div aria-hidden className={`hidden gap-4 border-b border-line py-3 text-sm font-bold text-[#2558b8] xl:grid ${cols}`}><span>Product</span><span>Rating</span><span>What they said</span><span>Status</span><span className="text-right">Actions</span></div>
        <ul className="divide-y divide-line">
          {page.rows.map((r) => {
            const p = product(r.product_id), src = p && (p.display || p.images[0])
            return (
              <li key={r.id} className={`grid gap-3 py-4 xl:items-center xl:gap-4 ${cols}`}>
                <div className="flex min-w-0 items-center gap-4">
                  {src ? <img src={src} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-md border border-line object-cover" /> : <span className="h-16 w-16 shrink-0 rounded-md bg-mist" />}
                  <p className="min-w-0 font-bold text-navy">{p?.name ?? 'Deleted product'}</p>
                </div>
                <p><Stars value={r.stars} className="text-lg" /><span className="sr-only">{r.stars} out of 5</span></p>
                <div className="min-w-0">
                  <p><strong className="text-navy">{r.name}</strong> <span className="text-sm text-soft">{new Date(r.created_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })}{r.source && `, ${r.source.replace(/^(In|A) /, (x) => x.toLowerCase())}`}</span></p>
                  <p className={`break-words ${r.comment ? '' : 'text-sm text-soft'}`}>{r.comment || 'No comment'}</p>
                </div>
                <p><span className={`rounded-full px-3 py-1 text-sm font-semibold ${r.approved ? 'bg-leaf text-white' : 'bg-orange text-navy'}`}>{r.approved ? 'Shown' : 'Waiting'}</span></p>
                <div className="flex items-center gap-4 xl:justify-end">
                  {!r.approved && <button onClick={() => act(approveReview(r.id))} className="min-h-11 rounded-full bg-navy px-5 font-semibold text-white hover:bg-[#123a8c]">Show<span className="sr-only"> the rating from {r.name}</span></button>}
                  <button onClick={() => confirm(`Delete the rating from ${r.name}? This cannot be undone.`) && act(deleteReview(r.id))} className="min-h-11 font-semibold text-[#b3261e] underline underline-offset-4">Delete<span className="sr-only"> the rating from {r.name}</span></button>
                </div>
              </li>
            )
          })}
        </ul>
        {list && !rows.length && <p className="py-10 text-center">{list.length ? 'No ratings match. Clear the search, or pick another filter.' : 'No ratings yet. After a sale, send the customer the product link and ask for one.'}</p>}
      </section>
      <Pager {...page} />
      <p className="mt-4 text-sm text-white/80">New ratings wait here until you show them. Show honest ones, good or bad: shoppers trust a shop more when they see both.</p>
    </>
  )
}
