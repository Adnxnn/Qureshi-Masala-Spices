import 'server-only'
import { revalidatePath } from './revalidate'
import { logActivity, type AdminActor } from './activity'
import { formatOrderNumber } from './order-number'
import { isEmailableStatus, sendOrderStatusEmail } from './order-emails'
import { getSiteConfig } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'
import type { OrderStatus, OrderWithItems } from '@/types'

// One place that changes an order's status, used by the Admin Panel and by
// WhatsApp replies, so both always: follow Order Settings, return stock on
// cancel, email the customer and write the history log.

export const ORDER_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'packed', 'shipped', 'in_transit', 'delivered', 'cancelled']

export class OrderStatusError extends Error {}

export type OrderStatusChange = {
  order: OrderWithItems
  previousStatus: OrderStatus
  status: OrderStatus
  stageLabel: string
  emailSent: boolean
  emailAttempted: boolean
  unchanged: boolean
}

export async function changeOrderStatus(input: {
  orderId: string
  status: OrderStatus
  actor: AdminActor
  reason?: string
  // Only change the order if it is currently in one of these states.
  onlyFrom?: OrderStatus[]
}): Promise<OrderStatusChange> {
  const { orderId, status: newStatus, actor, reason } = input
  if (!ORDER_STATUSES.includes(newStatus)) throw new OrderStatusError('Invalid order status.')

  const db = createAdminSupabaseClient() as any
  const flow = await getSiteConfig('order_flow')
  const stage = flow.steps.find((step) => step.id === newStatus)
  const stageLabel = stage?.label ?? newStatus.replace('_', ' ')
  if (stage && !stage.enabled) throw new OrderStatusError(`The “${stage.label}” stage is switched off in Order Settings.`)

  const { data: current } = await db.from('orders').select('*, order_items(*)').eq('id', orderId).maybeSingle()
  if (!current) throw new OrderStatusError('Order not found.')
  const previousStatus = current.status as OrderStatus
  if (previousStatus === newStatus) {
    return { order: current, previousStatus, status: newStatus, stageLabel, emailSent: false, emailAttempted: false, unchanged: true }
  }
  if (input.onlyFrom && !input.onlyFrom.includes(previousStatus)) {
    throw new OrderStatusError(`This order is already ${previousStatus.replace('_', ' ')}.`)
  }
  if (previousStatus === 'awaiting_payment') throw new OrderStatusError('This order is still waiting for payment.')
  if (previousStatus === 'cancelled') throw new OrderStatusError('Cancelled orders can’t be reopened, because their stock was already returned.')

  let order: OrderWithItems
  if (newStatus === 'cancelled') {
    // Cancelling returns the stock and offer uses (once).
    const { error } = await db.rpc('admin_cancel_order', { p_order_id: orderId, p_reason: reason ?? null })
    if (error) {
      throw new OrderStatusError(error.message.includes('ORDER_ALREADY_SHIPPED') ? 'This order has already shipped. Create a return instead of cancelling.' : `Unable to cancel: ${error.message}`)
    }
    const { data } = await db.from('orders').select('*, order_items(*)').eq('id', orderId).single()
    order = data ?? current
  } else {
    const { data, error } = await db
      .from('orders')
      .update(newStatus === 'delivered' ? { status: newStatus, delivered_at: new Date().toISOString() } : { status: newStatus })
      .eq('id', orderId)
      .eq('status', previousStatus)
      .select('*, order_items(*)')
      .maybeSingle()
    if (error) throw new OrderStatusError(`Unable to update order status: ${error.message}`)
    if (!data) throw new OrderStatusError('The order changed at the same moment. Please try again.')
    order = data
  }

  revalidatePath('/admin/orders')
  revalidatePath('/admin')
  revalidatePath('/account')

  await logActivity(actor, {
    action: 'update_status',
    entityType: 'order',
    entityId: orderId,
    summary: `Marked order ${formatOrderNumber(order)} as ${stageLabel}${newStatus === 'cancelled' && reason ? ` (reason: ${reason})` : ''}${newStatus === 'cancelled' ? '; stock returned' : ''}`,
    before: { status: previousStatus },
    after: { status: newStatus },
  })

  // The status change is already saved; a failed email must not undo it.
  let emailSent = false
  const emailAttempted = isEmailableStatus(newStatus) && stage?.send_email !== false
  if (isEmailableStatus(newStatus) && emailAttempted) {
    try {
      const { order_items, ...orderRow } = order as any
      emailSent = await sendOrderStatusEmail({
        order: orderRow,
        items: order_items ?? [],
        status: newStatus,
        stage: stage ? { label: stage.label, email_message: stage.email_message } : undefined,
      })
    } catch (emailError) {
      console.error('[changeOrderStatus] status email failed:', emailError)
    }
  }

  return { order, previousStatus, status: newStatus, stageLabel, emailSent, emailAttempted, unchanged: false }
}
