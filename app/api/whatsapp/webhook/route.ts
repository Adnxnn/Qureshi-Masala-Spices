import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { applyOrderButton, runTextCommand } from '@/lib/whatsapp-commands'
import { sendWhatsAppText, whatsAppAdminNumber } from '@/lib/whatsapp-server'
import { saveDeliveryStatuses } from '@/lib/whatsapp-delivery'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

// Meta calls this URL when someone messages the business number or presses a
// button. Only messages from WHATSAPP_ADMIN_NUMBER can change orders.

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

async function handleMessage(message: any): Promise<string | null> {
  const payload: string = message?.button?.payload ?? message?.interactive?.button_reply?.id ?? ''
  if (payload) {
    if (/^order:test:/i.test(payload)) return '✅ Test worked! WhatsApp buttons reach your website. Real orders will be confirmed or cancelled from here.'
    const match = /^order:(confirm|reject):([0-9a-f-]{36})$/i.exec(payload)
    if (match) return applyOrderButton(match[2], match[1].toLowerCase() as 'confirm' | 'reject')
    return null
  }
  const text: string = message?.text?.body ?? ''
  return text ? runTextCommand(text) : null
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

  // Delivery reports for messages sent to the owner (delivered / read / failed).
  const statuses: any[] = payload?.entry?.flatMap((entry: any) => entry?.changes?.flatMap((change: any) => change?.value?.statuses ?? []) ?? []) ?? []
  const ownerStatuses = statuses.filter((status) => adminNumber && digitsOnly(status?.recipient_id ?? '') === adminNumber)
  if (ownerStatuses.length) {
    await saveDeliveryStatuses(ownerStatuses).catch((error) => console.error('[WhatsApp webhook] could not save statuses:', error))
    for (const status of ownerStatuses) if (status?.status === 'failed') console.error('[WhatsApp webhook] message to owner failed:', JSON.stringify(status?.errors ?? []))
  }

  // Always answer 200 once the signature is valid, so Meta does not resend;
  // problems are reported back to the owner on WhatsApp and in the logs.
  for (const message of messages) {
    const from = digitsOnly(message?.from ?? '')
    if (!adminNumber || from !== adminNumber) continue
    if (!firstTime(message?.id)) continue
    try {
      const reply = await handleMessage(message)
      if (reply) await sendWhatsAppText(from, reply)
    } catch (error) {
      console.error('[WhatsApp webhook] Processing failed:', error)
      await sendWhatsAppText(from, '⚠️ Something went wrong. Please update the order in the Admin Panel.').catch(() => undefined)
    }
  }
  return NextResponse.json({ received: true })
}
