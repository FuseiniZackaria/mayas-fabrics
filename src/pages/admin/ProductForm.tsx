import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { deleteProduct, saveCost, saveProduct, uploadPhoto } from '../../lib/db'
import { useShop } from '../../lib/shop'
import type { Product, ProductOption } from '../../lib/types'
import { fabricsOf, isFabric } from '../../lib/fabrics'
import { costOn } from '../../lib/figures'
import { slugify } from '../../lib/util'
import { readCost, today, useCosts } from './costs'

const blank = (category: string): Product => ({ id: crypto.randomUUID(), slug: '', name: '', category, type: '', description: '', price: null, was_price: null, unit: 'yard', min_qty: 1, stock: null, options: [], images: [], display: '', sample: false, featured: false, published: true, created_at: new Date().toISOString() })

export default function ProductForm() {
  const { id } = useParams()
  const { products, settings, loading, reload } = useShop()
  const go = useNavigate()
  const isNew = id === 'new'
  const [p, setP] = useState<Product | null>(null)
  const [brighten, setBrighten] = useState(true)
  const [busy, setBusy] = useState(''), [error, setError] = useState('')
  const { costs } = useCosts()
  const [cost, setCost] = useState<string | null>(null) // null until the owner types in it
  const ask = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (loading) return
    setP((cur) => cur ?? (isNew ? blank(settings.categories[0]) : products.find((x) => x.id === id) ?? null))
  }, [loading, id, isNew, products, settings])
  if (loading) return <p>Loading…</p>
  if (!p) return <p>That product was deleted. <Link className="link" to="/admin/products">Back to products</Link></p>

  const oldCost = costOn((costs ?? []).filter((c) => c.product_id === p.id), today())
  const set = (patch: Partial<Product>) => setP((c) => ({ ...c!, ...patch }))
  const setOpt = (i: number, patch: Partial<ProductOption>) => setP((c) => ({ ...c!, options: c!.options.map((o, n) => (n === i ? { ...o, ...patch } : o)) }))
  const upload = async (files: FileList | null, then: (urls: string[]) => void) => {
    if (!files?.length) return
    setBusy('Adding photos…'); setError('')
    try { const urls: string[] = []; for (const f of files) urls.push(await uploadPhoto(f, brighten)); then(urls) } catch (e) { setError((e as Error).message) }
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
  return (
    <form onSubmit={submit} className="max-w-4xl">
      <Link to="/admin/products" className="link">Back to products</Link>
      <h1 className="mt-4 text-4xl">{isNew ? 'Add a product' : p.name || 'Product'}</h1>

      <section className="mt-8">
        <h2 className="text-2xl">Photos</h2>
        <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={brighten} onChange={(e) => setBrighten(e.target.checked)} className="h-5 w-5 accent-navy" /> Brighten dark photos when I add them</label>
        <div className="mt-4 flex flex-wrap gap-4">
          {p.images.map((src, i) => (
            <figure key={src} className="w-32">
              <img src={src} alt={`Photo ${i + 1}`} className="h-40 w-32 rounded-sm object-cover" />
              <figcaption className="mt-1 flex justify-between text-sm">
                {i ? <button type="button" className="underline" onClick={() => set({ images: [src, ...p.images.filter((x) => x !== src)] })}>Make main</button> : <strong>Main</strong>}
                <button type="button" className="underline" onClick={() => set({ images: p.images.filter((x) => x !== src) })}>Remove</button>
              </figcaption>
            </figure>
          ))}
          <label className="grid h-40 w-32 cursor-pointer place-items-center rounded-sm border-2 border-dashed border-[#8d9ab4] p-3 text-center font-semibold text-navy hover:bg-mist has-focus-visible:outline-3 has-focus-visible:outline-orange">Add photos
            <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void upload(e.target.files, (u) => setP((c) => ({ ...c!, images: [...c!.images, ...u] }))); e.target.value = '' }} /></label>
        </div>
      </section>

      {isFabric(p) && (
        <section className="mt-10">
          <h2 className="text-2xl">Hanger picture</h2>
          <p className="mt-1 text-soft">Hangs your fabric photo on a wooden hanger. Shoppers see it first, before the photos. A clear photo of one fabric, filling the frame, works best.</p>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            {p.display && <img src={p.display} alt="Hanger picture" className="h-32 w-32 rounded-sm object-cover" />}
            <button type="button" disabled={!!busy} onClick={dress} className="btn-line">{p.display ? 'Make it again' : 'Make hanger picture'}</button>
            {p.display && <button type="button" onClick={() => set({ display: '' })} className="underline">Remove</button>}
          </div>
        </section>
      )}

      <section className="mt-10 grid gap-5 md:grid-cols-2">
        <label className="md:col-span-2"><span className="label">Name</span><input required maxLength={90} value={p.name} onChange={(e) => set({ name: e.target.value })} className="field" /></label>
        <label><span className="label">Category</span><select value={p.category} onChange={(e) => set({ category: e.target.value })} className="field">{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label><span className="label">Type</span><input list="types" value={p.type} onChange={(e) => set({ type: e.target.value })} placeholder="For example, Beaded Chantilly lace" className="field" /><datalist id="types">{[...new Set(products.map((x) => x.type))].map((t) => <option key={t} value={t} />)}</datalist></label>
        <label className="md:col-span-2"><span className="label">Description</span><textarea rows={3} maxLength={800} value={p.description} onChange={(e) => set({ description: e.target.value })} className="field" /></label>
        <label><span className="label">Price in GH₵</span><input type="number" min="0.01" step="0.01" value={p.price ?? ''} onChange={(e) => set({ price: num(e.target.value) })} className="field" /><span className="mt-1 block text-sm text-soft">Leave empty to show “Price on request”. Shoppers can still add it to their cart.</span></label>
        <label><span className="label">Old price in GH₵ (optional)</span><input type="number" min="0.01" step="0.01" value={p.was_price ?? ''} onChange={(e) => set({ was_price: num(e.target.value) })} className="field" /><span className="mt-1 block text-sm text-soft">For a real price drop only. It shows crossed out with the percent off.</span></label>
        {costs && <label><span className="label">Your cost in GH₵ (private)</span><input type="number" min="0" step="0.01" value={cost ?? oldCost ?? ''} onChange={(e) => setCost(e.target.value)} className="field" /><span className="mt-1 block text-sm text-soft">What you pay for one yard or piece. Shoppers and staff never see it.</span></label>}
        <label><span className="label">Sold by the</span><select value={p.unit} onChange={(e) => set({ unit: e.target.value as Product['unit'] })} className="field"><option value="yard">Yard</option><option value="piece">Piece</option></select></label>
        <label><span className="label">Smallest order</span><input type="number" min="1" step="1" required value={p.min_qty} onChange={(e) => set({ min_qty: Math.max(1, Number(e.target.value)) })} className="field" /></label>
        <label><span className="label">In stock</span><input type="number" min="0" step="1" value={p.stock ?? ''} onChange={(e) => set({ stock: num(e.target.value) })} className="field" /><span className="mt-1 block text-sm text-soft">Leave empty if you are not counting it. 0 shows “Sold out”.</span></label>
      </section>

      <section className="mt-10">
        <h2 className="text-2xl">Colours, designs or scents</h2>
        <p className="mt-1 text-soft">Only if shoppers have to choose one.</p>
        <ul className="mt-4 space-y-3">
          {p.options.map((o, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 rounded-md bg-mist p-3">
              <input aria-label={`Option ${i + 1} name`} placeholder="Name" value={o.name} onChange={(e) => setOpt(i, { name: e.target.value })} className="field w-48" />
              {o.hex
                ? <label className="flex items-center gap-2">Colour <input type="color" value={o.hex} onChange={(e) => setOpt(i, { hex: e.target.value })} className="h-11 w-14" /><button type="button" className="text-sm underline" onClick={() => setOpt(i, { hex: undefined })}>No colour</button></label>
                : <button type="button" className="link" onClick={() => setOpt(i, { hex: '#092660' })}>Add colour</button>}
              {o.image && <img src={o.image} alt="" className="h-11 w-11 rounded-sm object-cover" />}
              <label className="link cursor-pointer">{o.image ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void upload(e.target.files, ([u]) => setOpt(i, { image: u })); e.target.value = '' }} /></label>
              <button type="button" className="ml-auto underline" onClick={() => set({ options: p.options.filter((_, n) => n !== i) })}>Remove</button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => set({ options: [...p.options, { name: '' }] })} className="btn-line mt-4">Add an option</button>
      </section>

      <section className="mt-10 space-y-3">
        <label className="flex items-center gap-3"><input type="checkbox" checked={p.published} onChange={(e) => set({ published: e.target.checked })} className="h-5 w-5 accent-navy" /> Show in the shop</label>
        <label className="flex items-center gap-3"><input type="checkbox" checked={p.featured} onChange={(e) => set({ featured: e.target.checked })} className="h-5 w-5 accent-navy" /> Show on the home page</label>
      </section>

      {error && <p role="alert" className="mt-6 font-semibold text-[#b3261e]">{error}</p>}
      <div className="sticky bottom-0 mt-8 flex flex-wrap items-center gap-3 border-t border-line bg-white py-4">
        <button disabled={!!busy} className="btn-main">{busy || 'Save product'}</button>
        <Link to="/admin/products" className="btn">Cancel</Link>
        {!isNew && <button type="button" onClick={() => ask.current?.showModal()} className="ml-auto min-h-11 font-semibold text-[#b3261e] underline underline-offset-4">Delete product</button>}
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
