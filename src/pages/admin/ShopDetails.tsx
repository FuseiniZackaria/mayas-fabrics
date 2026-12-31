import { useEffect, useState, type FormEvent } from 'react'
import { saveSettings } from '../../lib/db'
import { FRAGRANCE } from '../../lib/seed'
import { useShop } from '../../lib/shop'
import type { Settings } from '../../lib/types'
import { dayNames, plural } from '../../lib/util'
import { CountCard, icons, Progress, Sheet, TitleBar } from './board'

const lines = (t: string) => [...new Set(t.split('\n').map((x) => x.trim()).filter(Boolean))]
const profile = ['phone', 'whatsapp', 'hours', 'address', 'map_url', 'story', 'handle', 'instagram', 'tiktok', 'facebook'] as const
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
const check = 'h-5 w-5 accent-navy'

export default function ShopDetails() {
  const { settings, products, loading, reload } = useShop()
  const [s, setS] = useState<Settings>(settings)
  const [cats, setCats] = useState(''), [day, setDay] = useState('')
  const [msg, setMsg] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { if (!loading) { setS(settings); setCats(settings.categories.join('\n')); setDay('') } }, [loading, settings])
  const set = (patch: Partial<Settings>) => { setS((c) => ({ ...c, ...patch })); setMsg('') }
  const withDay = () => (day ? [...new Set([...s.no_delivery_dates, day])].sort() : s.no_delivery_dates)
  const next = (): Settings => ({ ...s, categories: lines(cats), no_delivery_dates: withDay() })
  const changed = !loading && JSON.stringify(next()) !== JSON.stringify(settings)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    const wa = s.whatsapp.replace(/\D/g, '').replace(/^0/, '233')
    try { await saveSettings({ ...next(), whatsapp: wa, zones: s.zones.filter((z) => z.name.trim()) }); await reload(); setMsg('Saved') } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  const text = (k: 'phone' | 'whatsapp' | 'handle' | 'hours' | 'instagram' | 'tiktok' | 'facebook' | 'map_url', label: string, type = 'text') => (
    <label><span className="label">{label}</span><input type={type} value={s[k]} placeholder={type === 'url' ? 'https://' : ''} onChange={(e) => set({ [k]: e.target.value })} className="field" /></label>
  )
  const list = lines(cats), inCat = (c: string) => products.filter((p) => p.category === c).length
  return (
    <form onSubmit={submit}>
      <TitleBar title="Shop details"><p className="text-soft">What shoppers see about your shop</p></TitleBar>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <Progress title="Shop profile" rows={[{ name: 'Contact details filled in', done: profile.filter((k) => s[k].trim()).length, of: profile.length }, { name: 'Categories with products', done: list.filter(inCat).length, of: list.length }]} />
        <CountCard name="Social links" n={[s.instagram, s.tiktok, s.facebook].filter((x) => x.trim()).length} icon={icons.staff} colour="bg-orange text-navy" press={() => jump('social')} />
        <CountCard name="Delivery days a week" n={s.delivery_days.length} icon={icons.box} colour="bg-leaf text-white" press={() => jump('delivery')} />
        <CountCard name="Areas with a fee" n={s.zones.filter((z) => z.name.trim()).length} icon={icons.tag} colour="bg-gold text-navy" press={() => jump('areas')} />
        <CountCard name="Days off" n={s.no_delivery_dates.length} icon={icons.stop} colour="bg-[#b3261e] text-white" press={() => jump('off')} />
        <CountCard name="Categories" n={list.length} icon={icons.products} colour="bg-[#2558b8] text-white" press={() => jump('cats')} />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Sheet title="Contact">
          <div className="grid gap-4 sm:grid-cols-2">
            {text('phone', 'Phone', 'tel')}{text('whatsapp', 'WhatsApp number', 'tel')}{text('hours', 'Opening hours')}{text('map_url', 'Google Maps link', 'url')}
            <label className="sm:col-span-2"><span className="label">Address</span><textarea rows={5} value={s.address} onChange={(e) => set({ address: e.target.value })} className="field" /></label>
          </div>
        </Sheet>
        <Sheet id="social" title="About and social media">
          <div className="grid gap-4 sm:grid-cols-2">
            {text('handle', 'Social media name')}{text('instagram', 'Instagram link', 'url')}{text('tiktok', 'TikTok link', 'url')}{text('facebook', 'Facebook link', 'url')}
            <label className="sm:col-span-2"><span className="label">About the shop</span><textarea rows={5} value={s.story} onChange={(e) => set({ story: e.target.value })} className="field" /></label>
          </div>
        </Sheet>

        <Sheet id="delivery" title="Delivery">
          <fieldset><legend className="label">Delivery days</legend>
            <div className="flex flex-wrap gap-2">{dayNames.map((d, i) => (
              <label key={d} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line px-4 font-semibold text-navy has-checked:border-navy has-checked:bg-mist has-focus-visible:outline-3 has-focus-visible:outline-orange">
                <input type="checkbox" className={check} checked={s.delivery_days.includes(i)} onChange={(e) => set({ delivery_days: e.target.checked ? [...s.delivery_days, i].sort() : s.delivery_days.filter((x) => x !== i) })} />{d}</label>))}</div></fieldset>
          <label className="mt-4 flex min-h-11 items-center gap-2"><input type="checkbox" className={check} checked={s.pickup} onChange={(e) => set({ pickup: e.target.checked })} />Customers can pick up from the shop</label>
          <div id="off" className="mt-5 scroll-mt-4">
            <h3 className="font-sans font-semibold">Days off</h3>
            <p className="text-sm text-soft">Dates with no delivery, such as holidays.</p>
            <ul className="mt-2 flex flex-wrap gap-2 empty:hidden">{s.no_delivery_dates.map((d) => (
              <li key={d} className="flex items-center gap-3 rounded-full bg-mist py-1 pr-2 pl-4">{new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })}
                <button type="button" aria-label={`Remove ${d}`} onClick={() => set({ no_delivery_dates: s.no_delivery_dates.filter((x) => x !== d) })} className="grid h-9 w-9 place-items-center rounded-full text-xl text-[#b3261e] hover:bg-white">×</button></li>))}</ul>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <input type="date" aria-label="New day off" value={day} onChange={(e) => { setDay(e.target.value); setMsg('') }} className="field w-48 py-2" />
              <button type="button" disabled={!day} onClick={() => { set({ no_delivery_dates: withDay() }); setDay('') }} className="btn-line min-h-11 py-2">Add day off</button>
            </div>
          </div>
        </Sheet>
        <Sheet id="areas" title="Areas and fees" note="Until you add areas, customers are told the fee will be agreed by phone.">
          <ul className="space-y-3">{s.zones.map((z, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 rounded-md bg-mist p-3">
              <input aria-label="Area" placeholder="Area" value={z.name} onChange={(e) => set({ zones: s.zones.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} className="field min-w-32 flex-1" />
              <label className="flex items-center gap-2">GH₵<input aria-label="Fee" type="number" min="0" step="0.5" required value={Number.isNaN(z.fee) || z.fee === null ? '' : z.fee} onChange={(e) => set({ zones: s.zones.map((x, n) => (n === i ? { ...x, fee: e.target.valueAsNumber } : x)) })} className="field w-24" /></label>
              <button type="button" className="min-h-11 font-semibold text-[#b3261e] underline underline-offset-4" onClick={() => set({ zones: s.zones.filter((_, n) => n !== i) })}>Remove<span className="sr-only"> {z.name}</span></button>
            </li>))}</ul>
          <button type="button" onClick={() => set({ zones: [...s.zones, { name: '', fee: NaN }] })} className={`btn-line ${s.zones.length ? 'mt-4' : ''}`}>Add an area</button>
        </Sheet>

        <Sheet id="cats" title="Categories" note="One per line, in the order shoppers see them. Shoppers only see a category once it has a product.">
          <textarea aria-label="Categories, one per line" rows={16} value={cats} onChange={(e) => { setCats(e.target.value); setMsg('') }} className="field" />
        </Sheet>
        <Sheet title="Women and men" note="Tick where each category shows when a shopper taps a hanger.">
          <div aria-hidden className="grid grid-cols-[1fr_5rem_4rem] border-b border-line pb-2 text-sm font-bold text-[#2558b8]"><span>Category</span><span>Women</span><span>Men</span></div>
          <ul className="divide-y divide-line">
            {list.filter((c) => !FRAGRANCE.includes(c)).map((c) => (
              <li key={c} className="grid grid-cols-[1fr_5rem_4rem] items-center"><p className="min-w-0 py-2"><span className="font-semibold text-navy">{c}</span> <span className="text-sm whitespace-nowrap text-soft">{plural(inCat(c), 'product')}</span></p>
                {([['women_categories', 'Women'], ['men_categories', 'Men']] as const).map(([k, n]) => (
                  <label key={k} className="flex min-h-11 items-center"><input type="checkbox" className={check} checked={s[k].includes(c)} onChange={(e) => set({ [k]: e.target.checked ? [...s[k], c] : s[k].filter((x) => x !== c) })} /><span className="sr-only">{n}: {c}</span></label>))}
              </li>))}
          </ul>
        </Sheet>
      </div>

      <div className="sticky bottom-3 z-10 mt-3 flex flex-wrap items-center gap-4 rounded-md bg-white px-5 py-3 shadow-[0_0_24px_rgb(0_0_0/0.45)]">
        <button disabled={busy} className="btn-main">{busy ? 'Saving…' : 'Save details'}</button>
        {error ? <p role="alert" className="font-semibold text-[#b3261e]">{error}</p> : <p role="status" className={`font-semibold ${changed ? 'text-lace' : 'text-leaf'}`}>{changed ? 'You have changes that are not saved' : msg}</p>}
      </div>
    </form>
  )
}
