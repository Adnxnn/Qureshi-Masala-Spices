'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Download, Loader2 } from 'lucide-react'
import { adminExportOrdersCsv, adminGetOrderReport, type OrderReport } from '@/lib/order-actions'
import { inputClass } from '@/components/admin/ConfigFields'

const money = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const iso = (date: Date) => date.toLocaleDateString('en-CA')

const PRESETS: Array<{ label: string; range: () => [string, string] }> = [
  { label: 'Last 7 days', range: () => [iso(new Date(Date.now() - 6 * 86_400_000)), iso(new Date())] },
  { label: 'Last 30 days', range: () => [iso(new Date(Date.now() - 29 * 86_400_000)), iso(new Date())] },
  { label: 'This month', range: () => { const now = new Date(); return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(now)] } },
  { label: 'All time', range: () => ['', ''] },
]

export default function ReportsPage() {
  const [[from, to], setRange] = useState<[string, string]>(PRESETS[1].range())
  const [report, setReport] = useState<OrderReport | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setReport(await adminGetOrderReport(from ? `${from}T00:00:00` : undefined, to ? `${to}T23:59:59` : undefined))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load the report. Please refresh the page.')
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    void load()
  }, [load])

  async function exportCsv(includeItems: boolean) {
    try {
      const csv = await adminExportOrdersCsv({ from: from ? `${from}T00:00:00` : undefined, to: to ? `${to}T23:59:59` : undefined, includeItems })
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `qms-orders-${from || 'all'}-${to || 'now'}${includeItems ? '-items' : ''}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not make the spreadsheet. Please try again.')
    }
  }

  const maxDay = Math.max(1, ...(report?.byDay ?? []).map((day) => day.revenue))
  const stats = report ? [
    ['Money earned', money(report.revenue)],
    ['Orders', String(report.orders)],
    ['Average per order', money(report.averageOrder)],
    ['Packs sold', String(report.packsSold)],
    ['Discounts given', money(report.discounts)],
    ['Cancelled orders', String(report.cancelled)],
  ] : []

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title">Sales numbers</h1>
          <p className="mt-2 text-sm text-white/50">Money earned counts every order except cancelled and unpaid ones.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportCsv(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50"><Download size={14} /> Download orders as spreadsheet (CSV)</button>
          <button type="button" onClick={() => void exportCsv(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50"><Download size={14} /> Download with items bought (CSV)</button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {PRESETS.map((preset) => <button key={preset.label} type="button" onClick={() => setRange(preset.range())} className="min-h-11 rounded-full border border-white/10 px-4 text-sm text-white/70 hover:border-gold/50 hover:text-white">{preset.label}</button>)}
        <div><label htmlFor="r-from" className="mb-1 block text-xs text-white/50">From date</label><input id="r-from" type="date" className={inputClass} value={from} onChange={(event) => setRange([event.target.value, to])} /></div>
        <div><label htmlFor="r-to" className="mb-1 block text-xs text-white/50">To date</label><input id="r-to" type="date" className={inputClass} value={to} onChange={(event) => setRange([from, event.target.value])} /></div>
      </div>

      {loading || !report ? (
        <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            {stats.map(([label, value]) => (
              <section key={label} className="rounded-[2px] border border-white/10 bg-dark p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">{label}</p>
                <p className="mt-2 font-display text-2xl text-gold">{value}</p>
              </section>
            ))}
          </div>

          <section className="rounded-[2px] border border-white/10 bg-dark p-5" aria-labelledby="daily">
            <h2 id="daily" className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Money earned each day</h2>
            {report.byDay.length === 0 ? <p className="text-sm text-white/40">No orders in these dates.</p> : (
              <div className="flex h-48 items-end gap-1 overflow-x-auto" role="img" aria-label={`Money earned each day, highest ${money(maxDay)}`}>
                {report.byDay.map((day) => (
                  <div key={day.day} className="group flex min-w-[14px] flex-1 flex-col items-center justify-end" title={`${day.day}: ${money(day.revenue)} from ${day.orders} order${day.orders === 1 ? '' : 's'}`}>
                    <div className="w-full rounded-t-[2px] bg-gold/70 group-hover:bg-gold" style={{ height: `${Math.max(4, (day.revenue / maxDay) * 100)}%` }} />
                  </div>
                ))}
              </div>
            )}
            {report.byDay.length > 0 && <p className="mt-2 flex justify-between text-[11px] text-white/40"><span>{report.byDay[0].day}</span><span>{report.byDay[report.byDay.length - 1].day}</span></p>}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-[2px] border border-white/10 bg-dark p-5">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Best selling products</h2>
              {report.topProducts.length === 0 ? <p className="text-sm text-white/40">Nothing sold yet.</p> : (
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-white/40"><th className="pb-2 font-medium">Product</th><th className="pb-2 text-right font-medium">Packs</th><th className="pb-2 text-right font-medium">Money earned</th></tr></thead>
                  <tbody>{report.topProducts.map((product) => <tr key={product.name} className="border-t border-white/5"><td className="py-2 text-white/85">{product.name}</td><td className="py-2 text-right text-white/70">{product.packs}</td><td className="py-2 text-right text-white">{money(product.revenue)}</td></tr>)}</tbody>
                </table>
              )}
            </section>
            <section className="space-y-6">
              <div className="rounded-[2px] border border-white/10 bg-dark p-5">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Orders by status</h2>
                <ul className="space-y-1.5 text-sm">{report.byStatus.map((row) => <li key={row.status} className="flex justify-between"><span className="capitalize text-white/75">{row.status.replace('_', ' ')}</span><span className="text-white">{row.count}</span></li>)}</ul>
              </div>
              <div className="rounded-[2px] border border-white/10 bg-dark p-5">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Offers used</h2>
                {report.offers.length === 0 ? <p className="text-sm text-white/40">No offers used in these dates.</p> : <ul className="space-y-1.5 text-sm">{report.offers.map((offer) => <li key={offer.name} className="flex justify-between gap-3"><span className="text-white/75">{offer.name}</span><span className="shrink-0 text-white">{offer.uses} × · {money(offer.saved)}</span></li>)}</ul>}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
