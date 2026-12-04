'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Download, Loader2 } from 'lucide-react'
import {
  adminAdjustStock,
  adminExportInventoryCsv,
  adminGetInventory,
  adminGetStockMovements,
  adminSaveInventorySetting,
  type StockMovement,
} from '@/lib/inventory-actions'
import type { InventoryLine } from '@/lib/inventory'
import { inputClass } from '@/components/admin/ConfigFields'
import ConfigGroupEditor from '@/components/admin/ConfigGroupEditor'
import { getConfigGroup } from '@/lib/config-registry'

const money = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const REASONS = ['New stock received', 'Stock count correction', 'Damaged', 'Expired', 'Used for samples', 'Other']
const STATUS_STYLE: Record<InventoryLine['status'], { label: string; className: string }> = {
  out: { label: 'Out of stock', className: 'bg-red-500/15 text-red-300' },
  low: { label: 'Low', className: 'bg-amber-500/15 text-amber-300' },
  ok: { label: 'In stock', className: 'bg-green-500/10 text-green-300' },
}
const smallButton = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[2px] border border-white/15 px-3 text-xs font-semibold text-white/80 hover:border-gold/50 disabled:opacity-50'

function AdjustForm({ line, onDone, onCancel }: { line: InventoryLine; onDone: (stock: number) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<'add' | 'remove' | 'set'>('add')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState(REASONS[0])
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const amount = Math.trunc(Number(quantity))
  const preview = !quantity || !Number.isFinite(amount) ? null : mode === 'set' ? amount : mode === 'add' ? line.stock + amount : line.stock - amount

  async function save() {
    if (!quantity || !Number.isFinite(amount) || amount < 0) return toast.error('Enter a quantity of 0 or more.')
    if (preview !== null && preview < 0) return toast.error('Stock can’t go below 0.')
    setSaving(true)
    try {
      const result = await adminAdjustStock({
        productId: line.productId,
        weightGrams: line.weightGrams,
        mode: mode === 'set' ? 'set' : 'add',
        quantity: mode === 'remove' ? -amount : amount,
        reason,
        note,
      })
      toast.success(`Stock is now ${result.stock}.`)
      onDone(result.stock)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update stock.')
    } finally {
      setSaving(false)
    }
  }

  const id = line.key.replace(/[^a-z0-9]/gi, '')
  return (
    <div className="grid gap-3 rounded-[2px] border border-gold/25 bg-black/40 p-3 sm:grid-cols-[auto_7rem_1fr_1fr_auto] sm:items-end">
      <div className="flex rounded-[2px] border border-white/15 text-xs" role="group" aria-label="Type of change">
        {(['add', 'remove', 'set'] as const).map((value) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`min-h-10 px-3 capitalize ${mode === value ? 'bg-gold text-black' : 'text-white/70'}`}>{value === 'set' ? 'Set to' : value}</button>
        ))}
      </div>
      <div>
        <label htmlFor={`q-${id}`} className="mb-1 block text-xs text-white/50">Quantity</label>
        <input id={`q-${id}`} type="number" min={0} inputMode="numeric" className={inputClass} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
      </div>
      <div>
        <label htmlFor={`r-${id}`} className="mb-1 block text-xs text-white/50">Reason</label>
        <select id={`r-${id}`} className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)}>
          {REASONS.map((option) => <option key={option}>{option}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`n-${id}`} className="mb-1 block text-xs text-white/50">Note (optional)</label>
        <input id={`n-${id}`} className={inputClass} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Batch, supplier, expiry…" />
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => void save()} disabled={saving} className="min-h-10 rounded-[2px] bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} className="min-h-10 px-2 text-xs text-white/55 hover:text-white">Cancel</button>
      </div>
      {preview !== null && <p className="text-xs text-white/50 sm:col-span-5">Stock will go from {line.stock} to <strong className={preview < 0 ? 'text-red-300' : 'text-white'}>{preview}</strong>.</p>}
    </div>
  )
}

function SettingsForm({ line, onDone, onCancel }: { line: InventoryLine; onDone: () => void; onCancel: () => void }) {
  const [cost, setCost] = useState(line.costPrice === null ? '' : String(line.costPrice))
  const [threshold, setThreshold] = useState(line.customThreshold === null ? '' : String(line.customThreshold))
  const [saving, setSaving] = useState(false)
  const id = line.key.replace(/[^a-z0-9]/gi, '')
  async function save() {
    setSaving(true)
    try {
      await adminSaveInventorySetting({ productId: line.productId, weightGrams: line.weightGrams, costPrice: cost, lowStockThreshold: threshold })
      toast.success('Saved.')
      onDone()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="grid gap-3 rounded-[2px] border border-white/15 bg-black/40 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div>
        <label htmlFor={`c-${id}`} className="mb-1 block text-xs text-white/50">Cost price per {line.weightGrams ? 'pack' : 'unit'} (₹)</label>
        <input id={`c-${id}`} type="number" min={0} step="0.01" className={inputClass} value={cost} onChange={(event) => setCost(event.target.value)} placeholder="Not set" />
      </div>
      <div>
        <label htmlFor={`t-${id}`} className="mb-1 block text-xs text-white/50">Low stock at or below</label>
        <input id={`t-${id}`} type="number" min={0} className={inputClass} value={threshold} onChange={(event) => setThreshold(event.target.value)} placeholder={`Default (${line.threshold})`} />
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => void save()} disabled={saving} className="min-h-10 rounded-[2px] bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} className="min-h-10 px-2 text-xs text-white/55 hover:text-white">Cancel</button>
      </div>
      <p className="text-xs text-white/40 sm:col-span-3">Cost prices are private and only used for stock value. Leave a box empty to use the default.</p>
    </div>
  )
}

export default function InventoryPage() {
  const [tab, setTab] = useState<'stock' | 'history'>('stock')
  const [lines, setLines] = useState<InventoryLine[] | null>(null)
  const [history, setHistory] = useState<StockMovement[] | null>(null)
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ key: string; kind: 'adjust' | 'settings' } | null>(null)

  const load = useCallback(async () => {
    try {
      setLines(await adminGetInventory())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load stock.')
      setLines([])
    }
  }, [])
  const loadHistory = useCallback(async () => {
    try {
      setHistory(await adminGetStockMovements({ limit: 300 }))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load the stock history.')
      setHistory([])
    }
  }, [])

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('filter')
    if (initial === 'low' || initial === 'out') setFilter(initial)
    void load()
  }, [load])
  useEffect(() => {
    if (tab === 'history' && history === null) void loadHistory()
  }, [tab, history, loadHistory])

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (lines ?? []).filter((line) =>
      (filter === 'all' || (filter === 'low' ? line.status !== 'ok' : line.status === 'out')) &&
      (!needle || line.productName.toLowerCase().includes(needle)))
  }, [lines, filter, query])

  const totals = useMemo(() => {
    const all = lines ?? []
    const valued = all.filter((line) => line.value !== null)
    return {
      low: all.filter((line) => line.productActive && line.status === 'low').length,
      out: all.filter((line) => line.productActive && line.status === 'out').length,
      value: valued.reduce((sum, line) => sum + (line.value ?? 0), 0),
      valued: valued.length,
      count: all.length,
    }
  }, [lines])

  async function exportCsv() {
    try {
      const csv = await adminExportInventoryCsv()
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `qms-inventory-${new Date().toLocaleDateString('en-CA')}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Export failed.')
    }
  }

  const settingsGroup = getConfigGroup('inventory')

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title text-5xl sm:text-6xl">Inventory</h1>
          <p className="mt-2 text-sm text-white/50">Stock for every product and pack size, with a history of every change.</p>
        </div>
        <button type="button" onClick={() => void exportCsv()} className={smallButton}><Download size={14} /> Stock CSV</button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Stock lines', String(totals.count)],
          ['Low on stock', String(totals.low)],
          ['Out of stock', String(totals.out)],
          ['Stock value', totals.valued ? money(totals.value) : '—'],
        ].map(([label, value]) => (
          <section key={label} className="rounded-[2px] border border-white/10 bg-dark p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">{label}</p>
            <p className="mt-2 font-display text-2xl text-gold">{value}</p>
            {label === 'Stock value' && <p className="mt-1 text-[11px] text-white/40">{totals.valued ? `At cost, ${totals.valued} of ${totals.count} lines priced` : 'Add cost prices to see this'}</p>}
          </section>
        ))}
      </div>

      <div className="flex gap-2 border-b border-white/10" role="tablist">
        {(['stock', 'history'] as const).map((value) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={`min-h-11 px-4 text-sm font-semibold ${tab === value ? 'border-b-2 border-gold text-white' : 'text-white/50 hover:text-white'}`}>{value === 'stock' ? 'Stock' : 'History'}</button>
        ))}
      </div>

      {tab === 'stock' ? (
        <>
          <div className="flex flex-wrap items-end gap-2">
            {(['all', 'low', 'out'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-10 rounded-full border px-3 text-xs ${filter === value ? 'border-gold bg-gold/15 text-white' : 'border-white/10 text-white/70 hover:border-gold/50'}`}>
                {value === 'all' ? 'All' : value === 'low' ? 'Low or out' : 'Out of stock'}
              </button>
            ))}
            <div className="ml-auto w-full sm:w-64">
              <label htmlFor="inv-search" className="sr-only">Search products</label>
              <input id="inv-search" className={inputClass} placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
          </div>

          {lines === null ? (
            <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
          ) : shown.length === 0 ? (
            <p className="py-16 text-center text-sm text-white/40">{filter === 'all' ? 'No products found.' : 'Nothing is low on stock.'}</p>
          ) : (
            <ul className="divide-y divide-white/5 rounded-[2px] border border-white/10 bg-dark">
              {shown.map((line) => (
                <li key={line.key} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/products/${line.productId}`} className="font-medium text-white hover:text-gold">{line.productName}</Link>
                      <p className="text-xs text-white/45">
                        {line.packLabel || 'All pack sizes (shared stock)'}
                        {!line.productActive && ' · hidden from shop'}
                        {line.costPrice !== null && ` · cost ${money(line.costPrice)}`}
                        {line.customThreshold !== null && ` · low at ${line.customThreshold}`}
                      </p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[line.status].className}`}>{STATUS_STYLE[line.status].label}</span>
                    <p className="w-20 text-right font-display text-2xl text-white" aria-label={`${line.stock} in stock`}>{line.stock}</p>
                    <div className="flex gap-2">
                      <button type="button" className={smallButton} aria-expanded={open?.key === line.key && open.kind === 'adjust'} onClick={() => setOpen(open?.key === line.key && open.kind === 'adjust' ? null : { key: line.key, kind: 'adjust' })}>Adjust</button>
                      <button type="button" className={smallButton} aria-expanded={open?.key === line.key && open.kind === 'settings'} onClick={() => setOpen(open?.key === line.key && open.kind === 'settings' ? null : { key: line.key, kind: 'settings' })}>Cost & alert</button>
                    </div>
                  </div>
                  {open?.key === line.key && open.kind === 'adjust' && (
                    <AdjustForm line={line} onCancel={() => setOpen(null)} onDone={() => { setOpen(null); setHistory(null); void load() }} />
                  )}
                  {open?.key === line.key && open.kind === 'settings' && (
                    <SettingsForm line={line} onCancel={() => setOpen(null)} onDone={() => { setOpen(null); void load() }} />
                  )}
                </li>
              ))}
            </ul>
          )}

          {settingsGroup && <ConfigGroupEditor group={settingsGroup} />}
        </>
      ) : history === null ? (
        <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
      ) : history.length === 0 ? (
        <p className="py-16 text-center text-sm text-white/40">No stock changes recorded yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-[2px] border border-white/10 bg-dark">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-white/40">
                <th className="p-3 font-medium">When</th>
                <th className="p-3 font-medium">Product</th>
                <th className="p-3 text-right font-medium">Change</th>
                <th className="p-3 text-right font-medium">Stock after</th>
                <th className="p-3 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.id} className="border-t border-white/5 align-top">
                  <td className="whitespace-nowrap p-3 text-white/60">{new Date(row.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="p-3 text-white/85">{row.product_name}{row.weight_grams ? <span className="text-white/45"> · {row.weight_grams >= 1000 ? `${row.weight_grams / 1000} kg` : `${row.weight_grams} g`}</span> : null}</td>
                  <td className={`p-3 text-right font-semibold ${row.change > 0 ? 'text-green-300' : row.change < 0 ? 'text-red-300' : 'text-white/50'}`}>{row.change > 0 ? `+${row.change}` : row.change}</td>
                  <td className="p-3 text-right text-white">{row.stock_after}</td>
                  <td className="p-3 text-white/70">{row.reason}{row.note ? <span className="block text-xs text-white/45">{row.note}</span> : null}{row.actor_email ? <span className="block text-xs text-white/35">by {row.actor_email}</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
