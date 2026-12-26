import { useEffect, useRef, useState } from 'react'
import { useShop } from '../lib/shop'
import type { Product } from '../lib/types'
import BuyBox from './BuyBox'
import Price from './Price'

function Inside({ p, close }: { p: Product; close: () => void }) {
  const [option, setOption] = useState<string | null>(null)
  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <img src={p.options.find((o) => o.name === option)?.image ?? (p.display || p.images[0])} alt="" className="h-28 w-22 shrink-0 rounded-2xl object-cover" />
        <div className="min-w-0 flex-1"><h2 id="quick" className="text-2xl leading-tight">{p.name}</h2><p className="mt-2"><Price p={p} /></p></div>
        <button type="button" onClick={close} className="min-h-11 px-1 font-semibold text-navy">Close</button>
      </div>
      <BuyBox p={p} option={option} setOption={setOption} done={close} />
    </div>
  )
}

/** Opens from a product card when the shopper has to pick a colour or scent. */
export default function QuickAdd() {
  const { quick, setQuick } = useShop()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (quick && !d.open) d.showModal()
    if (!quick && d.open) d.close()
  }, [quick])
  const close = () => setQuick(null)
  return (
    <dialog ref={ref} onClose={close} onClick={(e) => e.target === e.currentTarget && close()} aria-labelledby="quick" className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-md bg-white text-ink">
      {quick && <Inside key={quick.id} p={quick} close={close} />}
    </dialog>
  )
}
