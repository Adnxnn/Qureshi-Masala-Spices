import 'server-only'

import { getCashfreeOrder, getCashfreePayments } from './cashfree'
import { sendOrderEmails, sendOrderStatusEmail } from './order-emails'
import { getSiteConfig } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { sendNewOrderWhatsAppAlert } from './whatsapp-server'
import type { OrderStatus, OrderWithItems, PaymentStatus, PlaceOrderPayload } from '@/types'

export const PAYMENT_WINDOW_MINUTES = 30

export type PaymentSyncResult = {
  orderStatus: OrderStatus
  paymentStatus: PaymentStatus
}

// Rebuild the checkout payload from the stored order so the new-order
// WhatsApp alert and emails can be sent after payment, not at checkout.
export function payloadFromOrder(order: OrderWithItems): PlaceOrderPayload {
  return {
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    customer_email: order.customer_email,
    customer_address: order.customer_address,
    customer_city: order.customer_city,
    customer_pincode: order.customer_pincode,
    notes: order.notes,
    items: (order.order_items ?? []).map((item) => ({
      product: { id: item.product_id, name: item.product_name } as PlaceOrderPayload['items'][number]['product'],
      variant: { weight_grams: item.variant_weight_grams, price: Number(item.unit_price), original_price: Number(item.unit_price) },
      quantity: item.quantity,
    })),
  }
}

export async function sendNewOrderNotifications(order: OrderWithItems) {
  const { order_items: _items, ...orderRow } = order
  const formData = payloadFromOrder(order)
  const results = await Promise.allSettled([
    sendNewOrderWhatsAppAlert({ order: orderRow as any, formData }),
    sendOrderEmails({ order: orderRow as any, formData }),
  ])
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('[payments] new-order notification failed:', result.reason)
    }
  }
}

async function loadOrder(orderId: string) {
  const supabase = createAdminSupabaseClient()
  const { data, error } = await (supabase as any)
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', orderId)
    .maybeSingle()
  if (error) throw new Error(`Order lookup failed: ${error.message}`)
  return data as OrderWithItems | null
}

// Ask Cashfree for the real state of the order and update ours to match.
// Safe to call many times (webhook, return page, admin) — the paid
// transition and its notifications happen only once.
export async function syncOrderPayment(orderId: string): Promise<PaymentSyncResult | null> {
  const order = await loadOrder(orderId)
  if (!order) return null

  const current = {
    orderStatus: order.status,
    paymentStatus: (order.payment_status ?? 'not_required') as PaymentStatus,
  }

  if (!['awaiting', 'failed', 'expired'].includes(current.paymentStatus)) {
    return current
  }

  const cfOrder = await getCashfreeOrder(order.id)
  const supabase = createAdminSupabaseClient()

  if (cfOrder.order_status === 'PAID') {
    const payments = await getCashfreePayments(order.id)
    const success = payments.find((payment) => payment.payment_status === 'SUCCESS')
    const paidAmount = Number(success?.payment_amount ?? cfOrder.order_amount)

    if (Math.abs(paidAmount - Number(order.total_amount)) > 0.01) {
      console.error(`[payments] amount mismatch for ${order.id}: paid ${paidAmount}, expected ${order.total_amount}`)
      return current
    }

    const wasAwaiting = order.status === 'awaiting_payment'
    const flow = await getSiteConfig('order_flow')
    const confirmStage = flow.steps.find((step) => step.id === 'confirmed')
    const autoConfirm = flow.auto_confirm_paid && confirmStage?.enabled !== false
    const { data: updated, error } = await (supabase as any)
      .from('orders')
      .update({
        status: wasAwaiting ? (autoConfirm ? 'confirmed' : 'pending') : order.status,
        payment_status: 'paid',
        payment_provider: 'cashfree',
        cf_payment_id: success ? String(success.cf_payment_id) : null,
        payment_amount: paidAmount,
        paid_at: success?.payment_time ?? new Date().toISOString(),
        payment_session_id: null,
      })
      .eq('id', order.id)
      .in('payment_status', ['awaiting', 'failed', 'expired'])
      .select('*, order_items(*)')
      .maybeSingle()

    if (error) throw new Error(`Could not mark order paid: ${error.message}`)

    if (updated && wasAwaiting) {
      await sendNewOrderNotifications(updated as OrderWithItems)
      if (autoConfirm && confirmStage?.send_email !== false) {
        const { order_items, ...row } = updated as OrderWithItems
        await sendOrderStatusEmail({ order: row as any, items: order_items ?? [], status: 'confirmed', stage: confirmStage }).catch((error) => console.error('[payments] confirmation email failed:', error))
      }
    } else if (updated) {
      // Paid after the order had already expired and been cancelled.
      // Stock was returned, so the admin must refund it.
      console.error(`[payments] late payment on cancelled order ${order.id}; refund required`)
    }

    const final = (updated ?? order) as OrderWithItems
    return { orderStatus: final.status, paymentStatus: (final.payment_status ?? 'paid') as PaymentStatus }
  }

  if (cfOrder.order_status === 'EXPIRED' || cfOrder.order_status === 'TERMINATED') {
    if (order.status === 'awaiting_payment') {
      await (supabase as any).rpc('release_unpaid_order', { p_order_id: order.id, p_payment_status: 'expired' })
      return { orderStatus: 'cancelled', paymentStatus: 'expired' }
    }
    return current
  }

  // Still ACTIVE: the customer can retry. Record a failed attempt so the
  // return page can say so.
  const payments = await getCashfreePayments(order.id).catch(() => [])
  const latest = [...payments].sort((a, b) => String(b.payment_time ?? '').localeCompare(String(a.payment_time ?? '')))[0]
  if (latest && ['FAILED', 'USER_DROPPED', 'CANCELLED'].includes(latest.payment_status) && current.paymentStatus === 'awaiting') {
    await (supabase as any)
      .from('orders')
      .update({ payment_status: 'failed' })
      .eq('id', order.id)
      .eq('payment_status', 'awaiting')
    return { orderStatus: order.status, paymentStatus: 'failed' }
  }

  return current
}
