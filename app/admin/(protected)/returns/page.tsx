'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Loader2 } from 'lucide-react'
import { adminListReturns, adminRefundReturn, adminUpdateReturn, type ReturnStatus, type ReturnWithOrder } from '@/lib/return-actions'
import { formatOrderNumber } from '@/lib/order-number'

const STATUS: Record<ReturnStatus, { label: string; className: string }> = {
  requested: { label: 'New request', className: 'bg-amber-500/15 text-amber-300' },
  approved: { label: 'Approved', className: 'bg-blue-500/15 text-blue-300' },
  rejected: { label: 'Said no', className: 'bg-white/5 text-white/45' },
  received: { label: 'Item received', className: 'bg-cyan-500/15 text-cyan-300' },
  refunded: { label: 'Money sent back', className: 'bg-green-500/15 text-green-300' },
  completed: { label: 'Completed', className: 'bg-green-500/15 text-green-300' },
}

const weight = (grams: number) => (grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`)

export default function ReturnsPage() {
  const [rows, setRows] = useState<ReturnWithOrder[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [showClosed, setShowClosed] = useState(false)

  const load = useCallback(async () => setRows(await adminListReturns()), [])
  useEffect(() => {
    load().catch((error) => { toast.error(error instanceof Error ? error.message : 'Could not load the returns. Please refresh the page.'); setRows([]) })
  }, [load])

  async function update(row: ReturnWithOrder, status: ReturnStatus) {
    let restock = false
    let notes: string | undefined
    if (status === 'received') restock = window.confirm('Put the returned packs back into your stock?\n\nOK = yes, add them back · Cancel = no (for example, if they are damaged)')
    if (status === 'rejected') {
      const answer = window.prompt('Why are you saying no? (only your team sees this)', '')
      if (answer === null) return
      notes = answer
    }
    setBusy(row.id)
    try {
      await adminUpdateReturn(row.id, { status, restock, admin_notes: notes })
      toast.success(`Done. Marked as: ${STATUS[status].label.toLowerCase()}.`)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  async function refund(row: ReturnWithOrder) {
    const suggested = row.items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)
    const online = row.order.payment_status === 'paid'
    const answer = window.prompt(`How much money to send back for ${formatOrderNumber(row.order)} (₹)?\n\n${online ? 'This order was paid online, so the money goes back through Cashfree.' : 'This order was not paid online. Send the money to the customer yourself (for example by UPI), then write it down here.'}`, String(suggested))
    if (answer === null) return
    setBusy(row.id)
    try {
      const result = await adminRefundReturn(row.id, Number(answer))
      toast.success(result.via === 'cashfree' ? `Money sent back through Cashfree (${result.status.toLowerCase()}).` : 'Saved. The refund is written down.')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The refund did not work. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const visible = (rows ?? []).filter((row) => showClosed || !['rejected', 'completed'].includes(row.status))

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title">Returns</h1>
          <p className="mt-2 text-sm text-white/50">Customers ask here to send things back or swap them. You can turn this on or off in <Link href="/admin/order-settings#returns" className="text-gold hover:underline">Order Settings</Link>.</p>
        </div>
        <label className="flex items-center gap-2 min-h-11 text-sm text-white/55"><input type="checkbox" checked={showClosed} onChange={(event) => setShowClosed(event.target.checked)} /> Also show finished requests</label>
      </div>

      <section className="rounded-[2px] border border-white/10 bg-dark">
        {!rows ? <p className="p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p> : visible.length === 0 ? <p className="p-8 text-center text-sm text-white/40">No requests waiting right now.</p> : (
          <ul className="divide-y divide-white/5">
            {visible.map((row) => (
              <li key={row.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/orders?q=${row.order.order_number}`} className="font-mono text-sm text-gold hover:underline">{formatOrderNumber(row.order)}</Link>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS[row.status].className}`}>{STATUS[row.status].label}</span>
                  <span className="text-xs uppercase tracking-wider text-white/50">{row.type}</span>
                  <span className="text-xs text-white/40">{new Date(row.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </div>
                <p className="text-sm text-white/85">{row.order.customer_name} · <a href={`tel:${row.order.customer_phone}`} className="hover:text-gold">{row.order.customer_phone}</a> · <a href={`mailto:${row.order.customer_email}`} className="hover:text-gold">{row.order.customer_email}</a></p>
                <ul className="text-sm text-white/65">{row.items.map((item) => <li key={item.order_item_id}>{item.quantity} × {item.product_name} ({weight(item.variant_weight_grams)}) · ₹{item.unit_price}</li>)}</ul>
                <p className="rounded-[2px] border border-white/5 bg-black/30 px-3 py-2 text-sm italic text-white/70">“{row.reason}”</p>
                {row.admin_notes && <p className="text-xs text-white/50">Private note: {row.admin_notes}</p>}
                {row.refund_amount !== null && <p className="text-xs text-green-300/80">Money sent back: ₹{row.refund_amount}{row.refund_status ? ` (${row.refund_status})` : ''}</p>}
                {row.restocked_at && <p className="text-xs text-white/45">The packs were added back to your stock.</p>}
                <div className="flex flex-wrap gap-2">
                  {row.status === 'requested' && <>
                    <button type="button" disabled={busy !== null} onClick={() => void update(row, 'approved')} className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-black disabled:opacity-50">Say yes (approve)</button>
                    <button type="button" disabled={busy !== null} onClick={() => void update(row, 'rejected')} className="min-h-11 rounded-xl border border-red-400/30 px-5 text-sm font-semibold text-red-300 disabled:opacity-50">Say no (reject this request)</button>
                  </>}
                  {row.status === 'approved' && <button type="button" disabled={busy !== null} onClick={() => void update(row, 'received')} className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-black disabled:opacity-50">We got the item back</button>}
                  {row.status === 'received' && <>
                    {row.type === 'return' && <button type="button" disabled={busy !== null} onClick={() => void refund(row)} className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-black disabled:opacity-50">Send money back</button>}
                    <button type="button" disabled={busy !== null} onClick={() => void update(row, 'completed')} className="min-h-11 rounded-xl border border-white/15 px-5 text-sm text-white/80 disabled:opacity-50">{row.type === 'exchange' ? 'New item sent. Finish this request' : 'Finish without sending money back'}</button>
                  </>}
                  {row.status === 'refunded' && <button type="button" disabled={busy !== null} onClick={() => void update(row, 'completed')} className="min-h-11 rounded-xl border border-white/15 px-5 text-sm text-white/80 disabled:opacity-50">Finish this request</button>}
                  {busy === row.id && <Loader2 size={16} className="animate-spin text-gold" />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
