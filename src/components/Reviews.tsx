import { useState, type FormEvent } from 'react'
import { addReview, isDemo } from '../lib/db'
import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'
import { plural } from '../lib/util'
import Stars from './Stars'

const words = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']

/** Ratings from real shoppers, and the form to leave one */
export default function Reviews({ p }: { p: Product }) {
  const { reviews, ratings, reload, user, need } = useShop()
  const list = reviews.filter((r) => r.product_id === p.id), stat = ratings[p.id]
  const [stars, setStars] = useState(0), [over, setOver] = useState(0)
  const [msg, setMsg] = useState(''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form)
    if (!stars) return setBad('Choose how many stars first.')
    setBusy(true); setBad(''); setMsg('')
    try {
      await addReview({ product_id: p.id, stars, name: String(f.get('name')).trim(), comment: String(f.get('comment')).trim() })
      await reload(); form.reset(); setStars(0)
      setMsg(isDemo ? 'Thank you. Your rating is showing now.' : 'Thank you. Your rating will show once the shop has checked it.')
    } catch (x) { setBad((x as Error).message) }
    setBusy(false)
  }
  return (
    <section id="reviews" aria-labelledby="rev" className="mt-16 scroll-mt-28 rounded-3xl border border-line p-5 sm:p-8">
      <h2 id="rev" className="text-3xl">Customer ratings</h2>
      <div className="mt-6 grid gap-10 md:grid-cols-[15rem_1fr_19rem]">
        <div>
          <p className="font-display text-5xl text-navy">{stat ? stat.avg.toFixed(1) : '0'}<span className="font-sans text-xl text-soft"> / 5</span></p>
          <Stars value={stat?.avg ?? 0} className="mt-2 text-2xl" />
          <p className="mt-1 text-soft">{plural(list.length, 'rating')}</p>
          <ul className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((n) => { const c = list.filter((r) => r.stars === n).length; return (
              <li key={n} className="flex items-center gap-2 text-sm"><span className="w-3">{n}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-mist"><span className="block h-full rounded-full bg-[#f5a100]" style={{ width: list.length ? `${(c / list.length) * 100}%` : 0 }} /></span><span className="w-5 text-right text-soft">{c}<span className="sr-only"> with {n} stars</span></span></li>
            ) })}
          </ul>
        </div>
        <div>
          {!list.length && <p className="text-lg">Nobody has rated this yet. Bought it? Be the first.</p>}
          <ul className="space-y-5">
            {list.slice(0, 12).map((r) => (
              <li key={r.id} className="border-b border-line pb-5 last:border-0">
                <Stars value={r.stars} /><span className="sr-only">{r.stars} out of 5</span>
                {r.comment && <p className="mt-1.5">{r.comment}</p>}
                <p className="mt-1 text-sm text-soft">{r.name}, {new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}{r.source && `. Added by the shop, from ${r.source === 'WhatsApp' || r.source === 'Instagram' ? r.source : r.source.toLowerCase()}`}</p>
              </li>
            ))}
          </ul>
        </div>
        {!user ? (
          <div className="self-start rounded-2xl bg-mist p-5"><p className="label">Bought this?</p><p className="mb-4">Sign in to give it a rating.</p><button type="button" onClick={() => need('to rate this', () => {})} className="btn-main w-full">Sign in to rate</button></div>
        ) : <form key={user.id} onSubmit={submit} className="self-start rounded-2xl bg-mist p-5">
          <fieldset onPointerLeave={() => setOver(0)}>
            <legend className="label">Rate this product</legend>
            <div className="flex items-center">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} onPointerEnter={() => setOver(n)} className="cursor-pointer p-1 has-focus-visible:outline-3 has-focus-visible:outline-orange">
                  <input type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" /><span className="sr-only">{plural(n, 'star')}, {words[n]}</span>
                  <svg viewBox="0 0 20 20" aria-hidden="true" className="h-8 w-8" fill={n <= (over || stars) ? '#f5a100' : '#c4ccda'}><path d="M10 1.600l2.600 5.300 5.800.8-4.200 4.100 1 5.800L10 14.900l-5.200 2.700 1-5.800L1.600 7.700l5.800-.8z" /></svg>
                </label>
              ))}
            </div>
            <p className="h-6 text-sm text-soft">{words[over || stars]}</p>
          </fieldset>
          <label className="mt-2 block"><span className="label">Your name</span><input name="name" defaultValue={user.name.split(' ')[0]} required maxLength={40} autoComplete="given-name" className="field" /></label>
          <label className="mt-3 block"><span className="label">What did you think? (optional)</span><textarea name="comment" rows={3} maxLength={500} className="field" /></label>
          {bad && <p role="alert" className="mt-3 font-semibold text-[#b3261e]">{bad}</p>}
          <p role="status" className="mt-3 font-semibold text-leaf empty:hidden">{msg}</p>
          <button disabled={busy} className="btn-main mt-4 w-full rounded-full">{busy ? 'Sending…' : 'Send rating'}</button>
        </form>}
      </div>
    </section>
  )
}
