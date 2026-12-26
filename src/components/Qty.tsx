export default function Qty({ value, min, max, unit, label, onChange }: { value: number; min: number; max: number | null; unit: string; label: string; onChange: (n: number) => void }) {
  const top = max ?? 1000
  return (
    <div role="group" aria-label={`Quantity of ${label}`} className="inline-flex h-12 items-stretch rounded-md border border-[#8d9ab4] bg-white">
      <button type="button" aria-label="One less" disabled={value <= min} onClick={() => onChange(value - 1)} className="w-11 text-xl disabled:opacity-30">−</button>
      <span aria-live="polite" className="grid min-w-20 place-items-center px-1 font-semibold whitespace-nowrap">{value} {value === 1 ? unit : `${unit}s`}</span>
      <button type="button" aria-label="One more" disabled={value >= top} onClick={() => onChange(value + 1)} className="w-11 text-xl disabled:opacity-30">+</button>
    </div>
  )
}
