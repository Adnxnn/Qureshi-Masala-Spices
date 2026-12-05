'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Download, Loader2 } from 'lucide-react'
import { adminExportCustomersCsv, adminListCustomers, type CustomerSummary } from '@/lib/customer-actions'
import { SEGMENT_LABELS, SEGMENT_STYLE, type CustomerSegment } from '@/lib/customers'
import { inputClass } from '@/components/admin/ConfigFields'
import ConfigGroupEditor from '@/components/admin/ConfigGroupEditor'
import { getConfigGroup } from '@/lib/config-registry'

const money = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const date = (value: string | null) => (value ? new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—')
const PAGE_SIZE = 50

type Filter = 'all' | CustomerSegment | 'inactive' | 'blocked' | 'guest'
type Sort = 'recent' | 'spend' | 'orders' | 'joined'

export default function CustomersClient({ canEditRules }: { canEditRules: boolean }) {
  const [customers, setCustomers] = useState<CustomerSummary[] | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('recent')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  useEffect(() => {
    adminListCustomers().then(setCustomers).catch((error) => {
      toast.error(error instanceof Error ? error.message : 'Could not load the customers. Please refresh the page.')
      setCustomers([])
    })
  }, [])

  const counts = useMemo(() => {
    const all = customers ?? []
    const count = (test: (customer: CustomerSummary) => boolean) => all.filter(test).length
    return {
      all: all.length,
      vip: count((c) => c.segment === 'vip'),
      regular: count((c) => c.segment === 'regular'),
      new: count((c) => c.segment === 'new'),
      no_orders: count((c) => c.segment === 'no_orders'),
      inactive: count((c) => c.inactive),
      blocked: count((c) => c.blocked),
      guest: count((c) => !c.userId),
    } satisfies Record<Filter, number>
  }, [customers])

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const digits = needle.replace(/\D/g, '')
    const list = (customers ?? []).filter((c) => {
      if (filter === 'inactive' ? !c.inactive : filter === 'blocked' ? !c.blocked : filter === 'guest' ? !!c.userId : filter !== 'all' && c.segment !== filter) return false
      if (!needle) return true
      return c.name.toLowerCase().includes(needle) || c.email.toLowerCase().includes(needle) || c.city.toLowerCase().includes(needle) ||
        c.tags.some((tag) => tag.includes(needle)) || (digits.length >= 4 && c.phone.replace(/\D/g, '').includes(digits))
    })
    const by: Record<Sort, (a: CustomerSummary, b: CustomerSummary) => number> = {
      recent: (a, b) => (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? ''),
      spend: (a, b) => b.spend - a.spend,
      orders: (a, b) => b.orders - a.orders,
      joined: (a, b) => (b.joinedAt ?? '').localeCompare(a.joinedAt ?? ''),
    }
    return list.sort(by[sort])
  }, [customers, filter, sort, query])

  useEffect(() => setPage(0), [filter, sort, query])
  const pageRows = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))

  async function exportCsv() {
    try {
      const csv = await adminExportCustomersCsv(filter === 'all' && !query ? undefined : shown.map((c) => c.key))
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `qms-customers-${filter}-${new Date().toLocaleDateString('en-CA')}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not make the spreadsheet. Please try again.')
    }
  }

  const FILTERS: Array<[Filter, string]> = [
    ['all', 'All'], ['vip', 'VIP'], ['regular', 'Regular'], ['new', 'New'], ['no_orders', 'No orders yet'], ['inactive', 'Not bought for a long time'], ['guest', 'No account'], ['blocked', 'Blocked'],
  ]
  const rules = getConfigGroup('customer_segments')

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title">Customers</h1>
          <p className="mt-2 text-sm text-white/50">Everyone who has an account or has ordered before. Money spent counts only orders that are not cancelled or unpaid.</p>
        </div>
        <button type="button" onClick={() => void exportCsv()} disabled={!shown.length} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50 disabled:opacity-50"><Download size={14} /> Download {filter === 'all' && !query ? 'all customers' : 'these customers'} as spreadsheet (CSV)</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.filter(([value]) => value === 'all' || counts[value] > 0).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-11 rounded-full border px-4 text-sm ${filter === value ? 'border-gold bg-gold/15 text-white' : 'border-white/10 text-white/70 hover:border-gold/50'}`}>
            {label} <span className="text-white/40">{counts[value]}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <div>
          <label htmlFor="cust-search" className="sr-only">Find a customer</label>
          <input id="cust-search" className={inputClass} placeholder="Type a name, email, phone, city or tag" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <div>
          <label htmlFor="cust-sort" className="sr-only">Show in this order</label>
          <select id="cust-sort" className={inputClass} value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="recent">Ordered most recently</option>
            <option value="spend">Spent the most money</option>
            <option value="orders">Most orders</option>
            <option value="joined">Newest account</option>
          </select>
        </div>
      </div>

      {customers === null ? (
        <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
      ) : shown.length === 0 ? (
        <p className="py-16 text-center text-sm text-white/40">No customers found. Try a different search.</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-[2px] border border-white/10 bg-dark">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-xs text-white/40">
                  <th className="p-3 font-medium">Customer</th>
                  <th className="p-3 font-medium">Type of customer</th>
                  <th className="p-3 text-right font-medium">Orders</th>
                  <th className="p-3 text-right font-medium">Money spent</th>
                  <th className="p-3 font-medium">Last order</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((c) => (
                  <tr key={c.key} className="border-t border-white/5">
                    <td className="p-3">
                      <Link href={`/admin/customers/${c.key}`} className="font-medium text-white hover:text-gold">{c.name || c.email || 'No name'}</Link>
                      <p className="text-xs text-white/45">{[c.email, c.phone, c.city].filter(Boolean).join(' · ')}</p>
                      {(c.tags.length > 0 || c.blocked || !c.userId || c.isAdmin) && (
                        <p className="mt-1 flex flex-wrap gap-1">
                          {c.blocked && <span className="rounded-full bg-red-500/15 px-2 text-[11px] text-red-300">Blocked</span>}
                          {c.isAdmin && <span className="rounded-full bg-white/10 px-2 text-[11px] text-white/60">Our team</span>}
                          {!c.userId && <span className="rounded-full bg-white/5 px-2 text-[11px] text-white/50">No account</span>}
                          {c.tags.map((tag) => <span key={tag} className="rounded-full border border-white/10 px-2 text-[11px] text-white/60">{tag}</span>)}
                        </p>
                      )}
                    </td>
                    <td className="p-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEGMENT_STYLE[c.segment]}`}>{SEGMENT_LABELS[c.segment]}</span>
                      {c.inactive && <span className="ml-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-white/50">Not bought for a long time</span>}
                    </td>
                    <td className="p-3 text-right text-white/80">{c.orders}</td>
                    <td className="p-3 text-right text-white">{money(c.spend)}</td>
                    <td className="p-3 text-white/60">{date(c.lastOrderAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between text-xs text-white/55">
              <span>{page * PAGE_SIZE + 1}–{Math.min(shown.length, (page + 1) * PAGE_SIZE)} of {shown.length}</span>
              <div className="flex gap-2">
                <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm disabled:opacity-40">Previous page</button>
                <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm disabled:opacity-40">Next page</button>
              </div>
            </div>
          )}
        </>
      )}

      {canEditRules && rules && <ConfigGroupEditor group={rules} />}
    </div>
  )
}
