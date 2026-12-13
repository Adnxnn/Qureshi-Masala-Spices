import 'server-only'

import type { Database, OrderItem, OrderStatus, PlaceOrderPayload } from '@/types'
import { formatWeight } from './product-utils'
import { formatOrderNumber } from './order-number'
import { GOOGLE_REVIEW_URL } from './google-reviews'
import {
  addressBlock, button, emailImage, emailLayout, escapeHtml, eyebrow, heading, infoBox, itemsTable, money, paragraph,
  progress, sectionTitle, siteUrl, totalsTable, type EmailLine,
} from './email-layout'

type OrderEmailInput = {
  order: Database['public']['Tables']['orders']['Row']
  formData: PlaceOrderPayload
}

type ResendEmail = {
  from: string
  to: string[]
  reply_to: string
  subject: string
  html: string
  text: string
}

const RESEND_EMAILS_URL = 'https://api.resend.com/emails'

// "QMS-1042" (or the short id for very old orders).
function shortOrderId(order: { id: string; order_number?: number | string | null }) {
  return formatOrderNumber(order).replace(/^#/, '')
}

function orderDate(value?: string | null) {
  const date = value ? new Date(value) : new Date()
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(Number.isNaN(date.getTime()) ? new Date() : date)
}

function deliveryAddress(formData: PlaceOrderPayload) {
  return [formData.customer_address, formData.customer_city, formData.customer_pincode].filter(Boolean).join(', ')
}

// Combos arrive named "Combo name: Pack A + Pack B + ..."; show the packs underneath.
function splitCombo(name: string, grams: number) {
  if (grams !== 1 || !name.includes(': ')) return { name, note: undefined }
  const [title, ...rest] = name.split(': ')
  return { name: title, note: `Inside: ${rest.join(': ').split(' + ').join(', ')}` }
}

function packDetail(grams: number, quantity: number) {
  return `${grams === 1 ? 'Combo of 4 packs' : formatWeight(grams)} × ${quantity}`
}

function cartLines(formData: PlaceOrderPayload): EmailLine[] {
  return formData.items.map((item) => {
    const { name, note } = splitCombo(item.product.name, item.variant.weight_grams)
    return {
      name,
      note,
      detail: packDetail(item.variant.weight_grams, item.quantity),
      amount: money(item.variant.price * item.quantity),
      image: emailImage(item.product.image_url),
    }
  })
}

// Order items from the database. The ₹0 lines for packs inside a combo are
// folded into their combo line.
function storedLines(items: OrderItem[]): EmailLine[] {
  const inside = new Map<string, string[]>()
  const main: OrderItem[] = []
  for (const item of items) {
    const match = Number(item.unit_price) === 0 ? item.product_name.match(/^(.*) \(in (.+)\)$/) : null
    if (match) inside.set(match[2], [...(inside.get(match[2]) ?? []), match[1]])
    else main.push(item)
  }
  return main.map((item) => {
    const packs = inside.get(item.product_name)
    return {
      name: item.product_name,
      note: packs?.length ? `Inside: ${packs.join(', ')}` : undefined,
      detail: packDetail(item.variant_weight_grams, item.quantity),
      amount: money(Number(item.unit_price) * Number(item.quantity)),
    }
  })
}

function linesText(lines: EmailLine[]) {
  return lines.map((line) => `- ${line.name} (${line.detail}): ${line.amount}${line.note ? `\n  ${line.note}` : ''}`).join('\n')
}

function totals(subtotal: number, total: number) {
  const discount = Math.max(0, Math.round((subtotal - total) * 100) / 100)
  const rows: Array<[string, string]> = discount > 0 ? [['Items', money(subtotal)], ['Discount', `- ${money(discount)}`]] : []
  return totalsTable(rows, ['Total', money(total)])
}

const helpNote = 'Questions about your order? Just reply to this email and we will help you.'

function customerEmail({ order, formData }: OrderEmailInput) {
  const url = siteUrl()
  const orderLabel = shortOrderId(order)
  const lines = cartLines(formData)
  const subtotal = formData.items.reduce((sum, item) => sum + item.variant.price * item.quantity, 0)
  const firstName = formData.customer_name.trim().split(/\s+/)[0] || formData.customer_name
  const paid = order.payment_status === 'paid'
  const body = `
    ${eyebrow('Order received')}
    ${heading(`Thank you, ${escapeHtml(firstName)}!`)}
    ${paragraph(`We have received your order and our team will confirm it shortly. We will keep you posted by email at every step.`)}
    ${infoBox([['Order', orderLabel], ['Date', orderDate(order.created_at)], ['Payment', paid ? 'Paid online' : 'Confirmed by our team']])}
    ${progress(['Received', 'Confirmed', 'Packed', 'Shipped', 'Delivered'], 0)}
    ${sectionTitle('Your order')}
    ${itemsTable(lines)}
    ${totals(subtotal, Number(order.total_amount))}
    ${addressBlock('Delivering to', [formData.customer_name, deliveryAddress(formData), formData.customer_phone])}
    ${button('View my order', `${url}/account`)}`
  return {
    subject: `Order ${orderLabel} received. Thank you for choosing QMS!`,
    html: emailLayout({ preheader: `We have received order ${orderLabel} (${money(order.total_amount)}). We will confirm it shortly.`, body, footerNote: helpNote }),
    text: `QMS - Taste the Tradition\n\nThank you, ${firstName}!\nWe have received order ${orderLabel} and will confirm it shortly.\n\n${linesText(lines)}\n\nTotal: ${money(order.total_amount)}\nDelivering to: ${deliveryAddress(formData)}\nPhone: ${formData.customer_phone}\n\nView your order: ${url}/account\n\n${helpNote}`,
  }
}

function adminEmail({ order, formData }: OrderEmailInput) {
  const url = siteUrl()
  const orderLabel = shortOrderId(order)
  const lines = cartLines(formData)
  const subtotal = formData.items.reduce((sum, item) => sum + item.variant.price * item.quantity, 0)
  const notes = formData.notes?.trim() || 'None'
  const adminUrl = `${url}/admin/orders`
  const phone = formData.customer_phone.replace(/\D/g, '')
  const body = `
    ${eyebrow('New website order')}
    ${heading(`${escapeHtml(orderLabel)} · ${escapeHtml(money(order.total_amount))}`)}
    ${paragraph(`<strong style="color:#1f1a14;">${escapeHtml(formData.customer_name)}</strong> placed a new order. Please confirm it from the admin panel or WhatsApp.`)}
    ${infoBox([['Order', orderLabel], ['Date', orderDate(order.created_at)], ['Items', String(formData.items.reduce((sum, item) => sum + item.quantity, 0))]])}
    ${itemsTable(lines)}
    ${totals(subtotal, Number(order.total_amount))}
    ${addressBlock('Customer', [formData.customer_name, formData.customer_phone, formData.customer_email])}
    ${addressBlock('Delivery address', [deliveryAddress(formData)])}
    ${addressBlock('Customer notes', [notes])}
    ${button('Open this order', adminUrl)}
    ${phone ? `<div style="height:12px;line-height:12px;">&nbsp;</div>${button('WhatsApp the customer', `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}`, 'quiet')}` : ''}`
  return {
    subject: `New order ${orderLabel}: ${formData.customer_name} (${money(order.total_amount)})`,
    html: emailLayout({ preheader: `${formData.customer_name} ordered ${lines.length} item(s) for ${money(order.total_amount)}.`, body }),
    text: `New QMS order ${orderLabel}\n\nCustomer: ${formData.customer_name}\nPhone: ${formData.customer_phone}\nEmail: ${formData.customer_email}\nDelivery: ${deliveryAddress(formData)}\nNotes: ${notes}\n\n${linesText(lines)}\n\nTotal: ${money(order.total_amount)}\n\n${adminUrl}`,
  }
}

// ============================================
// ORDER STATUS UPDATE EMAILS
// ============================================

export type EmailableStatus = Exclude<OrderStatus, 'pending' | 'dispatched' | 'awaiting_payment'>

const STATUS_COPY: Record<EmailableStatus, { label: string; subject: string; heading: string; body: string; preheader: string }> = {
  confirmed: {
    label: 'Order confirmed',
    subject: 'Your QMS order {id} is confirmed',
    heading: 'Your order is confirmed',
    body: 'Good news! We have confirmed your order and will start preparing it shortly.',
    preheader: 'We are getting your masalas ready.',
  },
  packed: {
    label: 'Order packed',
    subject: 'Your QMS order {id} is packed',
    heading: 'Your order is packed',
    body: 'Your spices are freshly packed and ready to leave our kitchen.',
    preheader: 'Freshly packed and ready to go.',
  },
  shipped: {
    label: 'Order shipped',
    subject: 'Your QMS order {id} has shipped',
    heading: 'Your order has shipped',
    body: 'Your order has been handed over for delivery.',
    preheader: 'Your order is out of our kitchen.',
  },
  in_transit: {
    label: 'On the way',
    subject: 'Your QMS order {id} is on its way',
    heading: 'Your order is on its way',
    body: 'Your order is in transit and will reach you soon.',
    preheader: 'It will reach you soon.',
  },
  delivered: {
    label: 'Delivered',
    subject: 'Your QMS order {id} has been delivered',
    heading: 'Delivered. Enjoy your cooking!',
    body: 'Your order has been delivered. We hope you enjoy cooking with QMS!',
    preheader: 'Tell us how you liked it.',
  },
  cancelled: {
    label: 'Order cancelled',
    subject: 'Your QMS order {id} has been cancelled',
    heading: 'Your order has been cancelled',
    body: 'Your order has been cancelled. If you did not expect this, please reply to this email or message us on WhatsApp.',
    preheader: 'Reply to this email if you have any questions.',
  },
}

const PROGRESS_STEPS: Array<{ status: EmailableStatus; label: string }> = [
  { status: 'confirmed', label: 'Confirmed' },
  { status: 'packed', label: 'Packed' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'in_transit', label: 'On the way' },
  { status: 'delivered', label: 'Delivered' },
]

export function isEmailableStatus(status: OrderStatus): status is EmailableStatus {
  return status in STATUS_COPY
}

type StatusEmailInput = {
  order: Database['public']['Tables']['orders']['Row']
  items: OrderItem[]
  status: EmailableStatus
  // Admin wording from Order Settings → Order stages.
  stage?: { label: string; email_message: string }
}

function statusEmail({ order, items, status, stage }: StatusEmailInput) {
  const url = siteUrl()
  const defaults = STATUS_COPY[status]
  const customLabel = stage?.label?.trim()
  const renamed = customLabel && customLabel.toLowerCase() !== defaults.label.replace(/^Order /, '').toLowerCase()
  const copy = {
    ...defaults,
    label: customLabel || defaults.label,
    heading: renamed ? `Order update: ${customLabel}` : defaults.heading,
    subject: renamed ? `QMS order {id}: ${customLabel}` : defaults.subject,
    body: stage?.email_message?.trim() || defaults.body,
  }
  const orderLabel = shortOrderId(order)
  const lines = storedLines(items)
  const subtotal = items.reduce((sum, item) => sum + Number(item.unit_price) * Number(item.quantity), 0)
  const address = [order.customer_address, order.customer_city, order.customer_pincode].filter(Boolean).join(', ')
  const firstName = order.customer_name.trim().split(/\s+/)[0] || order.customer_name
  const step = PROGRESS_STEPS.findIndex((item) => item.status === status)

  const body = `
    ${eyebrow(copy.label)}
    ${heading(escapeHtml(copy.heading))}
    ${paragraph(`Hi ${escapeHtml(firstName)}, ${escapeHtml(copy.body.charAt(0).toLowerCase() + copy.body.slice(1))}`)}
    ${infoBox([['Order', orderLabel], ['Placed on', orderDate(order.created_at)], ['Total', money(order.total_amount)]])}
    ${status === 'cancelled' ? '' : progress(PROGRESS_STEPS.map((item) => item.label), step)}
    ${sectionTitle('Your order')}
    ${itemsTable(lines)}
    ${totals(subtotal, Number(order.total_amount))}
    ${addressBlock('Delivering to', [order.customer_name, address])}
    ${button(status === 'delivered' ? 'Order again' : 'View my order', status === 'delivered' ? `${url}/shop` : `${url}/account`)}
    ${status === 'delivered' ? `${paragraph('Enjoying your masalas? A quick Google review helps other home cooks find QMS.')}${button('Rate QMS on Google', GOOGLE_REVIEW_URL)}` : ''}`

  return {
    subject: copy.subject.replace('{id}', orderLabel),
    html: emailLayout({ preheader: `Order ${orderLabel}: ${copy.preheader}`, body, footerNote: helpNote }),
    text: `QMS - Taste the Tradition\n\n${copy.heading}\n\nHi ${firstName}, ${copy.body}\nOrder ${orderLabel}\n\n${linesText(lines)}\n\nTotal: ${money(order.total_amount)}\nDelivering to: ${address}\n\n${url}/account\n${status === 'delivered' ? `\nRate QMS on Google: ${GOOGLE_REVIEW_URL}\n` : ''}\n${helpNote}`,
  }
}

export async function sendOrderStatusEmail(input: StatusEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.ORDER_FROM_EMAIL?.trim()
  const replyTo = process.env.ORDER_REPLY_TO_EMAIL?.trim()
  const to = input.order.customer_email?.trim()
  if (!apiKey || !from || !replyTo || !to) {
    console.error('[Order status email] RESEND_API_KEY, ORDER_FROM_EMAIL, ORDER_REPLY_TO_EMAIL and customer email must be configured')
    return false
  }
  return sendWithResend(apiKey, { from, to: [to], reply_to: replyTo, ...statusEmail(input) }, input.order.id)
}

async function sendWithResend(apiKey: string, email: ResendEmail, orderId: string) {
  try {
    const response = await fetch(RESEND_EMAILS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(email),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })

    if (!response.ok) {
      const responseBody = await response.text()
      console.error(`[Order email] Resend rejected order ${orderId}: ${response.status} ${responseBody.slice(0, 500)}`)
      return false
    }

    return true
  } catch (error) {
    console.error(`[Order email] Failed for order ${orderId}:`, error)
    return false
  }
}

export async function sendOrderEmails(input: OrderEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.ORDER_FROM_EMAIL?.trim()
  const replyTo = process.env.ORDER_REPLY_TO_EMAIL?.trim()
  const adminEmailAddress = process.env.ADMIN_ORDER_EMAIL?.trim()
  const customerEmailAddress = input.formData.customer_email?.trim()

  if (!apiKey || !from || !replyTo || !adminEmailAddress || !customerEmailAddress) {
    console.error('[Order email] RESEND_API_KEY, ORDER_FROM_EMAIL, ORDER_REPLY_TO_EMAIL, ADMIN_ORDER_EMAIL and customer email must be configured')
    return false
  }

  const customer = customerEmail(input)
  const admin = adminEmail(input)
  const [customerSent, adminSent] = await Promise.all([
    sendWithResend(apiKey, { from, to: [customerEmailAddress], reply_to: replyTo, ...customer }, input.order.id),
    sendWithResend(apiKey, { from, to: [adminEmailAddress], reply_to: replyTo, ...admin }, input.order.id),
  ])

  return customerSent && adminSent
}

// Used by the admin email preview (sample data only, nothing is sent).
export function previewOrderEmails(input: OrderEmailInput) {
  return { customer: customerEmail(input), admin: adminEmail(input) }
}
export function previewStatusEmail(input: StatusEmailInput) {
  return statusEmail(input)
}
