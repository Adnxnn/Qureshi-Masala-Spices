import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getCurrentUser } from '@/lib/actions'
import { getAdminContext } from '@/lib/admin-auth'
import { can } from '@/lib/permissions'
import { getSiteConfig } from '@/lib/site-config-server'
import { createAdminSupabaseClient } from '@/lib/supabaseAdmin'
import { formatOrderNumber } from '@/lib/order-number'
import PrintButton from './PrintButton'
import type { OrderWithItems } from '@/types'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Invoice', robots: { index: false, follow: false } }

const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(value)
const weight = (grams: number) => (grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`)

const PAYMENT_TEXT: Record<string, string> = {
  paid: 'Paid online',
  refunded: 'Paid online · refunded',
  refund_pending: 'Paid online · refund in progress',
  not_required: 'Payment arranged with QMS',
  awaiting: 'Awaiting payment',
  verifying: 'UPI payment being checked',
  failed: 'Payment not completed',
  expired: 'Payment not completed',
}

// Printable invoice. Visible to the customer who placed the order and to admins.
export default async function InvoicePage({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound()
  const [user, admin, invoice] = await Promise.all([getCurrentUser(), getAdminContext(), getSiteConfig('invoice')])

  const { data } = await (createAdminSupabaseClient() as any).from('orders').select('*, order_items(*)').eq('id', params.id).maybeSingle()
  const order = data as OrderWithItems | null
  const allowed = order && ((user && order.user_id === user.id) || (admin && can(admin.actor.role, 'orders')))
  if (!order || !allowed || order.status === 'awaiting_payment') notFound()

  const items = order.order_items ?? []
  const subtotal = Number(order.subtotal_amount ?? items.reduce((sum, item) => sum + Number(item.unit_price) * item.quantity, 0))
  const offers = order.applied_promotions ?? []
  const date = new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })

  return (
    <div className="bg-[#f5f0e8] px-4 py-10 print:bg-white print:p-0">
      <style>{`@media print { body * { visibility: hidden !important; } .qms-invoice, .qms-invoice * { visibility: visible !important; } .qms-invoice { position: absolute; inset: 0 auto auto 0; width: 100%; box-shadow: none !important; border: 0 !important; } @page { margin: 14mm; } }`}</style>
      <div className="mx-auto mb-4 flex max-w-3xl justify-end print:hidden"><PrintButton /></div>
      <article className="qms-invoice mx-auto max-w-3xl rounded-[12px] border border-[#e7dccb] bg-white p-8 text-[#2b2118] shadow-sm sm:p-10">
        <header className="flex flex-col gap-6 border-b border-[#eee5d8] pb-6 sm:flex-row sm:justify-between">
          <div>
            <p className="font-display text-3xl text-[#6b1a1a]">{invoice.legal_name}</p>
            {invoice.address && <p className="mt-2 whitespace-pre-line text-sm text-[#5d5146]">{invoice.address}</p>}
            <p className="mt-1 text-sm text-[#5d5146]">{[invoice.phone, invoice.email].filter(Boolean).join(' · ')}</p>
            {invoice.gstin && <p className="mt-1 text-sm text-[#5d5146]">GSTIN: {invoice.gstin}</p>}
            {invoice.fssai && <p className="text-sm text-[#5d5146]">FSSAI: {invoice.fssai}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#c9a84c]">Invoice</p>
            <p className="mt-1 text-xl font-semibold">{formatOrderNumber(order)}</p>
            <p className="text-sm text-[#5d5146]">{date}</p>
            <p className="mt-2 text-sm text-[#5d5146]">{PAYMENT_TEXT[order.payment_status ?? 'not_required'] ?? ''}</p>
            {order.status === 'cancelled' && <p className="mt-1 text-sm font-semibold text-red-700">Order cancelled</p>}
          </div>
        </header>

        <section className="grid gap-4 border-b border-[#eee5d8] py-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#76695d]">Bill & ship to</p>
            <p className="mt-2 font-semibold">{order.customer_name}</p>
            <p className="whitespace-pre-line text-sm text-[#5d5146]">{order.customer_address}{'\n'}{order.customer_city} {order.customer_pincode}</p>
            <p className="text-sm text-[#5d5146]">{order.customer_phone} · {order.customer_email}</p>
          </div>
        </section>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-[#eee5d8] text-left text-xs uppercase tracking-[0.12em] text-[#76695d]">
              <th className="py-2 pr-2 font-semibold">Item</th>
              <th className="py-2 pr-2 text-right font-semibold">Qty</th>
              <th className="py-2 pr-2 text-right font-semibold">Price</th>
              <th className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-[#f3ede3]">
                <td className="py-2.5 pr-2">{item.product_name} <span className="text-[#76695d]">({weight(item.variant_weight_grams)})</span></td>
                <td className="py-2.5 pr-2 text-right">{item.quantity}</td>
                <td className="py-2.5 pr-2 text-right">{money(Number(item.unit_price))}</td>
                <td className="py-2.5 text-right">{money(Number(item.unit_price) * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          {offers.map((offer) => (
            <div key={offer.id} className="flex justify-between text-green-800"><span>{offer.code ? `Code ${offer.code}` : offer.name}</span><span>−{money(Number(offer.amount))}</span></div>
          ))}
          {!offers.length && Number(order.discount_amount ?? 0) > 0 && <div className="flex justify-between text-green-800"><span>Discount</span><span>−{money(Number(order.discount_amount))}</span></div>}
          <div className="flex justify-between border-t border-[#eee5d8] pt-2 text-base font-semibold text-[#6b1a1a]"><span>Total</span><span>{money(Number(order.total_amount))}</span></div>
        </div>

        <footer className="mt-10 border-t border-[#eee5d8] pt-4 text-center text-xs text-[#76695d]">
          {invoice.tax_note && <p>{invoice.tax_note}</p>}
          {invoice.footer_note && <p className="mt-1">{invoice.footer_note}</p>}
        </footer>
      </article>
    </div>
  )
}
