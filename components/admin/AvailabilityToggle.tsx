'use client'

// Two-state "In stock / Out of stock" switch used on the admin product pages.
export default function AvailabilityToggle({ outOfStock, onChange, disabled, name }: { outOfStock: boolean; onChange: (outOfStock: boolean) => void; disabled?: boolean; name: string }) {
  const base = 'min-h-10 px-3 text-xs font-semibold transition-colors disabled:opacity-60'
  return (
    <div role="group" aria-label={`Availability of ${name}`} className="inline-flex shrink-0 overflow-hidden rounded-xl border border-white/15">
      <button type="button" aria-pressed={!outOfStock} disabled={disabled} onClick={() => outOfStock && onChange(false)} className={`${base} ${!outOfStock ? 'bg-green-500/20 text-green-300' : 'text-white/55 hover:text-white'}`}>In stock</button>
      <button type="button" aria-pressed={outOfStock} disabled={disabled} onClick={() => !outOfStock && onChange(true)} className={`${base} border-l border-white/15 ${outOfStock ? 'bg-red-500/20 text-red-300' : 'text-white/55 hover:text-white'}`}>Out of stock</button>
    </div>
  )
}
