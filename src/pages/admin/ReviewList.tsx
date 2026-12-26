import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import Stars from '../../components/Stars'
import { addShopReview, approveReview, deleteReview, getReviews } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Review } from '../../lib/types'

/** The owner reads new ratings here and decides which ones shoppers see. */
export default function ReviewList() {
  const { products, reload } = useShop()
  const [list, setList] = useState<Review[] | null>(null), [error, setError] = useState('')
  const load = useCallback(async () => { try { setList(await getReviews(true)); setError('') } catch { setError('Ratings could not load. Check your connection.') } }, [])
  useEffect(() => { void load() }, [load])
  const [q, setQ] = useSearchParams(), pick = q.get('product') ?? ''
  const [saved, setSaved] = useState('')
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form), v = (k: string) => String(f.get(k) ?? '').trim()
    setSaved('')
    await act(addShopReview({ product_id: v('product'), name: v('name'), stars: Number(v('stars')), comment: v('comment'), source: v('source') }).then(() => { form.reset(); setSaved('Added. Shoppers can see it now.') }))
  }
  const act = async (job: Promise<void>) => { try { await job; await load(); await reload(); setError('') } catch (e) { setError((e as Error).message) } }
  return (
    <>
      <h1 className="text-4xl">Ratings</h1>
      <p className="mt-2 max-w-2xl text-soft">New ratings wait here until you show them. Show honest ones, good or bad: shoppers trust a shop more when they see both.</p>
      {error && <p role="alert" className="mt-4 font-semibold text-[#b3261e]">{error}</p>}
      <form onSubmit={add} className="mt-7 max-w-3xl rounded-md bg-mist p-5">
        <h2 className="text-2xl">Add a rating for a customer</h2>
        <p className="mt-1 mb-4 text-soft">For what a real customer told you in the shop or in a message. The product page says it was added by the shop.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="label">Product</span><select name="product" required value={pick} onChange={(e) => setQ(e.target.value ? { product: e.target.value } : {}, { replace: true })} className="field"><option value="">Choose a product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span className="label">Stars</span><select name="stars" required defaultValue="" className="field"><option value="">Choose</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}</select></label>
          <label><span className="label">Where they told you</span><select name="source" required defaultValue="" className="field"><option value="">Choose</option>{['In the shop', 'WhatsApp', 'Instagram', 'A phone call'].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label><span className="label">Customer’s name</span><input name="name" required maxLength={40} className="field" /></label>
          <label><span className="label">What they said (optional)</span><input name="comment" maxLength={500} className="field" /></label>
        </div>
        <button className="btn-main mt-4">Add rating</button>
        <p role="status" className="mt-3 font-semibold text-leaf empty:hidden">{saved}</p>
      </form>
      {list && !list.length && <p className="mt-8 text-lg">No ratings yet. After a sale, send the customer the product link and ask for one.</p>}
      <ul className="mt-6 divide-y divide-line border-y border-line empty:hidden">
        {list?.filter((r) => !pick || r.product_id === pick).map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
            <div className="min-w-0 max-w-xl">
              <p className="font-semibold text-navy">{products.find((p) => p.id === r.product_id)?.name ?? 'Deleted product'}</p>
              <p className="mt-1 flex items-center gap-2"><Stars value={r.stars} /><span className="sr-only">{r.stars} out of 5</span><span className="text-soft">{r.name}{r.source && `, ${r.source.toLowerCase()}`}{!r.approved && ', waiting'}</span></p>
              {r.comment && <p className="mt-1">{r.comment}</p>}
            </div>
            <div className="flex items-center gap-4">
              {!r.approved && <button onClick={() => act(approveReview(r.id))} className="min-h-10 rounded-md bg-navy px-4 font-semibold text-white">Show</button>}
              <button onClick={() => confirm('Delete this rating? This cannot be undone.') && act(deleteReview(r.id))} className="min-h-10 text-[#b3261e] underline">Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
