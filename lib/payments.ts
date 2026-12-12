import 'server-only'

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

// The owner checked their bank / UPI app and the money arrived: mark the
// order paid. Safe to call twice; the paid transition and its notifications
// happen only once.
export async function confirmUpiPayment(orderId: string): Promise<PaymentSyncResult | null> {
  const order = await loadOrder(orderId)
  if (!order) return null

  const current = {
    orderStatus: order.status,
    paymentStatus: (order.payment_status ?? 'not_required') as PaymentStatus,
  }
  if (order.status !== 'awaiting_payment' || !['awaiting', 'verifying', 'failed'].includes(current.paymentStatus)) {
    return current
  }

  const flow = await getSiteConfig('order_flow')
  const confirmStage = flow.steps.find((step) => step.id === 'confirmed')
  const autoConfirm = flow.auto_confirm_paid && confirmStage?.enabled !== false

  const { data: updated, error } = await (createAdminSupabaseClient() as any)
    .from('orders')
    .update({
      status: autoConfirm ? 'confirmed' : 'pending',
      payment_status: 'paid',
      payment_provider: 'upi',
      payment_amount: Number(order.total_amount),
      paid_at: new Date().toISOString(),
      payment_session_id: null,
    })
    .eq('id', order.id)
    .eq('status', 'awaiting_payment')
    .in('payment_status', ['awaiting', 'verifying', 'failed'])
    .select('*, order_items(*)')
    .maybeSingle()

  if (error) throw new Error(`Could not mark order paid: ${error.message}`)
  if (!updated) return current

  await sendNewOrderNotifications(updated as OrderWithItems)
  if (autoConfirm && confirmStage?.send_email !== false) {
    const { order_items, ...row } = updated as OrderWithItems
    await sendOrderStatusEmail({ order: row as any, items: order_items ?? [], status: 'confirmed', stage: confirmStage }).catch((error) => console.error('[payments] confirmation email failed:', error))
  }
  return { orderStatus: updated.status, paymentStatus: 'paid' }
}

// The owner could not find the money. The order stays held until its
// payment window closes, so the customer can correct the UTR and retry.
export async function rejectUpiPayment(orderId: string): Promise<boolean> {
  const { data, error } = await (createAdminSupabaseClient() as any)
    .from('orders')
    .update({ payment_status: 'failed', payment_reference: null })
    .eq('id', orderId)
    .eq('status', 'awaiting_payment')
    .eq('payment_status', 'verifying')
    .select('id')
    .maybeSingle()
  if (error) throw new Error(`Could not update the order: ${error.message}`)
  return Boolean(data)
}