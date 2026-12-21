import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { applyOrderButton, runTextCommand } from '@/lib/whatsapp-commands'
import { decideReply, emptyInboxState, FAILED_TEXT, findOrderNumber, hashPhone, isOwnerCommand, orderReceivedText, orderStatusText, type InboxState, type OrderLookup, type Reply } from '@/lib/whatsapp-inbox'
import { claimMessage, loadInbox, saveInbox } from '@/lib/whatsapp-inbox-store'
import { lookupOrderForCustomer, sendWhatsAppMenu, sendWhatsAppText, whatsAppAdminNumber } from '@/lib/whatsapp-server'
import { appendSupportMessage, markTeamNotified, notifyTeam, saveSupportRequest } from '@/lib/support-requests'
import { saveDeliveryStatuses } from '@/lib/whatsapp-delivery'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

// Meta calls this URL when someone messages the business number or presses a
// button. Only messages from WHATSAPP_ADMIN_NUMBER can change orders. Everyone
// else (and the owner, when the text is not a command) gets the QMS welcome
// menu and the answer to the option they pick.

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function hasValidMetaSignature(rawBody: Buffer, signatureHeader: string | null, appSecret: string) {
  const prefix = 'sha256='
  if (!signatureHeader?.startsWith(prefix)) return false
  const signature = signatureHeader.slice(prefix.length)
  if (!/^[a-f\d]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', appSecret).update(rawBody).digest()
  const received = Buffer.from(signature, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

const digitsOnly = (value: string) => value.replace(/\D/g, '')

// Meta may deliver the same message more than once; skip repeats seen
// recently by this server instance.
const seen = new Map<string, number>()
function firstTime(messageId: string | undefined) {
  if (!messageId) return true
  const now = Date.now()
  for (const [id, at] of Array.from(seen.entries())) if (now - at > 10 * 60_000) seen.delete(id)
  if (seen.has(messageId)) return false
  seen.set(messageId, now)
  return true
}

const OWNER_ERROR_TEXT = '\u26A0\uFE0F Something went wrong. Please update the order in the Admin Panel.'
const TEST_BUTTON_TEXT = '\u2705 Test worked! WhatsApp buttons reach your website. Real orders will be confirmed or cancelled from here.'

// Owner pressing Confirm / Reject (or the set-up test button) on an order alert.
async function handleButton(message: any): Promise<string | null> {
  const payload: string = message?.button?.payload ?? message?.interactive?.button_reply?.id ?? ''
  if (!payload) return null
  if (/^order:test:/i.test(payload)) return TEST_BUTTON_TEXT
  const match = /^order:(confirm|reject):([0-9a-f-]{36})$/i.exec(payload)
  if (match) return applyOrderButton(match[2], match[1].toLowerCase() as 'confirm' | 'reject')
  return null
}

// If a request could not be saved or sent to the team, forget it so the
// customer's next message starts again (and we never claim it was received).
async function forgetRequest(phone: string, topic: string) {
  try {
    const state = await loadInbox()
    const entry = state.phones[hashPhone(phone)]
    if (!entry) return
    entry.open = undefined
    if (topic !== 'team') entry.awaiting = { topic: topic as any, at: Date.now(), tries: 0 }
    await saveInbox(state)
  } catch (error) {
    console.error('[WhatsApp webhook] could not reset the request state:', error)
  }
}

// Sends one customer-facing reply: the menu, a fixed answer, an order's status,
// or the acknowledgement for a support request (after saving it and telling the team).
async function sendReply(to: string, reply: Reply, state: InboxState, name: string | null): Promise<{ ok: boolean; error?: string }> {
  if (reply.type === 'menu') return sendWhatsAppMenu(to)
  if (reply.type === 'text') return sendWhatsAppText(to, reply.text)
  if (reply.type === 'request') {
    const request = { id: reply.requestId, phone: to, name, topic: reply.topic, orderNumber: reply.orderNumber, orderId: reply.orderId, details: reply.details }
    const [saved, notified] = await Promise.all([saveSupportRequest(request), notifyTeam(request)])
    if (saved && notified) await markTeamNotified(reply.requestId)
    if (!saved && !notified) {
      console.error(`[WhatsApp webhook] request ${reply.requestId} (${reply.topic}) was not saved and the team was not told`)
      await forgetRequest(to, reply.topic)
      return sendWhatsAppText(to, FAILED_TEXT)
    }
    if (!notified) console.error(`[WhatsApp webhook] request ${reply.requestId} saved, but the team notification failed`)
    return sendWhatsAppText(to, reply.ack)
  }
  if (reply.type === 'append') {
    const added = await appendSupportMessage(reply.requestId, reply.details)
    // Tell the team about the first follow-up, or about any follow-up we could not save.
    const notified = added && reply.reply === null ? true : await notifyTeam({ id: reply.requestId, phone: to, name, topic: reply.topic, details: reply.details, followUp: true })
    if (!added && !notified) return reply.reply ? sendWhatsAppText(to, FAILED_TEXT) : { ok: true }
    return reply.reply ? sendWhatsAppText(to, reply.reply) : { ok: true }
  }
  const order = await lookupOrderForCustomer(reply.orderNumber, to)
  // The website's own "new order" message: the order-received template already thanked them.
  if (order.result === 'found' && reply.fromCheckout && state.confirmations.some((entry) => entry.id === order.orderId)) return { ok: true }
  return sendWhatsAppText(to, order.result === 'found' && order.ownerMatch && order.status ? orderStatusText(reply.orderNumber, order.status) : orderReceivedText(reply.orderNumber))
}

async function handleCustomerMessage(message: any, from: string, isOwner: boolean, input: { text?: string; choiceId?: string; name?: string | null }) {
  const seconds = Number(message?.timestamp)
  // Look up any order number first, so the decision knows if it exists.
  const text = input.text ?? ''
  const number = text && !(isOwner && isOwnerCommand(text)) ? findOrderNumber(text) : null
  const order: OrderLookup | undefined = number ? await lookupOrderForCustomer(number, from) : undefined
  let state = emptyInboxState()
  let canSave = true
  try {
    state = await loadInbox()
  } catch (error) {
    console.error('[WhatsApp webhook] could not load inbox state:', error)
    if (!isOwner) return // cannot dedupe safely: send nothing to customers
    canSave = false
  }
  const decision = decideReply({
    text: input.text,
    choiceId: input.choiceId,
    isOwner,
    now: Date.now(),
    state,
    messageId: message?.id,
    phone: from,
    timestampMs: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined,
    order,
    newId: randomUUID(),
  })
  if (decision.kind === 'duplicate' || decision.kind === 'stale') return
  // Record first, then reply, so retries and parallel instances do not double-send.
  if (canSave) {
    try {
      await saveInbox(decision.nextState)
    } catch (error) {
      console.error('[WhatsApp webhook] could not save inbox state:', error)
      if (!isOwner || decision.kind !== 'command') return
    }
  }
  if (decision.kind === 'command') {
    const reply = await runTextCommand(input.text ?? '')
    if (reply) await sendWhatsAppText(from, reply)
    return
  }
  if (decision.reply) {
    const sent = await sendReply(from, decision.reply, decision.nextState, input.name ?? null)
    if (!sent.ok) console.error(`[WhatsApp webhook] auto reply (${decision.kind}) not sent: ${sent.error ?? 'unknown error'}`)
  }
}

async function handleMessage(message: any, from: string, adminNumber: string, name: string | null) {
  const isOwner = Boolean(adminNumber) && from === adminNumber
  const type = String(message?.type ?? '')
  if (type === 'text') return handleCustomerMessage(message, from, isOwner, { text: message?.text?.body ?? '', name })
  // A tap on the QMS welcome menu (anyone).
  const listId: string = message?.interactive?.list_reply?.id ?? ''
  if (type === 'interactive' && listId.startsWith('menu:')) return handleCustomerMessage(message, from, isOwner, { choiceId: listId, name })
  // Buttons only ever act for the owner.
  if (isOwner && (type === 'button' || type === 'interactive')) {
    if (message?.id && !(await claimMessage(message.id).catch(() => true))) return
    const reply = await handleButton(message)
    if (reply) await sendWhatsAppText(from, reply)
  }
  // Statuses, reactions, system messages, images and so on get no reply.
}
export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get('hub.mode')
  const token = request.nextUrl.searchParams.get('hub.verify_token')
  const challenge = request.nextUrl.searchParams.get('hub.challenge')
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN
  if (!verifyToken) {
    console.error('[WhatsApp webhook] WHATSAPP_VERIFY_TOKEN is not configured')
    return NextResponse.json({ error: 'Webhook verification is not configured' }, { status: 500 })
  }
  if (mode === 'subscribe' && token && challenge !== null && safeEqual(token, verifyToken)) {
    return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } })
  }
  return NextResponse.json({ error: 'Webhook verification failed' }, { status: 403 })
}

export async function POST(request: NextRequest) {
  const appSecret = process.env.META_APP_SECRET
  if (!appSecret) {
    console.error('[WhatsApp webhook] META_APP_SECRET is not configured')
    return NextResponse.json({ error: 'Webhook signature verification is not configured' }, { status: 500 })
  }
  const rawBody = Buffer.from(await request.arrayBuffer())
  if (!hasValidMetaSignature(rawBody, request.headers.get('x-hub-signature-256'), appSecret)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  let payload: any
  try {
    payload = JSON.parse(rawBody.toString('utf8'))
  } catch {
    return NextResponse.json({ error: 'Bad JSON' }, { status: 400 })
  }
  if (payload?.object !== 'whatsapp_business_account') return NextResponse.json({ received: true })

  const adminNumber = whatsAppAdminNumber()
  const messages: any[] = payload?.entry?.flatMap((entry: any) => entry?.changes?.flatMap((change: any) => change?.value?.messages ?? []) ?? []) ?? []
  // WhatsApp profile names, by number (when the customer has set one).
  const names = new Map<string, string>()
  for (const entry of payload?.entry ?? []) for (const change of entry?.changes ?? []) for (const contact of change?.value?.contacts ?? []) {
    const id = digitsOnly(String(contact?.wa_id ?? ''))
    const profile = String(contact?.profile?.name ?? '').trim()
    if (id && profile) names.set(id, profile.slice(0, 120))
  }

  // Delivery reports for messages sent to the owner (delivered / read / failed).
  const statuses: any[] = payload?.entry?.flatMap((entry: any) => entry?.changes?.flatMap((change: any) => change?.value?.statuses ?? []) ?? []) ?? []
  const ownerStatuses = statuses.filter((status) => adminNumber && digitsOnly(status?.recipient_id ?? '') === adminNumber)
  if (ownerStatuses.length) {
    await saveDeliveryStatuses(ownerStatuses).catch((error) => console.error('[WhatsApp webhook] could not save statuses:', error))
    for (const status of ownerStatuses) if (status?.status === 'failed') console.error('[WhatsApp webhook] message to owner failed:', JSON.stringify(status?.errors ?? []))
  }

  // Always answer 200 once the signature is valid, so Meta does not resend;
  // problems are reported back to the owner on WhatsApp and in the logs.
  const businessId = digitsOnly(process.env.WHATSAPP_PHONE_NUMBER_ID ?? '')
  for (const message of messages) {
    const from = digitsOnly(message?.from ?? '')
    if (!from || from === businessId) continue // ignore our own number / echoes
    if (!firstTime(message?.id)) continue
    try {
      await handleMessage(message, from, adminNumber, names.get(from) ?? null)
    } catch (error) {
      console.error('[WhatsApp webhook] Processing failed:', error)
      // Only the owner is ever told about problems, never customers.
      if (adminNumber && from === adminNumber && (String(message?.type) !== 'text' || isOwnerCommand(String(message?.text?.body ?? '')))) await sendWhatsAppText(from, OWNER_ERROR_TEXT).catch(() => undefined)
    }
  }
  return NextResponse.json({ received: true })
}
