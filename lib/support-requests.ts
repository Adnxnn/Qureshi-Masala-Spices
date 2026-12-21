import 'server-only'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { getSiteConfig } from './site-config-server'
import { button, emailLayout, escapeHtml, eyebrow, heading, infoBox, paragraph } from './email-layout'
import { MENU, type MenuId } from './whatsapp-inbox'
import { sendWhatsAppText, whatsAppAdminNumber } from './whatsapp-server'

// Customer requests from the QMS WhatsApp menu, stored in public.support_requests
// (migration 020, admin-only). Every request is also sent to the QMS team by
// email and, when possible, WhatsApp. Nothing here throws.

export type SupportMessage = { at: string; text: string }
export type SupportRequest = {
  id: string
  created_at: string
  updated_at: string
  phone: string
  customer_name: string | null
  topic: MenuId
  order_number: number | null
  order_id: string | null
  details: string | null
  messages: SupportMessage[]
  status: 'open' | 'resolved'
  team_notified: boolean
  resolved_at: string | null
}

const db = () => createAdminSupabaseClient() as any
const clip = (text: string, max = 2000) => (text.length > max ? `${text.slice(0, max - 1)}\u2026` : text)
export const topicLabel = (topic: string) => MENU.find((item) => item.id === topic)?.title ?? topic
const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.qmsfoods.in').replace(/\/$/, '')
const displayPhone = (phone: string) => (phone.startsWith('91') && phone.length === 12 ? `+91 ${phone.slice(2, 7)} ${phone.slice(7)}` : `+${phone}`)

export type NewRequest = { id: string; phone: string; name?: string | null; topic: MenuId; orderNumber?: string; orderId?: string; details: string }

export async function saveSupportRequest(input: NewRequest): Promise<boolean> {
  try {
    const now = new Date().toISOString()
    const { error } = await db().from('support_requests').insert({
      id: input.id,
      phone: input.phone,
      customer_name: input.name ? clip(input.name, 120) : null,
      topic: input.topic,
      order_number: input.orderNumber ? Number(input.orderNumber) : null,
      order_id: input.orderId ?? null,
      details: clip(input.details),
      messages: [{ at: now, text: clip(input.details) }],
    })
    if (error) throw error
    return true
  } catch (error) {
    console.error('[Support request] could not save:', error)
    return false
  }
}

export async function markTeamNotified(id: string) {
  await db().from('support_requests').update({ team_notified: true }).eq('id', id).then(() => undefined, () => undefined)
}

// Adds a follow-up message to an existing request (keeps the last 50).
export async function appendSupportMessage(id: string, text: string): Promise<boolean> {
  try {
    const { data, error } = await db().from('support_requests').select('messages, status').eq('id', id).maybeSingle()
    if (error || !data) throw error ?? new Error('request not found')
    const messages = [...(Array.isArray(data.messages) ? data.messages : []), { at: new Date().toISOString(), text: clip(text) }].slice(-50)
    const { error: updateError } = await db().from('support_requests').update({ messages, updated_at: new Date().toISOString(), status: 'open', resolved_at: null }).eq('id', id)
    if (updateError) throw updateError
    return true
  } catch (error) {
    console.error('[Support request] could not add message:', error)
    return false
  }
}

// Tells the QMS team: email to the shop's contact address, and a WhatsApp text
// to the owner number (only delivered if the owner messaged the business number
// in the last 24 hours). True if at least one was accepted.
export async function notifyTeam(input: NewRequest & { followUp?: boolean }): Promise<boolean> {
  const label = topicLabel(input.topic)
  const who = input.name ? `${input.name} (${displayPhone(input.phone)})` : displayPhone(input.phone)
  const orderLine = input.orderNumber ? `Order: #${input.orderNumber}\n` : ''
  const chat = `https://wa.me/${input.phone}`
  const adminLink = `${siteUrl()}/admin/whatsapp#requests`
  const title = input.followUp ? `More details: ${label}` : `New WhatsApp request: ${label}`

  const email = (async () => {
    const apiKey = process.env.RESEND_API_KEY?.trim()
    const from = process.env.ORDER_FROM_EMAIL?.trim()
    const business = await getSiteConfig('business').catch(() => null)
    const to = process.env.ADMIN_ORDER_EMAIL?.trim() || business?.contact_email?.trim()
    if (!apiKey || !from || !to) {
      console.error('[Support request] email not configured (RESEND_API_KEY, ORDER_FROM_EMAIL, ADMIN_ORDER_EMAIL)')
      return false
    }
    const pairs: Array<[string, string]> = [['Customer', who], ['Topic', label], ...(input.orderNumber ? [['Order', `#${input.orderNumber}`] as [string, string]] : [])]
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `${title}${input.orderNumber ? ` (#${input.orderNumber})` : ''} from ${input.name || displayPhone(input.phone)}`,
        text: `${title}\n\nCustomer: ${who}\n${orderLine}Message: ${input.details}\n\nReply on WhatsApp: ${chat}\nAll requests: ${adminLink}`,
        html: emailLayout({
          preheader: `${label} from ${who}`,
          body: `${eyebrow('WhatsApp')}${heading(escapeHtml(title))}${infoBox(pairs.map(([k, v]) => [escapeHtml(k), escapeHtml(v)]))}${paragraph(`<strong>Message:</strong><br>${escapeHtml(input.details).replace(/\n/g, '<br>')}`)}<div style="height:16px;line-height:16px;">&nbsp;</div>${button('Reply on WhatsApp', chat)}<div style="height:12px;line-height:12px;">&nbsp;</div>${button('See all requests', adminLink, 'quiet')}`,
        }),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) console.error('[Support request] email rejected:', response.status, (await response.text()).slice(0, 300))
    return response.ok
  })().catch((error) => { console.error('[Support request] email failed:', error); return false })

  const whatsapp = (async () => {
    const owner = whatsAppAdminNumber()
    if (!owner || owner === input.phone) return false
    const sent = await sendWhatsAppText(owner, `\u{1F514} ${title}\nFrom: ${who}\n${orderLine}Message: ${clip(input.details, 600)}\n\nReply: ${chat}`)
    return sent.ok
  })().catch(() => false)

  const [emailOk, whatsappOk] = await Promise.all([email, whatsapp])
  return emailOk || whatsappOk
}

// ---- Admin -------------------------------------------------------------------

export async function listSupportRequests(status: 'open' | 'resolved' | 'all' = 'open'): Promise<{ ready: boolean; requests: SupportRequest[] }> {
  let query = db().from('support_requests').select('*').order('created_at', { ascending: false }).limit(100)
  if (status !== 'all') query = query.eq('status', status)
  const { data, error } = await query
  if (error) return { ready: false, requests: [] }
  return { ready: true, requests: (data ?? []) as SupportRequest[] }
}

export async function setSupportRequestStatus(id: string, status: 'open' | 'resolved') {
  const { error } = await db().from('support_requests').update({ status, resolved_at: status === 'resolved' ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error('Could not update the request.')
}
