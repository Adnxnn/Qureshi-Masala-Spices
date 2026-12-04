'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Copy, Loader2, Plus, Trash2 } from 'lucide-react'
import {
  adminDeletePromotion,
  adminDuplicatePromotion,
  adminGetPromotionPickers,
  adminListPromotions,
  adminSavePromotion,
  adminTogglePromotion,
  type PromotionRow,
} from '@/lib/promotion-actions'
import { describePromotion, type Promotion } from '@/lib/promotions'
import { ScalarInput, inputClass } from '@/components/admin/ConfigFields'

type Filter = 'all' | 'live' | 'scheduled' | 'ended' | 'off'
type Pickers = Awaited<ReturnType<typeof adminGetPromotionPickers>>

const blank: Partial<Promotion> = {
  name: '', description: '', campaign: '', kind: 'automatic', code: '', type: 'percentage', value: 10, scope: 'order',
  product_ids: [], category_ids: [], min_subtotal: 0, min_quantity: 0, buy_qty: 2, get_qty: 1, get_percent: 100,
  bundle_items: [], bundle_price: 0, max_discount: null, customer_emails: [], customer_phones: [], first_order_only: false,
  usage_limit: null, per_customer_limit: null, stackable: false, is_active: true, starts_at: null, ends_at: null,
}

function statusOf(row: PromotionRow, now: number) {
  if (!row.is_active) return { key: 'off', label: 'Off', className: 'bg-white/10 text-white/50' }
  if (row.ends_at && new Date(row.ends_at).getTime() <= now) return { key: 'ended', label: 'Ended', className: 'bg-white/5 text-white/40' }
  if (row.usage_limit !== null && row.used_count >= row.usage_limit) return { key: 'ended', label: 'Used up', className: 'bg-white/5 text-white/40' }
  if (row.starts_at && new Date(row.starts_at).getTime() > now) return { key: 'scheduled', label: `Starts ${new Date(row.starts_at).toLocaleDateString('en-IN')}`, className: 'bg-blue-500/15 text-blue-300' }
  return { key: 'live', label: 'Live', className: 'bg-green-500/15 text-green-300' }
}

function Err({ message }: { message?: string }) {
  return message ? <p role="alert" className="mt-1 text-xs text-red-300">{message}</p> : null
}

function Choice({ name, value, current, label, onChange }: { name: string; value: string; current: string; label: string; onChange: (value: string) => void }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[2px] border px-3 text-sm ${current === value ? 'border-gold bg-gold/10 text-white' : 'border-white/10 text-white/70 hover:border-white/30'}`}>
      <input type="radio" name={name} value={value} checked={current === value} onChange={() => onChange(value)} className="accent-[#d9ba79]" /> {label}
    </label>
  )
}

function PickList({ items, selected, onChange, label }: { items: Array<{ id: string; name: string }>; selected: string[]; onChange: (ids: string[]) => void; label: string }) {
  const [filter, setFilter] = useState('')
  const shown = items.filter((item) => item.name.toLowerCase().includes(filter.trim().toLowerCase()))
  return (
    <div className="rounded-[2px] border border-white/10 bg-black/30 p-3">
      <input aria-label={`Search ${label}`} className={`${inputClass} mb-2`} placeholder={`Search ${label}…`} value={filter} onChange={(event) => setFilter(event.target.value)} />
      <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
        {shown.map((item) => (
          <label key={item.id} className="flex items-center gap-2 py-1 text-sm text-white/85">
            <input type="checkbox" className="h-4 w-4 accent-[#d9ba79]" checked={selected.includes(item.id)} onChange={(event) => onChange(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} /> {item.name}
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/40">{selected.length} selected</p>
    </div>
  )
}

export default function PromotionsPage() {
  const [rows, setRows] = useState<PromotionRow[] | null>(null)
  const [pickers, setPickers] = useState<Pickers>({ products: [], categories: [] })
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<(Partial<Promotion> & { id?: string }) | null>(null)
  const [emailsText, setEmailsText] = useState('')
  const [phonesText, setPhonesText] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const now = useMemo(() => Date.now(), [rows])

  const load = useCallback(async () => {
    const [list, pick] = await Promise.all([adminListPromotions(), adminGetPromotionPickers()])
    setRows(list)
    setPickers(pick)
  }, [])
  useEffect(() => {
    load().catch((error) => { toast.error(error instanceof Error ? error.message : 'Could not load offers.'); setRows([]) })
  }, [load])

  function open(row?: PromotionRow) {
    const value = row ? { ...row } : { ...blank }
    setEditing(value)
    setEmailsText((value.customer_emails ?? []).join('\n'))
    setPhonesText((value.customer_phones ?? []).join('\n'))
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save() {
    if (!editing) return
    setBusy('save')
    try {
      const split = (text: string) => text.split(/[\s,;]+/).map((item) => item.trim()).filter(Boolean)
      const result = await adminSavePromotion({ ...editing, customer_emails: split(emailsText), customer_phones: split(phonesText) })
      if ('errors' in result) { setErrors(result.errors); toast.error(result.message); return }
      toast.success('Offer saved. It applies at checkout straight away.')
      setEditing(null)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save.')
    } finally {
      setBusy(null)
    }
  }

  async function run(key: string, action: () => Promise<unknown>, success: string | ((result: any) => string)) {
    setBusy(key)
    try {
      const result = await action()
      toast.success(typeof success === 'function' ? success(result) : success)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const visible = (rows ?? []).filter((row) => filter === 'all' || statusOf(row, now).key === filter)
  const set = <K extends keyof Promotion>(key: K, value: Promotion[K]) => setEditing((current) => (current ? { ...current, [key]: value } : current))
  const productName = new Map(pickers.products.map((product) => [product.id, product.name]))
  const e = editing

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title text-5xl sm:text-6xl">Offers</h1>
          <p className="mt-2 text-sm text-white/50">Coupon codes and automatic offers. Checkout always uses the best combination for the customer.</p>
        </div>
        <button type="button" onClick={() => open()} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black hover:bg-white"><Plus size={14} /> New offer</button>
      </div>

      {e && (
        <section className="space-y-5 rounded-[2px] border border-gold/30 bg-gold/5 p-5" aria-labelledby="offer-editor">
          <div className="flex items-start justify-between gap-3">
            <h2 id="offer-editor" className="text-lg font-semibold text-white">{e.id ? 'Edit offer' : 'New offer'}</h2>
            <span className="text-sm text-gold">{describePromotion({ type: e.type ?? 'percentage', value: Number(e.value) || 0, buy_qty: Number(e.buy_qty) || 0, get_qty: Number(e.get_qty) || 0, get_percent: Number(e.get_percent) || 100, bundle_price: Number(e.bundle_price) || 0, scope: e.scope ?? 'order' })}</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div><label htmlFor="o-name" className="mb-1.5 block text-sm text-white/90">Name (customers see this at checkout)</label><input id="o-name" className={inputClass} maxLength={80} placeholder="Diwali 10% off" value={e.name ?? ''} onChange={(event) => set('name', event.target.value)} /><Err message={errors.name} /></div>
            <div><label htmlFor="o-campaign" className="mb-1.5 block text-sm text-white/90">Campaign (optional, for your reference)</label><input id="o-campaign" className={inputClass} maxLength={60} placeholder="Diwali 2026" value={e.campaign ?? ''} onChange={(event) => set('campaign', event.target.value)} /></div>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm text-white/90">How does the customer get it?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice name="kind" value="automatic" current={e.kind ?? 'automatic'} label="Automatically, no code needed" onChange={(value) => set('kind', value as Promotion['kind'])} />
              <Choice name="kind" value="coupon" current={e.kind ?? 'automatic'} label="With a coupon code" onChange={(value) => set('kind', value as Promotion['kind'])} />
            </div>
            {e.kind === 'coupon' && <div className="mt-2 max-w-xs"><label htmlFor="o-code" className="sr-only">Coupon code</label><input id="o-code" className={`${inputClass} uppercase`} maxLength={32} placeholder="DIWALI10" value={e.code ?? ''} onChange={(event) => set('code', event.target.value.toUpperCase().replace(/\s+/g, ''))} /><Err message={errors.code} /></div>}
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm text-white/90">Type of offer</legend>
            <div className="grid gap-2 sm:grid-cols-4">
              {([['percentage', '% off'], ['fixed', '₹ off'], ['bogo', 'Buy X get Y'], ['bundle', 'Bundle price']] as const).map(([value, label]) => <Choice key={value} name="type" value={value} current={e.type ?? 'percentage'} label={label} onChange={(next) => set('type', next as Promotion['type'])} />)}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {e.type === 'percentage' && <div><label htmlFor="o-value" className="mb-1.5 block text-sm text-white/90">Percent off</label><input id="o-value" type="number" min={1} max={100} className={inputClass} value={e.value ?? 0} onChange={(event) => set('value', Number(event.target.value))} /><Err message={errors.value} /></div>}
              {e.type === 'fixed' && <div><label htmlFor="o-value" className="mb-1.5 block text-sm text-white/90">Rupees off</label><input id="o-value" type="number" min={1} className={inputClass} value={e.value ?? 0} onChange={(event) => set('value', Number(event.target.value))} /><Err message={errors.value} /></div>}
              {e.type === 'bogo' && <>
                <div><label htmlFor="o-buy" className="mb-1.5 block text-sm text-white/90">Buy (packs)</label><input id="o-buy" type="number" min={1} className={inputClass} value={e.buy_qty ?? 2} onChange={(event) => set('buy_qty', Number(event.target.value))} /><Err message={errors.buy_qty} /></div>
                <div><label htmlFor="o-get" className="mb-1.5 block text-sm text-white/90">Get (packs)</label><input id="o-get" type="number" min={1} className={inputClass} value={e.get_qty ?? 1} onChange={(event) => set('get_qty', Number(event.target.value))} /><Err message={errors.get_qty} /></div>
                <div><label htmlFor="o-getp" className="mb-1.5 block text-sm text-white/90">…at % off (100 = free)</label><input id="o-getp" type="number" min={1} max={100} className={inputClass} value={e.get_percent ?? 100} onChange={(event) => set('get_percent', Number(event.target.value))} /><Err message={errors.get_percent} /></div>
              </>}
            </div>
            {e.type === 'bogo' && <p className="mt-2 text-xs text-white/45">The cheapest packs in each group get the discount.</p>}
          </fieldset>

          {e.type === 'bundle' ? (
            <fieldset>
              <legend className="mb-2 text-sm text-white/90">Products in the bundle (any pack size)</legend>
              <div className="space-y-2">
                {(e.bundle_items ?? []).map((item, index) => (
                  <div key={index} className="flex gap-2">
                    <select aria-label={`Bundle product ${index + 1}`} className={inputClass} value={item.product_id} onChange={(event) => set('bundle_items', (e.bundle_items ?? []).map((entry, i) => (i === index ? { ...entry, product_id: event.target.value } : entry)))}>
                      <option value="">Choose a product…</option>
                      {pickers.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                    </select>
                    <input aria-label="Quantity" type="number" min={1} className={`${inputClass} w-24`} value={item.quantity} onChange={(event) => set('bundle_items', (e.bundle_items ?? []).map((entry, i) => (i === index ? { ...entry, quantity: Number(event.target.value) } : entry)))} />
                    <button type="button" aria-label="Remove" onClick={() => set('bundle_items', (e.bundle_items ?? []).filter((_, i) => i !== index))} className="px-2 text-white/40 hover:text-red-300"><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => set('bundle_items', [...(e.bundle_items ?? []), { product_id: '', quantity: 1 }])} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-[2px] border border-dashed border-white/20 px-3 text-xs text-white/70 hover:border-gold/50"><Plus size={14} /> Add product</button>
              <Err message={errors.bundle_items} />
              <div className="mt-3 max-w-xs"><label htmlFor="o-bprice" className="mb-1.5 block text-sm text-white/90">Bundle price (₹)</label><input id="o-bprice" type="number" min={1} className={inputClass} value={e.bundle_price ?? 0} onChange={(event) => set('bundle_price', Number(event.target.value))} /><Err message={errors.bundle_price} /></div>
            </fieldset>
          ) : (
            <fieldset>
              <legend className="mb-2 text-sm text-white/90">Which items?</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <Choice name="scope" value="order" current={e.scope ?? 'order'} label="Whole order" onChange={(value) => set('scope', value as Promotion['scope'])} />
                <Choice name="scope" value="products" current={e.scope ?? 'order'} label="Chosen products" onChange={(value) => set('scope', value as Promotion['scope'])} />
                <Choice name="scope" value="categories" current={e.scope ?? 'order'} label="Chosen categories" onChange={(value) => set('scope', value as Promotion['scope'])} />
              </div>
              {e.scope === 'products' && <div className="mt-2"><PickList label="products" items={pickers.products} selected={e.product_ids ?? []} onChange={(ids) => set('product_ids', ids)} /><Err message={errors.product_ids} /></div>}
              {e.scope === 'categories' && <div className="mt-2"><PickList label="categories" items={pickers.categories} selected={e.category_ids ?? []} onChange={(ids) => set('category_ids', ids)} /><Err message={errors.category_ids} /></div>}
            </fieldset>
          )}

          <fieldset>
            <legend className="mb-2 text-sm text-white/90">Conditions (optional)</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label htmlFor="o-minsub" className="mb-1.5 block text-xs text-white/60">Minimum order value (₹)</label><input id="o-minsub" type="number" min={0} className={inputClass} value={e.min_subtotal ?? 0} onChange={(event) => set('min_subtotal', Number(event.target.value))} /></div>
              <div><label htmlFor="o-minqty" className="mb-1.5 block text-xs text-white/60">Minimum eligible packs</label><input id="o-minqty" type="number" min={0} className={inputClass} value={e.min_quantity ?? 0} onChange={(event) => set('min_quantity', Number(event.target.value))} /></div>
              <div><label htmlFor="o-max" className="mb-1.5 block text-xs text-white/60">Maximum discount (₹)</label><input id="o-max" type="number" min={0} className={inputClass} placeholder="No cap" value={e.max_discount ?? ''} onChange={(event) => set('max_discount', event.target.value === '' ? null : Number(event.target.value))} /><Err message={errors.max_discount} /></div>
            </div>
            <p className="mt-2 text-xs text-white/45">Quantity offers: e.g. “10% off when you buy 3 or more packs” = % off + minimum eligible packs 3.</p>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm text-white/90">Who can use it?</legend>
            <label className="flex items-center gap-2 py-1 text-sm text-white/85"><input type="checkbox" className="h-4 w-4 accent-[#d9ba79]" checked={e.first_order_only === true} onChange={(event) => set('first_order_only', event.target.checked)} /> First order only</label>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="o-emails" className="mb-1.5 block text-xs text-white/60">Only these customer emails (one per line, optional)</label><textarea id="o-emails" rows={3} className={inputClass} value={emailsText} onChange={(event) => setEmailsText(event.target.value)} /><Err message={errors.customer_emails} /></div>
              <div><label htmlFor="o-phones" className="mb-1.5 block text-xs text-white/60">Only these mobile numbers (one per line, optional)</label><textarea id="o-phones" rows={3} className={inputClass} value={phonesText} onChange={(event) => setPhonesText(event.target.value)} /><Err message={errors.customer_phones} /></div>
            </div>
            <p className="mt-1 text-xs text-white/45">Leave both empty for everyone. Customer lists are never shown on the website.</p>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm text-white/90">Limits & schedule</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="o-limit" className="mb-1.5 block text-xs text-white/60">Total uses (empty = unlimited)</label><input id="o-limit" type="number" min={1} className={inputClass} value={e.usage_limit ?? ''} onChange={(event) => set('usage_limit', event.target.value === '' ? null : Number(event.target.value))} /><Err message={errors.usage_limit} /></div>
              <div><label htmlFor="o-per" className="mb-1.5 block text-xs text-white/60">Uses per customer (empty = unlimited)</label><input id="o-per" type="number" min={1} className={inputClass} value={e.per_customer_limit ?? ''} onChange={(event) => set('per_customer_limit', event.target.value === '' ? null : Number(event.target.value))} /><Err message={errors.per_customer_limit} /></div>
              <ScalarInput idPrefix="o" field={{ name: 'starts_at', label: 'Starts (optional)', type: 'datetime' }} value={e.starts_at ?? ''} error={errors.starts_at} onChange={(value) => set('starts_at', (value as string) || null)} />
              <ScalarInput idPrefix="o" field={{ name: 'ends_at', label: 'Ends (optional)', type: 'datetime' }} value={e.ends_at ?? ''} error={errors.ends_at} onChange={(value) => set('ends_at', (value as string) || null)} />
            </div>
          </fieldset>

          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm text-white/85"><input type="checkbox" className="h-4 w-4 accent-[#d9ba79]" checked={e.stackable === true} onChange={(event) => set('stackable', event.target.checked)} /> Can be combined with other combinable offers</label>
            <label className="flex items-center gap-2 text-sm text-white/85"><input type="checkbox" className="h-4 w-4 accent-[#d9ba79]" checked={e.is_active !== false} onChange={(event) => set('is_active', event.target.checked)} /> Switched on</label>
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={() => void save()} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] bg-gold px-5 text-xs font-bold uppercase tracking-wider text-black hover:bg-white disabled:opacity-50">{busy === 'save' && <Loader2 size={14} className="animate-spin" />} Save offer</button>
            <button type="button" onClick={() => setEditing(null)} className="min-h-11 rounded-[2px] border border-white/15 px-4 text-xs font-semibold uppercase tracking-wider text-white/70">Cancel</button>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter offers">
        {([['all', 'All'], ['live', 'Live'], ['scheduled', 'Scheduled'], ['ended', 'Ended / used up'], ['off', 'Off']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-9 rounded-full border px-3 text-xs ${filter === value ? 'border-gold bg-gold/15 text-gold' : 'border-white/10 text-white/60 hover:text-white'}`}>{label}</button>
        ))}
      </div>

      <section className="rounded-[2px] border border-white/10 bg-dark">
        {!rows ? <p className="p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p> : visible.length === 0 ? <p className="p-8 text-center text-sm text-white/40">No offers here.</p> : (
          <ul className="divide-y divide-white/5">
            {visible.map((row) => {
              const state = statusOf(row, now)
              const target = row.type === 'bundle'
                ? row.bundle_items.map((item) => `${item.quantity} × ${productName.get(item.product_id) ?? 'product'}`).join(' + ')
                : row.scope === 'order' ? 'Whole order' : row.scope === 'products' ? `${row.product_ids.length} product${row.product_ids.length === 1 ? '' : 's'}` : `${row.category_ids.length} categor${row.category_ids.length === 1 ? 'y' : 'ies'}`
              return (
                <li key={row.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <button type="button" onClick={() => open(row)} className="min-w-0 text-left">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-white">{row.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${state.className}`}>{state.label}</span>
                      {row.code ? <span className="rounded-[2px] border border-gold/40 px-1.5 py-0.5 font-mono text-[11px] text-gold">{row.code}</span> : <span className="text-[11px] text-white/45">Automatic</span>}
                      {row.campaign && <span className="text-[11px] text-white/40">· {row.campaign}</span>}
                    </span>
                    <span className="mt-1 block text-xs text-white/55">{describePromotion(row)} · {target}{row.min_subtotal > 0 ? ` · min ₹${row.min_subtotal}` : ''}{row.min_quantity > 0 ? ` · ${row.min_quantity}+ packs` : ''}{row.first_order_only ? ' · first order' : ''}{row.customer_emails.length + row.customer_phones.length > 0 ? ' · selected customers' : ''}</span>
                    <span className="mt-0.5 block text-xs text-white/40">Used {row.used_count}{row.usage_limit ? ` of ${row.usage_limit}` : ''} · saved customers ₹{row.total_saved.toLocaleString('en-IN')}{row.ends_at ? ` · ends ${new Date(row.ends_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</span>
                  </button>
                  <span className="flex shrink-0 gap-2">
                    <button type="button" disabled={busy !== null} onClick={() => void run(`t-${row.id}`, () => adminTogglePromotion(row.id, !row.is_active), row.is_active ? 'Offer switched off.' : 'Offer switched on.')} className="min-h-9 rounded-[2px] border border-white/15 px-3 text-xs text-white/80 hover:border-gold/50 disabled:opacity-50">{row.is_active ? 'Switch off' : 'Switch on'}</button>
                    <button type="button" aria-label={`Duplicate ${row.name}`} disabled={busy !== null} onClick={() => void run(`d-${row.id}`, () => adminDuplicatePromotion(row.id), 'Copy created (switched off).')} className="flex min-h-9 items-center rounded-[2px] border border-white/15 px-2.5 text-white/70 hover:border-gold/50 disabled:opacity-50"><Copy size={13} /></button>
                    <button type="button" aria-label={`Delete ${row.name}`} disabled={busy !== null} onClick={() => { if (window.confirm(`Delete "${row.name}"? Offers that were already used are switched off instead.`)) void run(`x-${row.id}`, () => adminDeletePromotion(row.id), (result) => (result?.deleted ? 'Offer deleted.' : 'This offer was used before, so it was switched off instead.')) }} className="flex min-h-9 items-center rounded-[2px] border border-red-400/30 px-2.5 text-red-300 hover:bg-red-500/10 disabled:opacity-50"><Trash2 size={13} /></button>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
