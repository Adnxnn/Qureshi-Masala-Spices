import 'server-only'

import type { Database, PlaceOrderPayload } from '@/types'
import { formatWeight } from './product-utils'
import { formatOrderNumber } from './order-number'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { claimOrderConfirmation, releaseOrderConfirmation } from './whatsapp-inbox-store'
import { MENU, MENU_BUTTON, MENU_FOOTER, MENU_SECTION, TEXT_MENU, WELCOME_TEXT, type OrderLookup } from './whatsapp-inbox'

type NewOrderAlertInput = {
  order: Database['public']['Tables']['orders']['Row']
  formData: PlaceOrderPayload
}

const DEFAULT_GRAPH_API_VERSION = 'v23.0'
const DEFAULT_TEMPLATE_NAME = 'new_order_alert'
const DEFAULT_TEMPLATE_LANGUAGE = 'en_US'

function digitsOnly(value: string) {
  return value.replace(/\D/g, '')
}

function templateText(value: unknown, maxLength: number) {
  const cleaned = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()

  if (!cleaned) return 'None'
  if (cleaned.length <= maxLength) return cleaned

  return `${cleaned.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`
}

function buildProductSummary(formData: PlaceOrderPayload) {
  return formData.items
    .map((item) => {
      const lineTotal = item.variant.price * item.quantity

      return `${item.product.name} (${formatWeight(item.variant.weight_grams)}) x ${item.quantity} = ₹${lineTotal}`
    })
    .join('; ')
}

// Which template the order alert uses: the one chosen by "Set up WhatsApp
// for me" (saved in site_config), else the Vercel setting, else the default.
export async function getAlertTemplate(): Promise<{ name: string; language: string }> {
  try {
    const { data } = await (createAdminSupabaseClient() as any).from('site_config').select('value').eq('key', 'whatsapp_setup').maybeSingle()
    if (data?.value?.template_name) return { name: data.value.template_name, language: data.value.template_language || 'en_US' }
  } catch {
    // fall back below
  }
  return {
    name: process.env.WHATSAPP_ORDER_TEMPLATE_NAME?.trim() || DEFAULT_TEMPLATE_NAME,
    language: process.env.WHATSAPP_ORDER_TEMPLATE_LANGUAGE?.trim() || DEFAULT_TEMPLATE_LANGUAGE,
  }
}

function whatsAppConfig() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim()
  const phoneNumberId = digitsOnly(process.env.WHATSAPP_PHONE_NUMBER_ID ?? '')
  const adminNumber = digitsOnly(process.env.WHATSAPP_ADMIN_NUMBER ?? '')
  const graphApiVersion = process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || DEFAULT_GRAPH_API_VERSION
  return { accessToken, phoneNumberId, adminNumber, graphApiVersion }
}

export function whatsAppAdminNumber() {
  return whatsAppConfig().adminNumber
}

// A plain text message. Meta only delivers these within 24 hours of the
// person last messaging the business, which is always true for replies to
// the shop owner's own button presses and commands.
export async function sendWhatsAppText(to: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const { accessToken, phoneNumberId, graphApiVersion } = whatsAppConfig()
  if (!accessToken || !phoneNumberId) return { ok: false, error: 'WhatsApp keys are missing in Vercel.' }
  try {
    const response = await fetch(`https://graph.facebook.com/${graphApiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: digitsOnly(to), type: 'text', text: { preview_url: false, body: body.slice(0, 4000) } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      const text = await response.text()
      console.error(`[WhatsApp text] Meta rejected: ${response.status} ${text.slice(0, 400)}`)
      return { ok: false, error: metaErrorMessage(text) }
    }
    return { ok: true }
  } catch (error) {
    console.error('[WhatsApp text] failed:', error)
    return { ok: false, error: 'Could not reach WhatsApp. Please try again.' }
  }
}

// The QMS welcome menu as a WhatsApp list (8 options). Only sent in reply to
// a customer's message. Falls back to a numbered text menu if Meta refuses the list.
export function buildMenuPayload(to: string) {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: digitsOnly(to),
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: WELCOME_TEXT },
      footer: { text: MENU_FOOTER },
      action: {
        button: MENU_BUTTON,
        sections: [{ title: MENU_SECTION, rows: MENU.map((item) => ({ id: `menu:${item.id}`, title: item.title, description: item.description })) }],
      },
    },
  }
}

export async function sendWhatsAppMenu(to: string): Promise<{ ok: boolean; error?: string }> {
  const { accessToken, phoneNumberId, graphApiVersion } = whatsAppConfig()
  if (!accessToken || !phoneNumberId) return { ok: false, error: 'WhatsApp keys are missing in Vercel.' }
  try {
    const response = await fetch(`https://graph.facebook.com/${graphApiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildMenuPayload(to)),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (response.ok) return { ok: true }
    console.error(`[WhatsApp menu] Meta rejected the list: ${response.status} ${(await response.text()).slice(0, 400)}`)
  } catch (error) {
    console.error('[WhatsApp menu] list failed:', error)
  }
  return sendWhatsAppText(to, TEXT_MENU)
}

// Looks up an order number from a customer's message. The status is only
// passed on (ownerMatch) when the phone saved on the order matches the number
// messaging us, so nobody can see someone else's order. Never throws.
export async function lookupOrderForCustomer(orderNumber: string, fromPhone: string): Promise<OrderLookup> {
  const number = Number(orderNumber)
  if (!Number.isSafeInteger(number) || number <= 0 || number > 2_000_000_000) return { number: orderNumber, result: 'not-found' }
  try {
    const { data, error } = await (createAdminSupabaseClient() as any).from('orders').select('id, status, customer_phone').eq('order_number', number).maybeSingle()
    if (error) throw error
    if (!data) return { number: orderNumber, result: 'not-found' }
    const saved = normaliseCustomerPhone(data.customer_phone)
    const ownerMatch = Boolean(saved) && saved === normaliseCustomerPhone(fromPhone)
    return { number: orderNumber, result: 'found', orderId: String(data.id), ownerMatch, status: ownerMatch ? String(data.status) : undefined }
  } catch (error) {
    console.error('[WhatsApp] order lookup failed:', error)
    return { number: orderNumber, result: 'error' }
  }
}

// Turns Meta's error JSON into a sentence the shop owner can act on.
export function metaErrorMessage(raw: string) {
  try {
    const error = JSON.parse(raw)?.error
    const code = Number(error?.code)
    if (code === 190) return 'The WhatsApp access token has expired or is wrong. Create a permanent token in Meta Business Suite and update WHATSAPP_ACCESS_TOKEN in Vercel.'
    if (code === 131047 || code === 131026) return 'WhatsApp only allows free messages within 24 hours of your last message to the business number. Send any message (for example "hi") to your business number, then try again.'
    if (code === 132001) return 'The WhatsApp message template was not found. Check the template name and language in Meta Business Suite.'
    if (code === 132000) return 'The WhatsApp template has a different number of fields than the website sends. It needs 7 body fields and 2 quick-reply buttons.'
    if (code === 100 || code === 10 || code === 200) return `Meta says the token is missing a permission or the phone number ID is wrong (${error?.message ?? 'error ' + code}).`
    return error?.message ? `Meta says: ${error.message}` : 'WhatsApp rejected the message.'
  } catch {
    return 'WhatsApp rejected the message.'
  }
}

// Sends a sample new-order alert to the admin number so the whole set-up
// (token, number, template and buttons) can be checked from the Admin Panel.
export type TestAlertResult = { ok: boolean; error?: string; messageId?: string; to?: string; template?: string }

export async function sendTestOrderAlert(): Promise<TestAlertResult> {
  const { accessToken, phoneNumberId, adminNumber, graphApiVersion } = whatsAppConfig()
  if (!accessToken || !phoneNumberId || !adminNumber) return { ok: false, error: 'One of WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ADMIN_NUMBER is missing in Vercel.' }
  const { name: templateName, language: templateLanguage } = await getAlertTemplate()
  const sample = ['TEST-0000', 'Test customer', '+91 90000 00000', 'Test address, Bengaluru, 560001', 'Biryani Masala (200 g) x 1 = ₹150', '150', 'This is a test. Pressing the buttons will do nothing.']
  try {
    const response = await fetch(`https://graph.facebook.com/${graphApiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: adminNumber,
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLanguage },
          components: [
            { type: 'body', parameters: sample.map((text) => ({ type: 'text', text })) },
            { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'order:test:confirm' }] },
            { type: 'button', sub_type: 'quick_reply', index: '1', parameters: [{ type: 'payload', payload: 'order:test:reject' }] },
          ],
        },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return { ok: false, error: metaErrorMessage(await response.text()) }
    const data = await response.json().catch(() => null)
    return { ok: true, messageId: data?.messages?.[0]?.id, to: `••••${adminNumber.slice(-4)}`, template: templateName }
  } catch {
    return { ok: false, error: 'Could not reach WhatsApp. Please try again.' }
  }
}

async function sendOwnerOrderAlert({
  order,
  formData,
}: NewOrderAlertInput): Promise<boolean> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim()
  const phoneNumberId = digitsOnly(
    process.env.WHATSAPP_PHONE_NUMBER_ID ?? '',
  )
  const adminNumber = digitsOnly(process.env.WHATSAPP_ADMIN_NUMBER ?? '')

  if (!accessToken || !phoneNumberId || !adminNumber) {
    console.error(
      '[WhatsApp alert] WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ADMIN_NUMBER must be configured',
    )
    return false
  }

  const graphApiVersion =
    process.env.WHATSAPP_GRAPH_API_VERSION?.trim() ||
    DEFAULT_GRAPH_API_VERSION
  const { name: templateName, language: templateLanguage } = await getAlertTemplate()

  const deliveryAddress = [
    formData.customer_address,
    formData.customer_city,
    formData.customer_pincode,
  ]
    .filter(Boolean)
    .join(', ')

  const bodyParameters = [
    templateText(formatOrderNumber(order as any), 64),
    templateText(formData.customer_name, 80),
    templateText(formData.customer_phone, 32),
    templateText(deliveryAddress, 220),
    templateText(buildProductSummary(formData), 420),
    templateText(order.total_amount, 32),
    templateText(formData.notes, 140),
  ].map((text) => ({ type: 'text', text }))

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: adminNumber,
    type: 'template',
    template: {
      name: templateName,
      language: { code: templateLanguage },
      components: [
        {
          type: 'body',
          parameters: bodyParameters,
        },
        {
          type: 'button',
          sub_type: 'quick_reply',
          index: '0',
          parameters: [
            { type: 'payload', payload: `order:confirm:${order.id}` },
          ],
        },
        {
          type: 'button',
          sub_type: 'quick_reply',
          index: '1',
          parameters: [
            { type: 'payload', payload: `order:reject:${order.id}` },
          ],
        },
      ],
    },
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${graphApiVersion}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    )

    if (!response.ok) {
      const responseBody = await response.text()
      console.error(
        `[WhatsApp alert] Meta rejected order ${order.id}: ${response.status} ${responseBody.slice(0, 500)}`,
      )
      return false
    }

    return true
  } catch (error) {
    console.error(`[WhatsApp alert] Failed for order ${order.id}:`, error)
    return false
  }
}

// Phone numbers saved at checkout are usually 10 digit Indian numbers.
export function normaliseCustomerPhone(value: unknown): string | null {
  let digits = digitsOnly(String(value ?? ''))
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length === 10) digits = '91' + digits
  return digits.length >= 11 && digits.length <= 15 ? digits : null
}

// The approved "order received" template, saved by "Set up WhatsApp for me".
let receivedTemplateCache: { at: number; value: { name: string; language: string } | null } | null = null
async function getReceivedTemplate() {
  if (receivedTemplateCache && Date.now() - receivedTemplateCache.at < 5 * 60_000) return receivedTemplateCache.value
  const { data } = await (createAdminSupabaseClient() as any).from('site_config').select('value').eq('key', 'whatsapp_setup').maybeSingle()
  const value = data?.value?.received_template_name ? { name: String(data.value.received_template_name), language: String(data.value.received_template_language || 'en_US') } : null
  receivedTemplateCache = { at: Date.now(), value }
  return value
}

// Business-initiated order confirmation to the customer. Must use an approved
// UTILITY template (no free text outside the 24-hour window). Sent at most once
// per order and never throws.
export async function sendCustomerOrderConfirmation(
  order: { id: string; order_number?: number | string | null },
  phone: unknown,
): Promise<boolean> {
  let claimed = false
  try {
    const { accessToken, phoneNumberId, graphApiVersion } = whatsAppConfig()
    const to = normaliseCustomerPhone(phone)
    if (!accessToken || !phoneNumberId || !to) return false
    const template = await getReceivedTemplate()
    if (!template) return false // not created/approved yet: send nothing
    claimed = await claimOrderConfirmation(order.id)
    if (!claimed) return false
    const orderLabel = order.order_number ? `#${order.order_number}` : formatOrderNumber(order as any)
    const response = await fetch(`https://graph.facebook.com/${graphApiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: { name: template.name, language: { code: template.language }, components: [{ type: 'body', parameters: [{ type: 'text', text: orderLabel }] }] },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      console.error(`[WhatsApp customer confirmation] Meta rejected order ${order.id}: ${response.status} ${(await response.text()).slice(0, 400)}`)
      await releaseOrderConfirmation(order.id).catch(() => undefined)
      return false
    }
    return true
  } catch (error) {
    console.error(`[WhatsApp customer confirmation] Failed for order ${order.id}:`, error)
    if (claimed) await releaseOrderConfirmation(order.id).catch(() => undefined)
    return false
  }
}

// Called wherever a new order is placed (pay-later at checkout, prepaid once
// payment is confirmed): alerts the owner and confirms to the customer.
export async function sendNewOrderWhatsAppAlert(input: NewOrderAlertInput): Promise<boolean> {
  const [ownerAlert] = await Promise.all([
    sendOwnerOrderAlert(input),
    sendCustomerOrderConfirmation(input.order, input.formData?.customer_phone ?? (input.order as any).customer_phone).catch(() => false),
  ])
  return ownerAlert
}