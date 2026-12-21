'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { getCurrentUser } from './actions'
import { createCashfreeRefund, isCashfreeConfigured } from './cashfree'
import { formatOrderNumber } from './order-number'
import { getSiteConfig } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'

const db = () => createAdminSupabaseClient() as any

export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'received' | 'refunded' | 'completed'
export type ReturnItem = { order_item_id: string; product_name: string; variant_weight_grams: number; quantity: number; unit_price: number }
export type OrderReturn = {
  id: string
  order_id: string
  type: 'return' | 'exchange'
  items: ReturnItem[]
  reason: string
  status: ReturnStatus
  refund_amount: number | null
  refund_status: string | null
  restocked_at: string | null
  admin_notes: string | null
  created_at: string
  updated_at: string
}

// ============================================
// CUSTOMER
// ============================================

export async function getReturnSettings() {
  const settings = await getSiteConfig('returns')
  return { enabled: settings.enabled, allowExchange: settings.allow_exchange, windowDays: settings.window_days, policy: settings.policy }
}

export async function getMyReturns(): Promise<OrderReturn[]> {
  const user = await getCurrentUser()
  if (!user) return []
  const { data } = await db().from('order_returns').select('*').eq('user_id', user.id).order('created_at', { ascending: false })
  return (data ?? []) as OrderReturn[]
}

export async function requestReturn(input: { orderId: string; type: 'return' | 'exchange'; reason: string; items: Array<{ order_item_id: string; quantity: number }> }): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser()
  if (!user) return { ok: false, error: 'Please sign in again.' }
  const settings = await getSiteConfig('returns')
  if (!settings.enabled) return { ok: false, error: 'Returns are not available right now. Please contact us.' }
  if (input.type === 'exchange' && !settings.allow_exchange) return { ok: false, error: 'Exchanges are not available. Request a return instead.' }

  const { data: order } = await db().from('orders').select('id, order_number, user_id, status, delivered_at, updated_at, order_items(*)').eq('id', input.orderId).maybeSingle()
  if (!order || order.user_id !== user.id) return { ok: false, error: 'Order not found.' }
  if (order.status !== 'delivered') return { ok: false, error: 'You can request a return once the order is delivered.' }
  const deliveredAt = new Date(order.delivered_at ?? order.updated_at).getTime()
  if (Date.now() - deliveredAt > settings.window_days * 86_400_000) return { ok: false, error: `Returns can be requested within ${settings.window_days} days of delivery.` }

  const { data: open } = await db().from('order_returns').select('id').eq('order_id', order.id).in('status', ['requested', 'approved', 'received'])
  if (open?.length) return { ok: false, error: 'There is already an open request for this order.' }

  const reason = String(input.reason ?? '').trim().slice(0, 1000)
  if (reason.length < 3) return { ok: false, error: 'Tell us briefly what went wrong.' }

  const byId = new Map((order.order_items ?? []).map((item: any) => [item.id, item]))
  const items: ReturnItem[] = []
  for (const requested of input.items ?? []) {
    const line: any = byId.get(requested.order_item_id)
    const quantity = Math.round(Number(requested.quantity))
    if (!line || !(quantity >= 1) || quantity > line.quantity) continue
    items.push({ order_item_id: line.id, product_name: line.product_name, variant_weight_grams: line.variant_weight_grams, quantity, unit_price: Number(line.unit_price) })
  }
  if (!items.length) return { ok: false, error: 'Choose at least one item.' }

  const { error } = await db().from('order_returns').insert({ order_id: order.id, user_id: user.id, type: input.type, items, reason })
  if (error) return { ok: false, error: 'We could not send your request. Please try again.' }
  await logActivity({ id: user.id, email: user.email, role: 'customer' }, { action: 'request_return', entityType: 'return', entityId: order.id, summary: `Customer requested ${input.type === 'exchange' ? 'an exchange' : 'a return'} for order ${formatOrderNumber(order)}` })
  revalidatePath('/account')
  revalidatePath('/admin/returns')
  return { ok: true }
}

// ============================================
// ADMIN
// ============================================

export type ReturnWithOrder = OrderReturn & { order: { id: string; order_number: number; customer_name: string; customer_phone: string; customer_email: string; payment_status: string | null; payment_amount: number | null; total_amount: number } }

export async function adminListReturns(): Promise<ReturnWithOrder[]> {
  await requireAdminContext('orders')
  const { data, error } = await db()
    .from('order_returns')
    .select('*, order:orders(id, order_number, customer_name, customer_phone, customer_email, payment_status, payment_amount, total_amount)')
    .order('created_at', { ascending: false })
  if (error) throw new Error(`Could not load returns: ${error.message}`)
  return (data ?? []) as ReturnWithOrder[]
}

const NEXT: Record<ReturnStatus, ReturnStatus[]> = {
  requested: ['approved', 'rejected'],
  approved: ['received', 'rejected'],
  received: ['refunded', 'completed'],
  refunded: ['completed'],
  rejected: [],
  completed: [],
}

export async function adminUpdateReturn(id: string, input: { status: ReturnStatus; restock?: boolean; admin_notes?: string }) {
  const { actor } = await requireAdminContext('orders')
  const { data: current } = await db().from('order_returns').select('*, order:orders(order_number, id)').eq('id', id).maybeSingle()
  if (!current) throw new Error('Request not found.')
  if (!NEXT[current.status as ReturnStatus].includes(input.status)) throw new Error(`A ${current.status} request can't be marked ${input.status}.`)

  const { error } = await db().from('order_returns').update({ status: input.status, admin_notes: input.admin_notes?.trim().slice(0, 1000) || current.admin_notes, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(`Could not update: ${error.message}`)
  if (input.status === 'received' && input.restock) await db().rpc('restock_return', { p_return_id: id })

  await logActivity(actor, { action: `return_${input.status}`, entityType: 'return', entityId: id, summary: `Marked ${current.type} for order ${formatOrderNumber(current.order)} as ${input.status}${input.status === 'received' && input.restock ? ' and returned the packs to stock' : ''}` })
  revalidatePath('/admin/returns')
  revalidatePath('/account')
}

// Refund a received return. Paid online orders are refunded through
// Cashfree; others are recorded as refunded manually (e.g. UPI transfer).
export async function adminRefundReturn(id: string, amount: number): Promise<{ via: 'cashfree' | 'manual'; status: string }> {
  const { actor } = await requireAdminContext('payments')
  const { data: current } = await db().from('order_returns').select('*, order:orders(id, order_number, payment_status, payment_amount, total_amount)').eq('id', id).maybeSingle()
  if (!current) throw new Error('Request not found.')
  if (current.status !== 'received') throw new Error('Mark the return as received before refunding.')
  const value = Math.round(Number(amount) * 100) / 100
  const paid = Number(current.order.payment_amount ?? current.order.total_amount)
  if (!(value > 0) || value > paid) throw new Error(`Enter an amount up to ₹${paid}.`)

  let via: 'cashfree' | 'manual' = 'manual'
  let status = 'SUCCESS'
  if (current.order.payment_status === 'paid' && isCashfreeConfigured()) {
    const refund = await createCashfreeRefund({ orderId: current.order.id, amount: value, refundId: `ret_${id.replace(/-/g, '')}`.slice(0, 40), note: 'QMS return' })
    via = 'cashfree'
    status = String(refund.refund_status)
  }
  await db().from('order_returns').update({ status: 'refunded', refund_amount: value, refund_status: status, updated_at: new Date().toISOString() }).eq('id', id)
  await logActivity(actor, { action: 'refund', entityType: 'return', entityId: id, summary: `Refunded ₹${value} for order ${formatOrderNumber(current.order)} (${via === 'cashfree' ? `Cashfree: ${status}` : 'recorded as manual refund'})` })
  revalidatePath('/admin/returns')
  revalidatePath('/account')
  return { via, status }
}

export async function adminCountOpenReturns() {
  await requireAdminContext('orders')
  const { count } = await db().from('order_returns').select('id', { count: 'exact', head: true }).in('status', ['requested', 'approved', 'received'])
  return count ?? 0
}
