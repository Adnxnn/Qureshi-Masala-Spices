import 'server-only'
import { createAdminSupabaseClient } from './supabaseAdmin'

// Meta tells us a few seconds after sending whether a message was delivered
// or why it failed (webhook "statuses"). We keep the latest few for the
// owner's number so the WhatsApp admin page can explain problems.

const KEY = 'whatsapp_delivery'

export type DeliveryStatus = {
  id: string
  status: 'sent' | 'delivered' | 'read' | 'failed' | string
  at: string
  error?: { code: number; reason: string }
}

const REASONS: Record<number, string> = {
  131042: 'Meta could not charge for the message. Add a payment method: Meta Business Suite → Billing & payments → WhatsApp Business account → add a card. Template messages need this.',
  131026: 'The message could not be delivered to this number. Check that the alert number has WhatsApp, the app is updated, and that it is NOT the same number as your business WhatsApp number.',
  131030: 'Your Meta app is still in test mode and your number is not on its allowed list. Switch the app to Live (developers.facebook.com → your app → App mode: Live), or add your number under WhatsApp → API Setup → "To" numbers.',
  131047: 'More than 24 hours since your last message to the business number. Send "hi" to your business number, then try again.',
  131049: 'Meta chose not to deliver this message right now. Wait a little and try again.',
  131056: 'Too many messages to this number in a short time. Wait a minute and try again.',
  131031: 'Your WhatsApp Business account is locked or restricted. Open WhatsApp Manager to see why.',
  131051: 'Unsupported message type.',
  132000: 'The message template does not match what the website sends. Press "Set up WhatsApp for me" again.',
  132001: 'The message template does not exist in this language. Press "Set up WhatsApp for me" again.',
  132015: 'The message template is paused by Meta because of low quality. Check WhatsApp Manager → Message templates.',
  132016: 'The message template was turned off by Meta. Press "Set up WhatsApp for me" to make a new one.',
  133010: 'Your business phone number is not registered on WhatsApp Cloud API yet. In WhatsApp Manager → Phone numbers, finish registering the number.',
  368: 'Your business account is temporarily blocked for policy reasons. Check Meta Business Suite notifications.',
  130429: 'Sending too fast. Wait a minute and try again.',
}

export function deliveryReason(code: number, fallback?: string) {
  return REASONS[code] ?? (fallback ? `Meta says: ${fallback} (code ${code})` : `WhatsApp could not deliver the message (code ${code}).`)
}

export async function saveDeliveryStatuses(statuses: any[]) {
  if (!statuses.length) return
  const db = createAdminSupabaseClient() as any
  const { data } = await db.from('site_config').select('value').eq('key', KEY).maybeSingle()
  const list: DeliveryStatus[] = Array.isArray(data?.value?.items) ? data.value.items : []
  for (const status of statuses) {
    const error = status?.errors?.[0]
    const entry: DeliveryStatus = {
      id: String(status?.id ?? ''),
      status: String(status?.status ?? ''),
      at: status?.timestamp ? new Date(Number(status.timestamp) * 1000).toISOString() : new Date().toISOString(),
      ...(error ? { error: { code: Number(error.code), reason: deliveryReason(Number(error.code), error.error_data?.details || error.message || error.title) } } : {}),
    }
    list.unshift(entry)
  }
  await db.from('site_config').upsert({ key: KEY, value: { items: list.slice(0, 20) }, published_at: new Date().toISOString() }, { onConflict: 'key' })
}

export async function getDeliveryStatus(messageId: string): Promise<DeliveryStatus | null> {
  const { data } = await (createAdminSupabaseClient() as any).from('site_config').select('value').eq('key', KEY).maybeSingle()
  const items: DeliveryStatus[] = Array.isArray(data?.value?.items) ? data.value.items : []
  // Newest first; a failure beats later "sent" noise for the same message.
  const forMessage = items.filter((item) => item.id === messageId)
  return forMessage.find((item) => item.status === 'failed') ?? forMessage[0] ?? null
}
