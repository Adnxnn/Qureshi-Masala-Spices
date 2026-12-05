import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { adminGetCustomer } from '@/lib/customer-actions'
import { SEGMENT_LABELS, SEGMENT_STYLE } from '@/lib/customers'
import { formatOrderNumber } from '@/lib/order-number'
import CustomerNotesForm from './CustomerNotesForm'

export const dynamic = 'force-dynamic'

const money = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const date = (value: string | null) => (value ? new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }) : '—')

export default async function CustomerPage({ params }: { params: { key: string } }) {
  const customer = await adminGetCustomer(decodeURIComponent(params.key))
  if (!customer) notFound()

  const stats = [
    ['Orders', String(customer.orders)],
    ['Total money spent', money(customer.spend)],
    ['Average per order', customer.orders ? money(customer.averageOrder) : '—'],
    ['Last order', date(customer.lastOrderAt)],
  ]

  return (
    <div className="max-w-5xl space-y-6">
      <Link href="/admin/customers" className="inline-flex min-h-11 items-center gap-1 text-sm text-white/55 hover:text-white"><ArrowLeft size={14} /> Back to all customers</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="royal-title">{customer.name || customer.email || 'Customer'}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/55">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEGMENT_STYLE[customer.segment]}`}>{SEGMENT_LABELS[customer.segment]}</span>
            {customer.inactive && <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-white/50">Not bought for a long time</span>}
            {customer.blocked && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] text-red-300">Not allowed to order</span>}
            {customer.userId ? <span>Has an account since {date(customer.joinedAt)}</span> : <span>Ordered without making an account</span>}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <section key={label} className="rounded-[2px] border border-white/10 bg-dark p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">{label}</p>
            <p className="mt-2 font-display text-2xl text-gold">{value}</p>
          </section>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="rounded-[2px] border border-white/10 bg-dark" aria-labelledby="orders-heading">
          <h2 id="orders-heading" className="border-b border-white/10 p-4 text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Orders</h2>
          {customer.orderList.length === 0 ? (
            <p className="p-4 text-sm text-white/40">No orders yet.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {customer.orderList.map((order) => (
                <li key={order.id}>
                  <Link href={`/admin/orders?q=${order.order_number}`} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm hover:bg-white/5">
                    <span className="font-medium text-white">{formatOrderNumber(order)}</span>
                    <span className="text-white/50">{date(order.created_at)} · {order.items} pack{order.items === 1 ? '' : 's'}</span>
                    <span className="capitalize text-white/60">{order.status.replace('_', ' ')}</span>
                    <span className="text-white">{money(order.total_amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <section className="space-y-2 rounded-[2px] border border-white/10 bg-dark p-4 text-sm">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/55">How to reach them</h2>
            {customer.email && <p><a href={`mailto:${customer.email}`} className="text-white/85 hover:text-gold">{customer.email}</a></p>}
            {customer.phone && <p><a href={`tel:${customer.phone}`} className="text-white/85 hover:text-gold">{customer.phone}</a></p>}
            {(customer.address || customer.city) && <p className="text-white/60">{[customer.address, customer.city, customer.pincode].filter(Boolean).join(', ')}</p>}
          </section>

          {customer.topProducts.length > 0 && (
            <section className="rounded-[2px] border border-white/10 bg-dark p-4 text-sm">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Buys these the most</h2>
              <ul className="space-y-1">{customer.topProducts.map((product) => <li key={product.name} className="flex justify-between gap-2"><span className="text-white/80">{product.name}</span><span className="text-white/50">{product.packs}</span></li>)}</ul>
            </section>
          )}

          {customer.userId ? (
            <CustomerNotesForm userId={customer.userId} isAdmin={customer.isAdmin} initial={{ tags: customer.tags, notes: customer.notes, blocked: customer.blocked }} />
          ) : (
            <p className="text-xs text-white/40">Notes, labels and stopping orders only work for customers who have an account.</p>
          )}
        </div>
      </div>
    </div>
  )
}
