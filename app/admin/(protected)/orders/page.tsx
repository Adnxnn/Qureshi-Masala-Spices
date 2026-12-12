'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { CheckCircle2, Download, FileText, Home, Loader2, Package, PackageCheck, Pencil, Truck, XCircle, type LucideIcon } from 'lucide-react'
import { adminGetOrders, adminRefundOrder, adminRejectPayment, adminUpdateOrderStatus, adminVerifyPayment } from '@/lib/admin-actions'
import { adminBulkUpdateStatus, adminExportOrdersCsv, adminUpdateOrderDetails, adminUpdateOrderItem, type OrderDetailsInput } from '@/lib/order-actions'
import { useSiteConfig } from '@/lib/site-config-client'
import { formatOrderNumber } from '@/lib/order-number'
import { inputClass } from '@/components/admin/ConfigFields'
import type { OrderStatus, OrderWithItems, PaymentStatus } from '@/types'

const ICONS: Record<string, LucideIcon> = { confirmed: CheckCircle2, packed: Package, shipped: PackageCheck, in_transit: Truck, delivered: Home }

const PAYMENT_BADGE: Record<PaymentStatus, { label: string; className: string } | null> = {
  not_required: null,
  awaiting: { label: 'Waiting for payment', className: 'border-amber-400/30 text-amber-300' },
  verifying: { label: 'Check UPI payment', className: 'border-amber-400/60 text-amber-200' },
  paid: { label: 'Paid', className: 'border-green-400/30 text-green-300' },
  failed: { label: 'Payment did not work', className: 'border-red-400/30 text-red-300' },
  expired: { label: 'Payment time ran out', className: 'border-white/15 text-white/45' },
  refund_pending: { label: 'Money coming back', className: 'border-blue-400/30 text-blue-300' },
  refunded: { label: 'Money returned', className: 'border-blue-400/30 text-blue-300' },
}

const STATUS_COLOR: Record<OrderStatus, string> = {
  awaiting_payment: 'text-white/45',
  pending: 'text-amber-400',
  confirmed: 'text-blue-400',
  packed: 'text-cyan-400',
  shipped: 'text-purple-400',
  in_transit: 'text-orange-400',
  dispatched: 'text-purple-400',
  delivered: 'text-green-400',
  cancelled: 'text-red-400',
}

const weight = (grams: number) => (grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`)

function download(csv: string, name: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

function EditPanel({ order, onSaved, onClose }: { order: OrderWithItems; onSaved: () => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState<OrderDetailsInput>({
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    customer_email: order.customer_email,
    customer_address: order.customer_address,
    customer_city: order.customer_city,
    customer_pincode: order.customer_pincode,
    notes: order.notes ?? '',
    admin_notes: order.admin_notes ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const itemsEditable = ['pending', 'confirmed'].includes(order.status) && (order.payment_status ?? 'not_required') === 'not_required'

  const field = (key: keyof OrderDetailsInput, label: string, wide = false, multiline = false) => (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={`${order.id}-${key}`} className="mb-1 block text-xs text-white/60">{label}</label>
      {multiline
        ? <textarea id={`${order.id}-${key}`} rows={2} className={inputClass} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
        : <input id={`${order.id}-${key}`} className={inputClass} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />}
      {errors[key] && <p role="alert" className="mt-1 text-xs text-red-300">{errors[key]}</p>}
    </div>
  )

  async function save() {
    setBusy('details')
    try {
      const result = await adminUpdateOrderDetails(order.id, form)
      if ('errors' in result) { setErrors(result.errors); toast.error('Please fix the boxes marked in red.'); return }
      toast.success('Saved. The order is updated.')
      await onSaved()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  async function changeQuantity(itemId: string, quantity: number) {
    if (quantity === 0 && !window.confirm('Take this item out of the order? It goes back into your stock.')) return
    setBusy(itemId)
    try {
      const result = await adminUpdateOrderItem(itemId, quantity)
      toast.success(`Done. The new total is ₹${result.total_amount.toLocaleString('en-IN')}.`)
      await onSaved()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change this item. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mb-4 space-y-4 rounded-[2px] border border-gold/30 bg-gold/5 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {field('customer_name', 'Name')}
        {field('customer_phone', 'Phone')}
        {field('customer_email', 'Email')}
        {field('customer_pincode', 'Pincode (area code)')}
        {field('customer_address', 'Address', true, true)}
        {field('customer_city', 'City')}
        {field('notes', 'Note from the customer', true, true)}
        {field('admin_notes', 'Private note (only your team sees it)', true, true)}
      </div>
      <div>
        <p className="mb-2 text-xs text-white/60">Items in this order {itemsEditable ? '' : '(you can only change items before the order is packed and paid)'}</p>
        <ul className="space-y-1.5">
          {(order.order_items ?? []).map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-white/80">
              <span>{item.product_name} ({weight(item.variant_weight_grams)}) · ₹{Number(item.unit_price)}</span>
              {itemsEditable ? (
                <span className="flex items-center gap-1">
                  <button type="button" aria-label="One less" disabled={busy !== null} onClick={() => void changeQuantity(item.id, item.quantity - 1)} className="h-11 w-11 rounded-xl border border-white/15 disabled:opacity-40">−</button>
                  <span className="w-8 text-center">{busy === item.id ? <Loader2 size={14} className="mx-auto animate-spin" /> : item.quantity}</span>
                  <button type="button" aria-label="One more" disabled={busy !== null} onClick={() => void changeQuantity(item.id, item.quantity + 1)} className="h-11 w-11 rounded-xl border border-white/15 disabled:opacity-40">+</button>
                  <button type="button" disabled={busy !== null} onClick={() => void changeQuantity(item.id, 0)} className="ml-1 min-h-11 rounded-xl border border-red-400/30 px-3 text-xs text-red-300 disabled:opacity-40">Remove item</button>
                </span>
              ) : <span>× {item.quantity}</span>}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={busy !== null} onClick={() => void save()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black hover:bg-white disabled:opacity-50">{busy === 'details' && <Loader2 size={14} className="animate-spin" />} Save changes</button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-white/15 px-5 text-sm font-semibold text-white/70">Close without saving</button>
      </div>
    </div>
  )
}

export default function AdminOrdersPage() {
  const { order_flow: flowConfig } = useSiteConfig()
  const FLOW = flowConfig.steps.filter((step) => step.enabled && step.id !== 'cancelled').map((step) => ({ status: step.id as OrderStatus, label: step.label, icon: ICONS[step.id] ?? CheckCircle2 }))
  const cancelStage = flowConfig.steps.find((step) => step.id === 'cancelled')
  const labelFor = (status: OrderStatus) => flowConfig.steps.find((step) => step.id === status)?.label ?? ({ awaiting_payment: 'Waiting for payment', pending: 'Pending', dispatched: 'Dispatched' } as Record<string, string>)[status] ?? status
  const flowIndex = (status: OrderStatus) => FLOW.findIndex((step) => step.status === (status === 'dispatched' ? 'shipped' : status))
  const emailsOn = (status: OrderStatus) => flowConfig.steps.find((step) => step.id === status)?.send_email !== false

  const [orders, setOrders] = useState<OrderWithItems[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updating, setUpdating] = useState<{ id: string; status: OrderStatus } | null>(null)
  const [showUnpaid, setShowUnpaid] = useState(false)
  const [paymentBusy, setPaymentBusy] = useState<string | null>(null)
  const [query, setQuery] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkStatus, setBulkStatus] = useState<OrderStatus | ''>('')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  // ?q= from admin search links. null until read, so we don't load twice.
  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get('q') ?? '')
  }, [])

  const fetchOrders = useCallback(async () => {
    if (query === null) return
    try {
      setError('')
      setOrders(await adminGetOrders(query, showUnpaid))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the orders. Please refresh the page.')
    } finally {
      setLoading(false)
    }
  }, [showUnpaid, query])

  useEffect(() => {
    void fetchOrders()
  }, [fetchOrders])

  const visible = useMemo(() => orders.filter((order) => {
    if (statusFilter !== 'all' && order.status !== statusFilter) return false
    const created = new Date(order.created_at).getTime()
    if (from && created < new Date(`${from}T00:00:00`).getTime()) return false
    if (to && created > new Date(`${to}T23:59:59`).getTime()) return false
    return true
  }), [orders, statusFilter, from, to])

  const handleRefund = async (order: OrderWithItems) => {
    const amount = Number(order.payment_amount ?? order.total_amount).toLocaleString('en-IN')
    if (!window.confirm(`Have you sent ₹${amount} back to ${order.customer_name} from your UPI app?\n\nPress OK only after sending it. This marks the order as refunded.`)) return
    try {
      setPaymentBusy(order.id)
      const result = await adminRefundOrder(order.id)
      toast.success(result.refundStatus === 'recorded' ? 'Marked as refunded.' : `Refund status: ${result.refundStatus}.`)
      await fetchOrders()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The refund did not work. Please try again.')
    } finally {
      setPaymentBusy(null)
    }
  }

  const handleVerify = async (order: OrderWithItems) => {
    const amount = Number(order.total_amount).toLocaleString('en-IN')
    if (!window.confirm(`Did ₹${amount} reach your UPI / bank account${order.payment_reference ? ` with UTR ${order.payment_reference}` : ''}?\n\nPress OK only after checking your UPI app.`)) return
    try {
      setPaymentBusy(order.id)
      await adminVerifyPayment(order.id)
      toast.success('Payment received. The order is now active.')
      await fetchOrders()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the payment. Please try again.')
    } finally {
      setPaymentBusy(null)
    }
  }

  const handleReject = async (order: OrderWithItems) => {
    if (!window.confirm('Mark this payment as NOT received?\n\nThe customer can enter the UTR again while the order is still held.')) return
    try {
      setPaymentBusy(order.id)
      await adminRejectPayment(order.id)
      toast.success('Marked as not received.')
      await fetchOrders()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the payment. Please try again.')
    } finally {
      setPaymentBusy(null)
    }
  }

  const handleUpdateStatus = async (order: OrderWithItems, newStatus: OrderStatus) => {
    const label = labelFor(newStatus)
    let reason: string | undefined
    if (newStatus === 'cancelled') {
      const answer = window.prompt(`Cancel order ${formatOrderNumber(order)}?\n\nThe items go back into your stock.${emailsOn('cancelled') ? `\nThe customer gets an email at ${order.customer_email}.` : ''}\n\nReason (optional):`, '')
      if (answer === null) return
      reason = answer
    } else if (!window.confirm(`Mark order ${formatOrderNumber(order)} as "${label}"?${emailsOn(newStatus) ? `\n\nAn email will be sent to ${order.customer_email}.` : ''}`)) {
      return
    }

    try {
      setUpdating({ id: order.id, status: newStatus })
      setError('')
      const result = await adminUpdateOrderStatus(order.id, newStatus, { reason })
      setOrders((current) => current.map((row) => (row.id === order.id ? { ...row, status: result.status } : row)))
      if (result.emailSent) toast.success(`Marked as ${label}. Email sent to customer.`)
      else if (result.emailAttempted) toast.error(`Marked as ${label}, but the email could not be sent.`)
      else toast.success(`Marked as ${label}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the order. Please try again.')
    } finally {
      setUpdating(null)
    }
  }

  async function applyBulk() {
    if (!bulkStatus || selected.size === 0) return
    let reason: string | undefined
    if (bulkStatus === 'cancelled') {
      const answer = window.prompt(`Cancel ${selected.size} orders? The items go back into your stock.\n\nReason (optional):`, '')
      if (answer === null) return
      reason = answer
    } else if (!window.confirm(`Mark ${selected.size} orders as "${labelFor(bulkStatus)}"?${emailsOn(bulkStatus) ? ' Each customer gets an email.' : ''}`)) return

    setBulkBusy(true)
    try {
      const results = await adminBulkUpdateStatus(Array.from(selected), bulkStatus, reason)
      const failed = results.filter((result) => !result.ok)
      if (failed.length) toast.error(`${results.length - failed.length} changed, ${failed.length} skipped: ${failed[0].error}`)
      else toast.success(`${results.length} orders changed.`)
      setSelected(new Set())
      await fetchOrders()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change these orders. Please try again.')
    } finally {
      setBulkBusy(false)
    }
  }

  async function exportCsv(includeItems: boolean, onlySelected = false) {
    try {
      const csv = await adminExportOrdersCsv({
        from: from ? `${from}T00:00:00` : undefined,
        to: to ? `${to}T23:59:59` : undefined,
        ids: onlySelected ? Array.from(selected) : statusFilter === 'all' && !query ? undefined : visible.map((order) => order.id),
        includeItems,
      })
      download(csv, `qms-orders${includeItems ? '-items' : ''}-${new Date().toISOString().slice(0, 10)}.csv`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not make the spreadsheet. Please try again.')
    }
  }

  const allVisibleSelected = visible.length > 0 && visible.every((order) => selected.has(order.id))
  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const statuses: OrderStatus[] = ['pending', 'confirmed', 'packed', 'shipped', 'in_transit', 'delivered', 'cancelled', ...(showUnpaid ? ['awaiting_payment' as OrderStatus] : [])]

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title">Orders</h1>
          <p className="mt-2 text-sm text-white/50">{loading ? 'Loading…' : `Showing ${visible.length} of ${orders.length} orders`} · <Link href="/admin/reports" className="text-gold hover:underline">Reports</Link> · <Link href="/admin/returns" className="text-gold hover:underline">Returns</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportCsv(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50"><Download size={14} /> Download orders as spreadsheet (CSV)</button>
          <button type="button" onClick={() => void exportCsv(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50"><Download size={14} /> Download with items bought (CSV)</button>
        </div>
      </div>

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <form onSubmit={(event) => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get('q') ?? ''); window.history.replaceState(null, '', value ? `/admin/orders?q=${encodeURIComponent(value)}` : '/admin/orders'); setQuery(value) }}>
          <label htmlFor="orders-q" className="mb-1 block text-xs text-white/50">Find an order by name, phone or email</label>
          <input id="orders-q" name="q" type="search" defaultValue={query ?? ''} key={query ?? ''} className={inputClass} placeholder="Type, then press Enter" />
        </form>
        <div><label htmlFor="orders-status" className="mb-1 block text-xs text-white/50">Order status</label><select id="orders-status" className={inputClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as OrderStatus | 'all')}><option value="all">All</option>{statuses.map((status) => <option key={status} value={status}>{labelFor(status)}</option>)}</select></div>
        <div><label htmlFor="orders-from" className="mb-1 block text-xs text-white/50">From date</label><input id="orders-from" type="date" className={inputClass} value={from} onChange={(event) => setFrom(event.target.value)} /></div>
        <div><label htmlFor="orders-to" className="mb-1 block text-xs text-white/50">To date</label><input id="orders-to" type="date" className={inputClass} value={to} onChange={(event) => setTo(event.target.value)} /></div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-white/55">
        <label className="flex items-center gap-2"><input type="checkbox" checked={allVisibleSelected} onChange={() => setSelected(allVisibleSelected ? new Set() : new Set(visible.map((order) => order.id)))} /> Tick all orders shown</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={showUnpaid} onChange={(event) => setShowUnpaid(event.target.checked)} /> Also show orders not paid yet</label>
        {query && <button type="button" className="text-gold hover:underline" onClick={() => { window.history.replaceState(null, '', '/admin/orders'); setQuery('') }}>Remove search “{query}”</button>}
      </div>

      {selected.size > 0 && (
        <div className="sticky top-16 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-[2px] border border-gold/40 bg-[#fff8e8] p-3 md:top-2">
          <span className="text-sm text-white/85">{selected.size} orders ticked</span>
          <label htmlFor="bulk-status" className="sr-only">New status</label>
          <select id="bulk-status" className="min-h-11 rounded-xl border border-white/15 bg-black px-2 text-sm text-white" value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value as OrderStatus)}>
            <option value="">Change status of ticked orders to…</option>
            {[...FLOW.map((step) => step.status), ...(cancelStage?.enabled !== false ? ['cancelled' as OrderStatus] : [])].map((status) => <option key={status} value={status}>{labelFor(status)}</option>)}
          </select>
          <button type="button" disabled={!bulkStatus || bulkBusy} onClick={() => void applyBulk()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black disabled:opacity-50">{bulkBusy && <Loader2 size={14} className="animate-spin" />} Change status</button>
          <button type="button" onClick={() => void exportCsv(true, true)} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm text-white/80">Download ticked orders (CSV)</button>
          <button type="button" onClick={() => setSelected(new Set())} className="min-h-11 px-3 text-sm text-white/55 hover:text-white">Untick all</button>
        </div>
      )}

      {error && <div className="mb-6 rounded border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</div>}

      {loading ? (
        <div className="py-20 text-center text-white/30">Loading orders…</div>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {visible.map((order) => {
            const currentIndex = flowIndex(order.status)
            const isCancelled = order.status === 'cancelled'
            const awaitingPayment = order.status === 'awaiting_payment'
            const isBusy = updating?.id === order.id || paymentBusy === order.id
            const paymentBadge = PAYMENT_BADGE[(order.payment_status ?? 'not_required') as PaymentStatus]
            const needsRefund = isCancelled && order.payment_status === 'paid'

            return (
              <article key={order.id} className={`overflow-hidden rounded-[2px] border bg-dark p-4 sm:p-5 ${selected.has(order.id) ? 'border-gold/50' : 'border-white/10'}`}>
                <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 gap-3">
                    <input type="checkbox" aria-label={`Select order ${formatOrderNumber(order)}`} className="mt-1 h-4 w-4 shrink-0" checked={selected.has(order.id)} onChange={() => toggle(order.id)} />
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm text-gold">{formatOrderNumber(order)}</span>
                        <span className={`rounded-full bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${STATUS_COLOR[order.status]}`}>{labelFor(order.status)}</span>
                        {paymentBadge && <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${paymentBadge.className}`}>{paymentBadge.label}</span>}
                        {order.payment_reference && <span className="font-mono text-[10px] text-white/35">UTR {order.payment_reference}</span>}
                        {order.cf_payment_id && <span className="font-mono text-[10px] text-white/35">Cashfree #{order.cf_payment_id}</span>}
                        {order.edited_at && <span className="text-[10px] text-white/35">changed after ordering</span>}
                      </div>
                      <div className="font-medium text-white">{order.customer_name}</div>
                      <div className="mt-1 flex flex-col gap-0.5 text-xs leading-5 text-white/50 sm:flex-row sm:flex-wrap sm:gap-x-2">
                        <a href={`tel:${order.customer_phone}`} className="w-fit break-all hover:text-gold">{order.customer_phone}</a>
                        <span className="hidden text-white/20 sm:inline" aria-hidden="true">·</span>
                        <a href={`mailto:${order.customer_email}`} className="w-fit break-all hover:text-gold">{order.customer_email}</a>
                      </div>
                      <div className="mt-1 max-w-2xl text-xs leading-5 text-white/40">{order.customer_address}, {order.customer_city} - {order.customer_pincode}</div>
                    </div>
                  </div>
                  <div className="flex flex-row-reverse items-end justify-between gap-3 border-t border-white/5 pt-3 text-left sm:block sm:border-0 sm:pt-0 sm:text-right">
                    <div className="font-display text-2xl text-gold">₹{Number(order.total_amount).toLocaleString('en-IN')}</div>
                    {Number(order.discount_amount ?? 0) > 0 && <div className="text-xs leading-5 text-green-300/80">{(order.applied_promotions ?? []).map((offer) => `${offer.code ?? offer.name} −₹${offer.amount}`).join(' · ') || `Discount −₹${order.discount_amount}`}</div>}
                    <div className="text-xs leading-5 text-white/40">{new Date(order.created_at).toLocaleString('en-IN')}</div>
                  </div>
                </div>

                {editingId === order.id ? (
                  <EditPanel order={order} onSaved={fetchOrders} onClose={() => setEditingId(null)} />
                ) : (
                  <div className="mb-4 divide-y divide-white/5 rounded-lg border border-white/5 bg-black/20 px-3 sm:px-4">
                    {(order.order_items ?? []).map((item) => (
                      <div key={item.id} className="flex items-start justify-between gap-3 py-3 text-sm text-white/60">
                        <span className="min-w-0 break-words pr-1 leading-5">{item.product_name} ({weight(item.variant_weight_grams)}) × {item.quantity}</span>
                        <span className="flex-shrink-0 font-medium text-white/75">₹{Number(item.subtotal ?? Number(item.unit_price) * Number(item.quantity)).toFixed(0)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {order.notes && <p className="mb-2 rounded-lg border border-white/5 bg-black/20 px-3 py-2 text-xs italic leading-5 text-white/45">Note from customer: {order.notes}</p>}
                {order.admin_notes && <p className="mb-2 rounded-lg border border-gold/15 bg-gold/5 px-3 py-2 text-xs leading-5 text-white/60">Private note: {order.admin_notes}</p>}
                {isCancelled && order.cancel_reason && <p className="mb-2 text-xs text-red-300/80">Reason for cancelling: {order.cancel_reason}</p>}

                <div className="mb-4 flex flex-wrap gap-2">
                  {editingId !== order.id && <button type="button" onClick={() => setEditingId(order.id)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-sm text-white/75 hover:border-gold/50"><Pencil size={13} /> Edit this order</button>}
                  {!awaitingPayment && <a href={`/invoice/${order.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-sm text-white/75 hover:border-gold/50"><FileText size={13} /> Open bill (invoice)</a>}
                </div>

                {(awaitingPayment || needsRefund) && (
                  <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-xs text-white/60">
                    <span className="flex-1">{order.payment_status === 'verifying' ? `The customer says they paid by UPI (UTR ${order.payment_reference}). Check your UPI app for ₹${Number(order.total_amount).toLocaleString('en-IN')}.` : awaitingPayment ? 'Waiting for the customer to pay. If they do not pay in time, the order is cancelled by itself.' : 'This order was paid but then cancelled. Send the money back from your UPI app, then mark it here.'}</span>
                    {awaitingPayment && <button type="button" disabled={isBusy} onClick={() => void handleVerify(order)} className="min-h-11 rounded-xl border border-green-400/40 px-4 py-2 text-green-300 hover:bg-green-500/10 disabled:opacity-50">Payment received</button>}
                    {order.payment_status === 'verifying' && <button type="button" disabled={isBusy} onClick={() => void handleReject(order)} className="min-h-11 rounded-xl border border-red-400/40 px-4 py-2 text-red-300 hover:bg-red-500/10 disabled:opacity-50">Not received</button>}
                    {needsRefund && <button type="button" disabled={isBusy} onClick={() => void handleRefund(order)} className="min-h-11 rounded-xl border border-red-400/40 px-4 py-2 text-red-300 hover:bg-red-500/10 disabled:opacity-50">Mark ₹{Number(order.payment_amount ?? order.total_amount).toLocaleString('en-IN')} as sent back</button>}
                  </div>
                )}

                {!awaitingPayment && !isCancelled && (
                  <div>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Change status of this order</p>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                      {FLOW.map((step, index) => {
                        const Icon = step.icon
                        const done = index <= currentIndex
                        const isCurrent = index === currentIndex
                        const loadingThis = isBusy && updating?.status === step.status
                        return (
                          <button key={step.status} type="button" disabled={isBusy || isCurrent} onClick={() => void handleUpdateStatus(order, step.status)} aria-pressed={isCurrent}
                            className={`flex min-h-11 items-center justify-center gap-2 rounded-[2px] border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${isCurrent ? 'border-gold bg-gold/15 text-gold-light' : done ? 'border-gold/30 bg-gold/5 text-gold/80 hover:bg-gold/10' : 'border-white/10 bg-black text-white/70 hover:border-gold/50 hover:text-white'} ${isBusy && !loadingThis ? 'opacity-50' : ''}`}>
                            {loadingThis ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}
                            {step.label}
                          </button>
                        )
                      })}
                      {cancelStage?.enabled !== false && (
                        <button type="button" disabled={isBusy} onClick={() => void handleUpdateStatus(order, 'cancelled')} className={`flex min-h-11 items-center justify-center gap-2 rounded-[2px] border border-red-500/25 bg-black px-3 py-2 text-sm font-medium text-red-300/80 hover:bg-red-500/10 disabled:cursor-not-allowed ${isBusy && updating?.status !== 'cancelled' ? 'opacity-50' : ''}`}>
                          {isBusy && updating?.status === 'cancelled' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
                          Cancel this order
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            )
          })}
          {visible.length === 0 && <div className="py-20 text-center text-white/25">No orders found. Try a different search or date.</div>}
        </div>
      )}
    </div>
  )
}
