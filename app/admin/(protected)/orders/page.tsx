'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  CheckCircle2,
  Home,
  Loader2,
  Package,
  PackageCheck,
  Truck,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import {
  adminGetOrders,
  adminRefundOrder,
  adminSyncPayment,
  adminUpdateOrderStatus,
} from '@/lib/admin-actions'
import type { OrderStatus, OrderWithItems, PaymentStatus } from '@/types'

// Order of the delivery journey. Each button moves the order to that step
// and emails the customer.
const FLOW: Array<{ status: OrderStatus; label: string; icon: LucideIcon }> = [
  { status: 'confirmed', label: 'Confirmed', icon: CheckCircle2 },
  { status: 'packed', label: 'Packed', icon: Package },
  { status: 'shipped', label: 'Shipped', icon: PackageCheck },
  { status: 'in_transit', label: 'In transit', icon: Truck },
  { status: 'delivered', label: 'Delivered', icon: Home },
]

const PAYMENT_BADGE: Record<PaymentStatus, { label: string; className: string } | null> = {
  not_required: null,
  awaiting: { label: 'Awaiting payment', className: 'border-amber-400/30 text-amber-300' },
  paid: { label: 'Paid', className: 'border-green-400/30 text-green-300' },
  failed: { label: 'Payment failed', className: 'border-red-400/30 text-red-300' },
  expired: { label: 'Payment expired', className: 'border-white/15 text-white/45' },
  refund_pending: { label: 'Refund processing', className: 'border-blue-400/30 text-blue-300' },
  refunded: { label: 'Refunded', className: 'border-blue-400/30 text-blue-300' },
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  awaiting_payment: 'Awaiting payment',
  pending: 'Pending',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  in_transit: 'In transit',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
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

// Legacy 'dispatched' orders sit at the "shipped" step.
function flowIndex(status: OrderStatus) {
  const normalised = status === 'dispatched' ? 'shipped' : status
  return FLOW.findIndex((step) => step.status === normalised)
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<OrderWithItems[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updating, setUpdating] = useState<{ id: string; status: OrderStatus } | null>(null)
  const [showUnpaid, setShowUnpaid] = useState(false)
  const [paymentBusy, setPaymentBusy] = useState<string | null>(null)
  // ?q= from admin search links. null until read, so we don't load twice.
  const [query, setQuery] = useState<string | null>(null)
  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get('q') ?? '')
  }, [])

  const fetchOrders = useCallback(async () => {
    if (query === null) return
    try {
      setError('')
      const fetchedOrders = await adminGetOrders(query, showUnpaid)
      setOrders(fetchedOrders)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders.')
    } finally {
      setLoading(false)
    }
  }, [showUnpaid, query])

  const handleRefund = async (order: OrderWithItems) => {
    const amount = Number(order.payment_amount ?? order.total_amount).toLocaleString('en-IN')
    if (!window.confirm(`Refund ₹${amount} to ${order.customer_name} through Cashfree?\n\nThis cannot be undone.`)) return
    try {
      setPaymentBusy(order.id)
      const result = await adminRefundOrder(order.id)
      toast.success(`Refund ${String(result.refundStatus).toLowerCase()}.`)
      await fetchOrders()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Refund failed.')
    } finally {
      setPaymentBusy(null)
    }
  }

  const handleRecheck = async (order: OrderWithItems) => {
    try {
      setPaymentBusy(order.id)
      const result = await adminSyncPayment(order.id)
      toast.success(`Payment status: ${result?.paymentStatus ?? 'unknown'}`)
      await fetchOrders()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not check payment.')
    } finally {
      setPaymentBusy(null)
    }
  }

  useEffect(() => {
    void fetchOrders()
  }, [fetchOrders])

  const handleUpdateStatus = async (order: OrderWithItems, newStatus: OrderStatus) => {
    const label = STATUS_LABEL[newStatus]
    const ok = window.confirm(
      `Mark order #${order.id.slice(0, 8).toUpperCase()} as "${label}"?\n\nAn email will be sent to ${order.customer_email}.`,
    )
    if (!ok) return

    try {
      setUpdating({ id: order.id, status: newStatus })
      setError('')

      const result = await adminUpdateOrderStatus(order.id, newStatus)

      setOrders((current) =>
        current.map((row) => (row.id === order.id ? { ...row, status: result.status } : row)),
      )

      if (result.emailSent) {
        toast.success(`Marked as ${label}. Email sent to customer.`)
      } else if (result.emailAttempted) {
        toast.error(`Marked as ${label}, but the email could not be sent.`)
      } else {
        toast.success(`Marked as ${label}.`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update the order.')
    } finally {
      setUpdating(null)
    }
  }

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-3 sm:mb-8">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">
            Order management
          </p>
          <h1 className="royal-title text-5xl sm:text-6xl">Orders</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          {!loading ? (
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/50">
              {orders.length} total
            </span>
          ) : null}
          <label className="flex cursor-pointer items-center gap-2 text-xs text-white/55">
            <input type="checkbox" checked={showUnpaid} onChange={(event) => setShowUnpaid(event.target.checked)} />
            Show unpaid orders
          </label>
        </div>
      </div>

      {query && (
        <p className="mb-4 text-sm text-white/60">
          Showing orders matching “{query}”.{' '}
          <button type="button" className="text-gold underline-offset-4 hover:underline" onClick={() => { window.history.replaceState(null, '', '/admin/orders'); setQuery('') }}>Show all orders</button>
        </p>
      )}

      {error && (
        <div className="mb-6 rounded border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-20 text-center text-white/30">Loading orders…</div>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {orders.map((order) => {
            const currentIndex = flowIndex(order.status)
            const isCancelled = order.status === 'cancelled'
            const awaitingPayment = order.status === 'awaiting_payment'
            const isBusy = updating?.id === order.id || paymentBusy === order.id
            const paymentBadge = PAYMENT_BADGE[(order.payment_status ?? 'not_required') as PaymentStatus]
            const needsRefund = isCancelled && order.payment_status === 'paid'

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-[2px] border border-white/10 bg-dark p-4 sm:p-5"
              >
                <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-gold">
                        #{order.id.slice(0, 8).toUpperCase()}
                      </span>
                      <span
                        className={`rounded-full bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${STATUS_COLOR[order.status]}`}
                      >
                        {STATUS_LABEL[order.status] ?? order.status}
                      </span>
                      {paymentBadge && (
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${paymentBadge.className}`}>
                          {paymentBadge.label}
                        </span>
                      )}
                      {order.cf_payment_id && (
                        <span className="font-mono text-[10px] text-white/35">Cashfree #{order.cf_payment_id}</span>
                      )}
                    </div>

                    <div className="font-medium text-white">{order.customer_name}</div>

                    <div className="mt-1 flex flex-col gap-0.5 text-xs leading-5 text-white/50 sm:flex-row sm:flex-wrap sm:gap-x-2">
                      <a
                        href={`tel:${order.customer_phone}`}
                        className="w-fit break-all transition-colors hover:text-gold"
                      >
                        {order.customer_phone}
                      </a>
                      <span className="hidden text-white/20 sm:inline" aria-hidden="true">
                        ·
                      </span>
                      <a
                        href={`mailto:${order.customer_email}`}
                        className="w-fit break-all transition-colors hover:text-gold"
                      >
                        {order.customer_email}
                      </a>
                    </div>

                    <div className="mt-1 max-w-2xl text-xs leading-5 text-white/40">
                      {order.customer_address}, {order.customer_city} - {order.customer_pincode}
                    </div>
                  </div>

                  <div className="flex flex-row-reverse items-end justify-between gap-3 border-t border-white/5 pt-3 text-left sm:block sm:border-0 sm:pt-0 sm:text-right">
                    <div className="font-display text-2xl text-gold">
                      ₹{Number(order.total_amount).toLocaleString('en-IN')}
                    </div>
                    {Number(order.discount_amount ?? 0) > 0 && (
                      <div className="text-xs leading-5 text-green-300/80">
                        {(order.applied_promotions ?? []).map((offer) => `${offer.code ?? offer.name} −₹${offer.amount}`).join(' · ') || `Discount −₹${order.discount_amount}`}
                      </div>
                    )}
                    <div className="text-xs leading-5 text-white/40">
                      {new Date(order.created_at).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                <div className="mb-4 divide-y divide-white/5 rounded-lg border border-white/5 bg-black/20 px-3 sm:px-4">
                  {(order.order_items ?? []).map((item) => {
                    const itemSubtotal =
                      item.subtotal ?? Number(item.unit_price) * Number(item.quantity)
                    const formattedWeight =
                      item.variant_weight_grams >= 1000
                        ? `${item.variant_weight_grams / 1000}kg`
                        : `${item.variant_weight_grams}g`

                    return (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 py-3 text-sm text-white/60"
                      >
                        <span className="min-w-0 break-words pr-1 leading-5">
                          {item.product_name} ({formattedWeight}) × {item.quantity}
                        </span>
                        <span className="flex-shrink-0 font-medium text-white/75">
                          ₹{Number(itemSubtotal).toFixed(0)}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {order.notes && (
                  <p className="mb-4 rounded-lg border border-white/5 bg-black/20 px-3 py-2 text-xs italic leading-5 text-white/45">
                    Note: {order.notes}
                  </p>
                )}

                {(awaitingPayment || needsRefund || order.payment_status === 'refund_pending') && (
                  <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-xs text-white/60">
                    <span className="flex-1">
                      {awaitingPayment
                        ? 'Waiting for the customer to pay. Unpaid orders are cancelled automatically after 30 minutes.'
                        : needsRefund
                          ? 'This order was paid but is cancelled. Refund the customer.'
                          : 'Refund is being processed by Cashfree.'}
                    </span>
                    {(awaitingPayment || order.payment_status === 'refund_pending') && (
                      <button type="button" disabled={isBusy} onClick={() => void handleRecheck(order)} className="rounded-[2px] border border-white/15 px-3 py-2 text-white/80 hover:border-gold/50 disabled:opacity-50">
                        Recheck payment
                      </button>
                    )}
                    {needsRefund && (
                      <button type="button" disabled={isBusy} onClick={() => void handleRefund(order)} className="rounded-[2px] border border-red-400/40 px-3 py-2 text-red-300 hover:bg-red-500/10 disabled:opacity-50">
                        Refund ₹{Number(order.payment_amount ?? order.total_amount).toLocaleString('en-IN')}
                      </button>
                    )}
                  </div>
                )}

                {!awaitingPayment && <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">
                    Update status · customer gets an email
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    {FLOW.map((step, index) => {
                      const Icon = step.icon
                      const done = !isCancelled && index <= currentIndex
                      const isCurrent = !isCancelled && index === currentIndex
                      const loadingThis = isBusy && updating?.status === step.status

                      return (
                        <button
                          key={step.status}
                          type="button"
                          disabled={isBusy || isCurrent}
                          onClick={() => void handleUpdateStatus(order, step.status)}
                          aria-pressed={isCurrent}
                          className={`flex min-h-11 items-center justify-center gap-2 rounded-[2px] border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed ${
                            isCurrent
                              ? 'border-gold bg-gold/15 text-gold-light'
                              : done
                                ? 'border-gold/30 bg-gold/5 text-gold/80 hover:bg-gold/10'
                                : 'border-white/10 bg-black text-white/70 hover:border-gold/50 hover:text-white'
                          } ${isBusy && !loadingThis ? 'opacity-50' : ''}`}
                        >
                          {loadingThis ? (
                            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Icon size={16} aria-hidden="true" />
                          )}
                          {step.label}
                        </button>
                      )
                    })}

                    <button
                      type="button"
                      disabled={isBusy || isCancelled}
                      onClick={() => void handleUpdateStatus(order, 'cancelled')}
                      aria-pressed={isCancelled}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-[2px] border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed ${
                        isCancelled
                          ? 'border-red-500/60 bg-red-500/15 text-red-300'
                          : 'border-red-500/25 bg-black text-red-300/80 hover:bg-red-500/10'
                      } ${isBusy && updating?.status !== 'cancelled' ? 'opacity-50' : ''}`}
                    >
                      {isBusy && updating?.status === 'cancelled' ? (
                        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <XCircle size={16} aria-hidden="true" />
                      )}
                      {isCancelled ? 'Cancelled' : 'Cancel order'}
                    </button>
                  </div>
                </div>}
              </article>
            )
          })}

          {orders.length === 0 && (
            <div className="py-20 text-center text-white/25">No orders have been placed yet.</div>
          )}
        </div>
      )}
    </div>
  )
}
