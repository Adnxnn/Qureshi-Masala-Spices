import 'server-only'
import type { AdminActor } from './activity'
import { formatOrderNumber } from './order-number'
import { changeOrderStatus, OrderStatusError } from './order-status'
import { getSiteConfig } from './site-config-server'
import { isCommandListRequest, isOwnerCommand } from './whatsapp-inbox'
import { createAdminSupabaseClient } from './supabaseAdmin'
import type { OrderStatus } from '@/types'

// What the shop owner can do from WhatsApp:
// - press Confirm / Reject on a new-order alert
// - type a command, e.g. "packed 1034", "1034 shipped", "status 1034", "orders", "commands"

export const WHATSAPP_ACTOR: AdminActor = { id: '', email: 'WhatsApp (owner number)', role: 'owner' }

const STATUS_WORDS: Array<[RegExp, OrderStatus]> = [
  [/^(confirm|confirmed|ok|accept|accepted|yes)$/, 'confirmed'],
  [/^(pack|packed|packing)$/, 'packed'],
  [/^(ship|shipped|sent|dispatch|dispatched)$/, 'shipped'],
  [/^(transit|in_transit|intransit|onway|ontheway|out)$/, 'in_transit'],
  [/^(deliver|delivered|done|received)$/, 'delivered'],
  [/^(cancel|cancelled|canceled|reject|rejected|no)$/, 'cancelled'],
]

const money = (value: number | string) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const label = (status: string) => status.replace('_', ' ')

function statusFromWord(word: string): OrderStatus | null {
  const clean = word.toLowerCase().replace(/[^a-z_]/g, '')
  return STATUS_WORDS.find(([pattern]) => pattern.test(clean))?.[1] ?? null
}

export const HELP_TEXT = [
  'QMS shop commands:',
  '• confirm 1034 – confirm order QMS-1034',
  '• packed 1034',
  '• shipped 1034',
  '• delivered 1034',
  '• cancel 1034 out of stock – cancel (the words after the number are the reason)',
  '• status 1034 – see an order',
  '• orders – list orders waiting for you',
  'Each change updates the website and emails the customer (if that email is switched on in Order Settings).',
].join('\n')

async function findOrderByNumber(orderNumber: number) {
  const { data } = await (createAdminSupabaseClient() as any)
    .from('orders')
    .select('id, order_number, status, customer_name, customer_phone, customer_city, total_amount, created_at, order_items(product_name, variant_weight_grams, quantity)')
    .eq('order_number', orderNumber)
    .maybeSingle()
  return data
}

export function describeChange(result: Awaited<ReturnType<typeof changeOrderStatus>>) {
  const number = formatOrderNumber(result.order)
  if (result.unchanged) return `${number} is already ${result.stageLabel}. Nothing changed.`
  const email = result.emailSent ? 'Customer emailed ✉️' : result.emailAttempted ? 'The customer email could not be sent, please check.' : 'No email for this step (switched off in Order Settings).'
  const stock = result.status === 'cancelled' ? '\nStock has been put back.' : ''
  return `✅ ${number} is now ${result.stageLabel}.\n${email}${stock}\nThe website is updated.`
}

export async function applyOrderButton(orderId: string, action: 'confirm' | 'reject') {
  try {
    const result = await changeOrderStatus({
      orderId,
      status: action === 'confirm' ? 'confirmed' : 'cancelled',
      actor: WHATSAPP_ACTOR,
      reason: action === 'reject' ? 'Rejected from WhatsApp' : undefined,
      onlyFrom: ['pending'],
    })
    return describeChange(result)
  } catch (error) {
    return `⚠️ ${error instanceof OrderStatusError ? error.message : 'Something went wrong. Please update the order in the Admin Panel.'}`
  }
}

export async function runTextCommand(text: string): Promise<string | null> {
  const words = text.trim().replace(/\s+/g, ' ').split(' ')
  // Only clear commands are handled here. Everything else (greetings, the order
  // text a customer sends, questions) returns null and gets the customer reply.
  if (!isOwnerCommand(text)) return null
  if (isCommandListRequest(text)) return HELP_TEXT
  if (['orders', 'pending'].includes((words[0] ?? '').toLowerCase()) && words.length === 1) {
    const { data } = await (createAdminSupabaseClient() as any)
      .from('orders')
      .select('order_number, status, customer_name, total_amount')
      .in('status', ['pending', 'confirmed', 'packed'])
      .order('created_at', { ascending: true })
      .limit(15)
    if (!data?.length) return 'No orders are waiting. 🎉'
    return ['Orders waiting for you:', ...data.map((order: any) => `• ${formatOrderNumber(order)} – ${label(order.status)} – ${order.customer_name} – ${money(order.total_amount)}`), '', 'Reply e.g. "packed 1034".'].join('\n')
  }

  // Find the order number and the action word in either order.
  const numberIndex = words.findIndex((word) => /^(qms-?|#)?\d{3,10}$/i.test(word))
  if (numberIndex < 0) return null
  const orderNumber = Number(words[numberIndex].replace(/\D/g, ''))
  const others = words.filter((_, index) => index !== numberIndex)
  const actionWord = numberIndex === 0 ? others[0] ?? 'status' : words[0]
  const reasonWords = numberIndex === 0 ? others.slice(1) : words.slice(numberIndex + 1)

  const order = await findOrderByNumber(orderNumber)
  if (!order) return `I can't find order ${orderNumber}. Check the number and try again.`

  if (/^(status|show|see|check|info|details)$/i.test(actionWord ?? '')) {
    const items = (order.order_items ?? []).map((item: any) => `${item.product_name} ${item.variant_weight_grams >= 1000 ? item.variant_weight_grams / 1000 + ' kg' : item.variant_weight_grams + ' g'} × ${item.quantity}`).join(', ')
    return `${formatOrderNumber(order)} – ${label(order.status)}\n${order.customer_name}, ${order.customer_city}\n${items}\nTotal ${money(order.total_amount)}`
  }

  const status = statusFromWord(actionWord ?? '')
  if (!status) return `I didn't understand "${actionWord}". Send "commands" to see what I can do.`

  const flow = await getSiteConfig('order_flow')
  const stage = flow.steps.find((step) => step.id === status)
  if (stage && !stage.enabled) return `The "${stage.label}" step is switched off in Order Settings.`

  try {
    const result = await changeOrderStatus({
      orderId: order.id,
      status,
      actor: WHATSAPP_ACTOR,
      reason: status === 'cancelled' ? reasonWords.join(' ').slice(0, 200) || 'Cancelled from WhatsApp' : undefined,
    })
    return describeChange(result)
  } catch (error) {
    return `⚠️ ${error instanceof OrderStatusError ? error.message : 'Something went wrong. Please update the order in the Admin Panel.'}`
  }
}
