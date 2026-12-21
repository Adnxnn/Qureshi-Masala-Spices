'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { adminUpdateOrderStatus } from './admin-actions'
import { formatOrderNumber } from './order-number'
import { createAdminSupabaseClient } from './supabaseAdmin'
import type { OrderStatus, OrderWithItems } from '@/types'

const db = () => createAdminSupabaseClient() as any
const COUNTED = (status: string) => status !== 'cancelled' && status !== 'awaiting_payment'

// ============================================
// EDIT AN ORDER
// ============================================

export type OrderDetailsInput = {
  customer_name: string
  customer_phone: string
  customer_email: string
  customer_address: string
  customer_city: string
  customer_pincode: string
  notes: string
  admin_notes: string
}

export async function adminUpdateOrderDetails(orderId: string, input: OrderDetailsInput): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const { actor } = await requireAdminContext('orders')
  const errors: Record<string, string> = {}
  const text = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max)
  const payload = {
    customer_name: text(input.customer_name, 100),
    customer_phone: text(input.customer_phone, 20),
    customer_email: text(input.customer_email, 120).toLowerCase(),
    customer_address: text(input.customer_address, 400),
    customer_city: text(input.customer_city, 80),
    customer_pincode: text(input.customer_pincode, 6),
    notes: text(input.notes, 1000) || null,
    admin_notes: text(input.admin_notes, 2000) || null,
    edited_at: new Date().toISOString(),
  }
  if (payload.customer_name.length < 2) errors.customer_name = 'Enter the customer name.'
  if (payload.customer_phone.replace(/\D/g, '').length < 10) errors.customer_phone = 'Enter a valid phone number.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.customer_email)) errors.customer_email = 'Enter a valid email.'
  if (payload.customer_address.length < 5) errors.customer_address = 'Enter the delivery address.'
  if (!/^\d{6}$/.test(payload.customer_pincode)) errors.customer_pincode = 'Enter a 6-digit pincode.'
  if (Object.keys(errors).length) return { ok: false, errors }

  const { data: before } = await db().from('orders').select('order_number, id, customer_name, customer_phone, customer_email, customer_address, customer_city, customer_pincode, notes, admin_notes').eq('id', orderId).maybeSingle()
  if (!before) throw new Error('Order not found.')
  const { error } = await db().from('orders').update(payload).eq('id', orderId)
  if (error) throw new Error(`Could not save: ${error.message}`)

  const changed = Object.keys(payload).filter((key) => key !== 'edited_at' && (before as any)[key] !== (payload as any)[key])
  await logActivity(actor, {
    action: 'edit',
    entityType: 'order',
    entityId: orderId,
    summary: `Edited order ${formatOrderNumber(before)}: ${changed.join(', ') || 'no changes'}`,
    before: Object.fromEntries(changed.map((key) => [key, (before as any)[key]])),
    after: Object.fromEntries(changed.map((key) => [key, (payload as any)[key]])),
  })
  revalidatePath('/admin/orders')
  return { ok: true }
}

// Change a line's quantity (0 removes it). Only for unpaid orders that are
// not packed yet; stock and the order total are adjusted in the database.
export async function adminUpdateOrderItem(orderItemId: string, quantity: number) {
  const { actor } = await requireAdminContext('orders')
  const { data: item } = await db().from('order_items').select('order_id, product_name, variant_weight_grams, quantity').eq('id', orderItemId).maybeSingle()
  if (!item) throw new Error('That item is no longer on the order.')
  const { data: order, error } = await db().rpc('admin_update_order_item', { p_order_item_id: orderItemId, p_quantity: Math.round(quantity) })
  if (error) {
    const message = error.message
    if (message.includes('ORDER_NOT_EDITABLE')) throw new Error('Items can only be changed on unpaid orders that are not packed yet.')
    if (message.includes('INSUFFICIENT_STOCK')) throw new Error('Not enough stock for that quantity.')
    if (message.includes('LAST_ITEM')) throw new Error('This is the only item. Cancel the order instead.')
    throw new Error(`Could not change the item: ${message}`)
  }
  await logActivity(actor, {
    action: 'edit_items',
    entityType: 'order',
    entityId: item.order_id,
    summary: `Order ${formatOrderNumber(order)}: ${item.product_name} (${item.variant_weight_grams} g) ${item.quantity} → ${Math.round(quantity)}; new total ₹${order.total_amount}`,
    before: { quantity: item.quantity },
    after: { quantity: Math.round(quantity), total_amount: order.total_amount },
  })
  revalidatePath('/admin/orders')
  return { total_amount: Number(order.total_amount) }
}

export async function adminBulkUpdateStatus(orderIds: string[], status: OrderStatus, reason?: string) {
  await requireAdminContext('orders')
  const ids = Array.from(new Set(orderIds)).slice(0, 100)
  const results: Array<{ id: string; ok: boolean; error?: string; emailSent?: boolean }> = []
  for (const id of ids) {
    try {
      const result = await adminUpdateOrderStatus(id, status, { reason })
      results.push({ id, ok: true, emailSent: result.emailSent })
    } catch (error) {
      results.push({ id, ok: false, error: error instanceof Error ? error.message : 'Failed' })
    }
  }
  return results
}

// ============================================
// EXPORT & REPORTS
// ============================================

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function ordersInRange(from?: string, to?: string) {
  let query = db().from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(5000)
  if (from) query = query.gte('created_at', new Date(from).toISOString())
  if (to) query = query.lte('created_at', new Date(to).toISOString())
  const { data, error } = await query
  if (error) throw new Error(`Could not load orders: ${error.message}`)
  return (data ?? []) as OrderWithItems[]
}

export async function adminExportOrdersCsv(options: { from?: string; to?: string; ids?: string[]; includeItems?: boolean } = {}): Promise<string> {
  const { actor } = await requireAdminContext('orders')
  let orders = await ordersInRange(options.from, options.to)
  if (options.ids?.length) orders = orders.filter((order) => options.ids!.includes(order.id))

  const header = ['order_number', 'date', 'status', 'payment_status', 'customer_name', 'phone', 'email', 'address', 'city', 'pincode', 'subtotal', 'discount', 'offers', 'total', 'notes']
  const itemHeader = ['product', 'pack_grams', 'quantity', 'unit_price', 'line_total']
  const lines = [(options.includeItems ? [...header, ...itemHeader] : header).join(',')]
  for (const order of orders) {
    const base = [
      formatOrderNumber(order), new Date(order.created_at).toISOString(), order.status, order.payment_status ?? '', order.customer_name, order.customer_phone, order.customer_email,
      order.customer_address, order.customer_city, order.customer_pincode, order.subtotal_amount ?? '', order.discount_amount ?? 0,
      (order.applied_promotions ?? []).map((offer) => offer.code ?? offer.name).join(' | '), order.total_amount, order.notes ?? '',
    ]
    if (options.includeItems) {
      for (const item of order.order_items ?? []) {
        lines.push([...base, item.product_name, item.variant_weight_grams, item.quantity, item.unit_price, Number(item.unit_price) * item.quantity].map(csvCell).join(','))
      }
    } else {
      lines.push(base.map(csvCell).join(','))
    }
  }
  await logActivity(actor, { action: 'export', entityType: 'order', summary: `Exported ${orders.length} orders to CSV` })
  return '\uFEFF' + lines.join('\r\n')
}

export type OrderReport = {
  orders: number
  revenue: number
  averageOrder: number
  discounts: number
  packsSold: number
  cancelled: number
  awaitingPayment: number
  byDay: Array<{ day: string; revenue: number; orders: number }>
  byStatus: Array<{ status: string; count: number }>
  topProducts: Array<{ name: string; packs: number; revenue: number }>
  offers: Array<{ name: string; uses: number; saved: number }>
}

// Revenue counts every order except cancelled and unpaid ones.
export async function adminGetOrderReport(from?: string, to?: string): Promise<OrderReport> {
  await requireAdminContext('orders')
  const orders = await ordersInRange(from, to)
  const counted = orders.filter((order) => COUNTED(order.status))
  const revenue = counted.reduce((sum, order) => sum + Number(order.total_amount), 0)

  const days = new Map<string, { revenue: number; orders: number }>()
  const products = new Map<string, { packs: number; revenue: number }>()
  const offers = new Map<string, { uses: number; saved: number }>()
  for (const order of counted) {
    const day = new Date(order.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    const entry = days.get(day) ?? { revenue: 0, orders: 0 }
    days.set(day, { revenue: entry.revenue + Number(order.total_amount), orders: entry.orders + 1 })
    for (const item of order.order_items ?? []) {
      const current = products.get(item.product_name) ?? { packs: 0, revenue: 0 }
      products.set(item.product_name, { packs: current.packs + item.quantity, revenue: current.revenue + Number(item.unit_price) * item.quantity })
    }
    for (const offer of order.applied_promotions ?? []) {
      const key = offer.code ? `${offer.name} (${offer.code})` : offer.name
      const current = offers.get(key) ?? { uses: 0, saved: 0 }
      offers.set(key, { uses: current.uses + 1, saved: current.saved + Number(offer.amount) })
    }
  }

  const statusCounts = new Map<string, number>()
  for (const order of orders) statusCounts.set(order.status, (statusCounts.get(order.status) ?? 0) + 1)
  const round = (value: number) => Math.round(value * 100) / 100

  return {
    orders: counted.length,
    revenue: round(revenue),
    averageOrder: counted.length ? round(revenue / counted.length) : 0,
    discounts: round(counted.reduce((sum, order) => sum + Number(order.discount_amount ?? 0), 0)),
    packsSold: counted.reduce((sum, order) => sum + (order.order_items ?? []).reduce((total, item) => total + item.quantity, 0), 0),
    cancelled: orders.filter((order) => order.status === 'cancelled').length,
    awaitingPayment: orders.filter((order) => order.status === 'awaiting_payment').length,
    byDay: Array.from(days.entries()).map(([day, value]) => ({ day, revenue: round(value.revenue), orders: value.orders })).sort((a, b) => a.day.localeCompare(b.day)),
    byStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    topProducts: Array.from(products.entries()).map(([name, value]) => ({ name, packs: value.packs, revenue: round(value.revenue) })).sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    offers: Array.from(offers.entries()).map(([name, value]) => ({ name, uses: value.uses, saved: round(value.saved) })).sort((a, b) => b.saved - a.saved),
  }
}
