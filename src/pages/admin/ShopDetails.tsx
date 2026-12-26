import { useEffect, useState, type FormEvent } from 'react'
import { saveSettings } from '../../lib/db'
import { FRAGRANCE } from '../../lib/seed'
import { useShop } from '../../lib/shop'
import type { Settings } from '../../lib/types'
import { dayNames } from '../../lib/util'

export default function ShopDetails() {
  const { settings, loading, reload } = useShop()
  const [s, setS] = useState<Settings>(settings)
  const [cats, setCats] = useState(''), [dates, setDates] = useState('')
  const [msg, setMsg] = useState(''), [error, setError] = useState('')
  useEffect(() => { if (!loading) { setS(settings); setCats(settings.categories.join('\n')); setDates(settings.no_delivery_dates.join('\n')) } }, [loading, settings])
  const set = (patch: Partial<Settings>) => { setS((c) => ({ ...c, ...patch })); setMsg('') }
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    const lines = (t: string) => [...new Set(t.split('\n').map((x) => x.trim()).filter(Boolean))]
    const d = lines(dates)
    if (d.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x))) return setError('Write each date as year-month-day, like 2026-12-25.')
    const wa = s.whatsapp.replace(/\D/g, '').replace(/^0/, '233')
    try { await saveSettings({ ...s, whatsapp: wa, categories: lines(cats), no_delivery_dates: d, zones: s.zones.filter((z) => z.name.trim()) }); await reload(); setMsg('Saved') } catch (x) { setError((x as Error).message) }
  }
  const text = (k: 'phone' | 'whatsapp' | 'handle' | 'hours' | 'instagram' | 'tiktok' | 'facebook' | 'map_url', label: string, type = 'text') => (
    <label><span className="label">{label}</span><input type={type} value={s[k]} placeholder={type === 'url' ? 'https://' : ''} onChange={(e) => set({ [k]: e.target.value })} className="field" /></label>
  )
  return (
    <form onSubmit={submit} className="max-w-4xl space-y-11">
      <h1 className="text-4xl">Shop details</h1>
      <section className="grid gap-5 md:grid-cols-2">
        <h2 className="text-2xl md:col-span-2">Contact</h2>
        {text('phone', 'Phone', 'tel')}{text('whatsapp', 'WhatsApp number', 'tel')}{text('hours', 'Opening hours')}{text('handle', 'Social media name')}
        {text('instagram', 'Instagram link', 'url')}{text('tiktok', 'TikTok link', 'url')}{text('facebook', 'Facebook link', 'url')}{text('map_url', 'Google Maps link', 'url')}
        <label><span className="label">Address</span><textarea rows={4} value={s.address} onChange={(e) => set({ address: e.target.value })} className="field" /></label>
        <label><span className="label">About the shop</span><textarea rows={4} value={s.story} onChange={(e) => set({ story: e.target.value })} className="field" /></label>
      </section>
      <section>
        <h2 className="text-2xl">Delivery</h2>
        <fieldset className="mt-4"><legend className="label">Delivery days</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">{dayNames.map((d, i) => <label key={d} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-navy" checked={s.delivery_days.includes(i)} onChange={(e) => set({ delivery_days: e.target.checked ? [...s.delivery_days, i].sort() : s.delivery_days.filter((x) => x !== i) })} />{d}</label>)}</div></fieldset>
        <label className="mt-3 flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-navy" checked={s.pickup} onChange={(e) => set({ pickup: e.target.checked })} />Customers can pick up from the shop</label>
        <h3 className="mt-6 font-sans font-semibold">Areas and fees</h3>
        <p className="text-soft">Until you add areas, customers are told the fee will be agreed by phone.</p>
        <ul className="mt-3 space-y-3">{s.zones.map((z, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3">
            <input aria-label="Area" placeholder="Area" value={z.name} onChange={(e) => set({ zones: s.zones.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} className="field w-60" />
            <label className="flex items-center gap-2">GH₵<input aria-label="Fee" type="number" min="0" step="0.5" required value={Number.isNaN(z.fee) ? '' : z.fee} onChange={(e) => set({ zones: s.zones.map((x, n) => (n === i ? { ...x, fee: e.target.valueAsNumber } : x)) })} className="field w-28" /></label>
            <button type="button" className="underline" onClick={() => set({ zones: s.zones.filter((_, n) => n !== i) })}>Remove</button>
          </li>))}</ul>
        <button type="button" onClick={() => set({ zones: [...s.zones, { name: '', fee: NaN }] })} className="btn-line mt-4">Add an area</button>
      </section>
      <section className="grid gap-5 md:grid-cols-2">
        <label><span className="label">Dates with no delivery, one per line</span><textarea rows={6} value={dates} onChange={(e) => { setDates(e.target.value); setMsg('') }} placeholder="2026-12-25" className="field" /></label>
        <label><span className="label">Categories, one per line</span><textarea rows={6} value={cats} onChange={(e) => { setCats(e.target.value); setMsg('') }} className="field" /><span className="mt-1 block text-sm text-soft">Shoppers only see a category once it has a product.</span></label>
      </section>
      <section>
        <h2 className="text-2xl">Women and men</h2>
        <p className="mt-1 text-soft">Tick where each category shows when a shopper taps a mannequin.</p>
        <ul className="mt-4 divide-y divide-line">
          {cats.split('\n').map((c) => c.trim()).filter((c) => c && !FRAGRANCE.includes(c)).map((c) => (
            <li key={c} className="flex flex-wrap items-center gap-x-6 py-1"><span className="w-56">{c}</span>
              {([['women_categories', 'Women'], ['men_categories', 'Men']] as const).map(([k, n]) => (
                <label key={k} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-navy" checked={s[k].includes(c)} onChange={(e) => set({ [k]: e.target.checked ? [...s[k], c] : s[k].filter((x) => x !== c) })} />{n}<span className="sr-only">: {c}</span></label>))}
            </li>))}
        </ul>
      </section>
      {error && <p role="alert" className="font-semibold text-[#b3261e]">{error}</p>}
      <div className="sticky bottom-0 flex items-center gap-4 border-t border-line bg-white py-4"><button className="btn-main">Save details</button><span role="status" className="font-semibold text-leaf">{msg}</span></div>
    </form>
  )
}
