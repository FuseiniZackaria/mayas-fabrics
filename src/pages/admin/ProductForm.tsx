import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { deleteProduct, saveCost, saveProduct, uploadPhoto } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Product, ProductOption } from '../../lib/types'
import { fabricsOf, isFabric } from '../../lib/fabrics'
import { costOn } from '../../lib/figures'
import { slugify } from '../../lib/util'
import { CountCard, icons, Progress, Sheet, TitleBar } from './board'
import { readCost, today, useCosts } from './costs'

const blank = (category: string): Product => ({ id: crypto.randomUUID(), slug: '', name: '', category, type: '', description: '', price: null, was_price: null, unit: 'yard', min_qty: 1, stock: null, options: [], images: [], display: '', sample: false, featured: false, published: true, created_at: new Date().toISOString() })

const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
const amount = (n: number | null | undefined) => (n == null ? '–' : n.toLocaleString('en-GB', { maximumFractionDigits: 2 }))
const check = 'h-5 w-5 shrink-0 accent-navy', small = 'min-h-11 font-semibold underline underline-offset-4', red = `${small} text-[#b3261e]`

export default function ProductForm() {
  const { id } = useParams()
  const { products, settings, loading, reload } = useShop()
  const go = useNavigate()
  const isNew = id === 'new'
  const [p, setP] = useState<Product | null>(null)
  const [first, setFirst] = useState<Product | null>(null) // as it was when the page opened
  const [brighten, setBrighten] = useState(true)
  const [busy, setBusy] = useState(''), [error, setError] = useState('')
  const { costs } = useCosts()
  const [cost, setCost] = useState<string | null>(null) // null until the owner types in it
  const ask = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (loading) return
    if (p) return
    const start = isNew ? blank(settings.categories[0]) : products.find((x) => x.id === id) ?? null
    setP(start); setFirst(start)
  }, [loading, id, isNew, products, settings, p])
  if (loading) return <p className="rounded-md bg-white p-5" role="status">Loading…</p>
  if (!p) return <p className="rounded-md bg-white p-5">That product was deleted. <Link className="link" to="/admin/products">Back to products</Link></p>

  const oldCost = costOn((costs ?? []).filter((c) => c.product_id === p.id), today())
  const set = (patch: Partial<Product>) => setP((c) => ({ ...c!, ...patch }))
  const setOpt = (i: number, patch: Partial<ProductOption>) => setP((c) => ({ ...c!, options: c!.options.map((o, n) => (n === i ? { ...o, ...patch } : o)) }))
  const upload = async (files: FileList | null, then: (urls: string[]) => void) => {
    const list = [...(files ?? [])] // copied, because the file box is emptied while the first photo uploads
    if (!list.length) return
    setBusy('Adding photos…'); setError('')
    try { const urls: string[] = []; for (const f of list) urls.push(await uploadPhoto(f, brighten)); then(urls) } catch (e) { setError((e as Error).message) }
    setBusy('')
  }
  /** Hangs this product on the 3D hanger and saves the picture. */
  const dress = async () => {
    const list = fabricsOf(p)
    if (!list.length) return setError('Add a photo of the fabric first.')
    setBusy('Making the picture…'); setError('')
    try {
      const { hangerPicture } = await import('../../three/still')
      const pic = await hangerPicture(list)
      const url = await uploadPhoto(new File([pic], 'hanger.jpg', { type: 'image/jpeg' }), false)
      set({ display: url })
    } catch { setError('The hanger picture could not be made on this device. The product will use its first photo.') }
    setBusy('')
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const options = p.options.map((o) => ({ ...o, name: o.name.trim() })).filter((o) => o.name)
    if (new Set(options.map((o) => o.name)).size < options.length) return setError('Two options have the same name. Give each one its own name.')
    if (!p.images.length) return setError('Add at least one photo.')
    const newCost = cost === null ? oldCost : readCost(cost)
    if (newCost === undefined) return setError('Type the cost as an amount, or leave it empty.')
    setBusy('Saving…'); setError('')
    // The web address is set once, so links customers have saved keep working.
    let slug = p.slug || slugify(p.name) || p.id.slice(0, 8)
    if (!p.slug && products.some((x) => x.slug === slug)) slug += `-${p.id.slice(0, 4)}`
    try { await saveProduct({ ...p, sample: false, slug, name: p.name.trim(), options }); if (newCost !== oldCost) await saveCost(p.id, newCost); await reload(); go('/admin/products') } catch (x) { setError((x as Error).message); setBusy('') }
  }
  const num = (v: string) => (v === '' ? null : Number(v))
  const cats = [...new Set([...settings.categories, p.category])]
  const costNow = cost === null ? oldCost : readCost(cost)
  const profit = p.price != null && costNow != null ? p.price - costNow : null
  const filled = [p.images.length, p.name.trim(), p.type.trim(), p.description.trim(), p.price != null, p.stock != null, ...(costs ? [costNow != null] : [])]
  const changed = JSON.stringify(p) !== JSON.stringify(first) || (cost !== null && costNow !== oldCost)
  return (
    <form onSubmit={submit}>
      <TitleBar title={isNew ? 'Add a product' : p.name || 'Product'}><Link to="/admin/products" className="link">Back to products</Link></TitleBar>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <Progress title="Product details" rows={[{ name: 'Filled in', done: filled.filter(Boolean).length, of: filled.length }]} />
        <CountCard name={p.images.length === 1 ? 'Photo' : 'Photos'} n={p.images.length} icon={icons.products} colour="bg-orange text-navy" press={() => jump('photos')} />
        <CountCard name="Price, GH₵" n={amount(p.price)} icon={icons.tag} colour="bg-[#2558b8] text-white" press={() => jump('price')} />
        {costs
          ? <CountCard name={profit !== null && profit < 0 ? 'Loss, GH₵' : 'Profit, GH₵'} n={amount(profit === null ? null : Math.abs(profit))} icon={profit !== null && profit < 0 ? icons.low : icons.dash} colour={profit !== null && profit < 0 ? 'bg-[#b3261e] text-white' : 'bg-leaf text-white'} press={() => jump('price')} />
          : <CountCard name="Smallest order" n={p.min_qty} icon={icons.orders} colour="bg-leaf text-white" press={() => jump('price')} />}
        <CountCard name="In stock" n={p.stock === 0 ? 'Sold out' : amount(p.stock)} icon={icons.box} colour="bg-gold text-navy" press={() => jump('price')} />
        <CountCard name="In the shop" n={p.published ? 'Shown' : 'Hidden'} icon={p.published ? icons.shop : icons.hidden} colour="bg-[#5b6785] text-white" press={() => jump('show')} />
      </div>

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-[2fr_3fr]">
        <div className="grid min-w-0 gap-3">
          <Sheet id="photos" title="Photos" note="Shoppers see the main photo first.">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-3">
              {p.images.map((src, i) => (
                <figure key={src} className="min-w-0">
                  <img src={src} alt={`Photo ${i + 1}`} className="aspect-[4/5] w-full rounded-md object-cover" />
                  <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-sm">
                    {i ? <button type="button" className={small} onClick={() => set({ images: [src, ...p.images.filter((x) => x !== src)] })}>Make main<span className="sr-only">: photo {i + 1}</span></button> : <strong className="rounded-full bg-orange px-3 py-1 text-navy">Main</strong>}
                    <button type="button" className={red} onClick={() => set({ images: p.images.filter((x) => x !== src) })}>Remove<span className="sr-only"> photo {i + 1}</span></button>
                  </figcaption>
                </figure>
              ))}
              <label className="grid aspect-[4/5] cursor-pointer place-items-center rounded-md border-2 border-dashed border-[#8d9ab4] p-3 text-center font-semibold text-navy hover:bg-mist has-focus-visible:outline-3 has-focus-visible:outline-orange">Add photos
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void upload(e.target.files, (u) => setP((c) => ({ ...c!, images: [...c!.images, ...u] }))); e.target.value = '' }} /></label>
            </div>
            <label className="mt-3 flex min-h-11 items-center gap-3"><input type="checkbox" checked={brighten} onChange={(e) => setBrighten(e.target.checked)} className={check} />Brighten dark photos when I add them</label>
          </Sheet>

          {isFabric(p) && (
            <Sheet title="Hanger picture" note="Hangs your fabric photo on a wooden hanger. Shoppers see it first, before the photos. A clear photo of one fabric, filling the frame, works best.">
              <div className="flex flex-wrap items-center gap-5">
                {p.display && <img src={p.display} alt="Hanger picture" className="h-32 w-32 rounded-md object-cover" />}
                <button type="button" disabled={!!busy} onClick={dress} className="btn-line">{p.display ? 'Make it again' : 'Make hanger picture'}</button>
                {p.display && <button type="button" onClick={() => set({ display: '' })} className={red}>Remove<span className="sr-only"> hanger picture</span></button>}
              </div>
            </Sheet>
          )}

          <Sheet id="show" title="Where it shows">
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={p.published} onChange={(e) => set({ published: e.target.checked })} className={check} />Show in the shop</label>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={p.featured} onChange={(e) => set({ featured: e.target.checked })} className={check} />Show on the home page</label>
          </Sheet>
        </div>

        <div className="grid min-w-0 gap-3">
          <Sheet title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2"><span className="label">Name</span><input required maxLength={90} value={p.name} onChange={(e) => set({ name: e.target.value })} className="field" /></label>
              <label><span className="label">Category</span><select value={p.category} onChange={(e) => set({ category: e.target.value })} className="field">{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label><span className="label">Type</span><input list="types" value={p.type} onChange={(e) => set({ type: e.target.value })} placeholder="For example, Beaded Chantilly lace" className="field" /><datalist id="types">{[...new Set(products.map((x) => x.type))].map((t) => <option key={t} value={t} />)}</datalist></label>
              <label className="sm:col-span-2"><span className="label">Description</span><textarea rows={4} maxLength={800} value={p.description} onChange={(e) => set({ description: e.target.value })} className="field" /></label>
            </div>
          </Sheet>
          <Sheet id="price" title="Price and stock">
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className="label">Price in GH₵</span><input type="number" min="0.01" step="0.01" value={p.price ?? ''} onChange={(e) => set({ price: num(e.target.value) })} className="field" /><span className="mt-1 block text-sm text-soft">Leave empty to show “Price on request”. Shoppers can still add it to their cart.</span></label>
              <label><span className="label">Old price in GH₵ (optional)</span><input type="number" min="0.01" step="0.01" value={p.was_price ?? ''} onChange={(e) => set({ was_price: num(e.target.value) })} className="field" /><span className="mt-1 block text-sm text-soft">For a real price drop only. It shows crossed out with the percent off.</span></label>
              {costs && <label><span className="label">Your cost in GH₵ (private)</span><input type="number" min="0" step="0.01" value={cost ?? oldCost ?? ''} onChange={(e) => setCost(e.target.value)} className="field" /><span className="mt-1 block text-sm text-soft">What you pay for one yard or piece. Shoppers and staff never see it.</span></label>}
              <label><span className="label">In stock</span><input type="number" min="0" step="1" value={p.stock ?? ''} onChange={(e) => set({ stock: num(e.target.value) })} className="field" /><span className="mt-1 block text-sm text-soft">Leave empty if you are not counting it. 0 shows “Sold out”.</span></label>
              <label><span className="label">Sold by the</span><select value={p.unit} onChange={(e) => set({ unit: e.target.value as Product['unit'] })} className="field"><option value="yard">Yard</option><option value="piece">Piece</option></select></label>
              <label><span className="label">Smallest order</span><input type="number" min="1" step="1" required value={p.min_qty} onChange={(e) => set({ min_qty: Math.max(1, Number(e.target.value)) })} className="field" /></label>
            </div>
          </Sheet>
          <Sheet title="Colours, designs or scents" note="Only if shoppers have to choose one.">
            <ul className="space-y-3">
              {p.options.map((o, i) => (
                <li key={i} className="flex flex-wrap items-center gap-3 rounded-md bg-mist p-3">
                  <input aria-label={`Option ${i + 1} name`} placeholder="Name" value={o.name} onChange={(e) => setOpt(i, { name: e.target.value })} className="field min-w-40 flex-1" />
                  {o.hex
                    ? <label className="flex items-center gap-2">Colour <input type="color" value={o.hex} onChange={(e) => setOpt(i, { hex: e.target.value })} className="h-11 w-14" /><button type="button" className="text-sm underline" onClick={() => setOpt(i, { hex: undefined })}>No colour</button></label>
                    : <button type="button" className="link" onClick={() => setOpt(i, { hex: '#092660' })}>Add colour</button>}
                  {o.image && <img src={o.image} alt="" className="h-11 w-11 rounded-sm object-cover" />}
                  <label className="link cursor-pointer">{o.image ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void upload(e.target.files, ([u]) => setOpt(i, { image: u })); e.target.value = '' }} /></label>
                  <button type="button" className={`${red} ml-auto`} onClick={() => set({ options: p.options.filter((_, n) => n !== i) })}>Remove<span className="sr-only"> option {i + 1}</span></button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => set({ options: [...p.options, { name: '' }] })} className={`btn-line ${p.options.length ? 'mt-4' : ''}`}>Add an option</button>
          </Sheet>
        </div>
      </div>

      <div className="sticky bottom-3 z-10 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-white px-5 py-3 shadow-[0_0_24px_rgb(0_0_0/0.45)]">
        <button disabled={!!busy} className="btn-main">{busy || 'Save product'}</button>
        <Link to="/admin/products" className="link max-sm:hidden">Cancel</Link>
        {error ? <p role="alert" className="font-semibold text-[#b3261e]">{error}</p> : changed && <p role="status" className="font-semibold text-lace">You have changes that are not saved</p>}
        {!isNew && <button type="button" onClick={() => ask.current?.showModal()} className={`${red} ml-auto`}>Delete product</button>}
      </div>
      <dialog ref={ask} className="max-w-sm rounded-md p-7 text-ink" aria-labelledby="del">
        <h2 id="del" className="text-2xl">Delete {p.name}?</h2>
        <p className="mt-3">This cannot be undone. To take it off the shop for a while, hide it instead.</p>
        <div className="mt-6 flex gap-3">
          <button type="button" className="btn bg-[#b3261e] text-white" onClick={async () => { try { await deleteProduct(p.id); await reload(); go('/admin/products') } catch (x) { ask.current?.close(); setError((x as Error).message) } }}>Delete product</button>
          <button type="button" className="btn-line" onClick={() => ask.current?.close()}>Keep it</button>
        </div>
      </dialog>
    </form>
  )
}
