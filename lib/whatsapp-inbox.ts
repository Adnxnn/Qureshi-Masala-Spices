import { createHash } from 'node:crypto'

// Decides how the business number answers an inbound WhatsApp text, and keeps
// the (durable) bookkeeping that stops Meta retries and chatty customers from
// causing duplicate replies. The decision part is pure so it can be tested
// without any network or database.
//
// Free-form replies are only sent in answer to a message the customer has just
// sent us (inside WhatsApp's 24-hour customer service window).

export const WELCOME_TEXT = 'Hello! Welcome to QMS.\n\nHow can we assist you today?\n\nFor order-related queries, please share your order number. Our team will be happy to help you.'
export const FALLBACK_TEXT = 'Thank you for messaging QMS! Our team will reply to you here shortly. For order questions, please share your order number.'
export const orderAckText = (orderNumber: string) => `Thank you! We have received your message about order #${orderNumber}. Our team will check it and reply here shortly.`

export const INBOX_KEY = 'whatsapp_inbox'
const HOUR = 3_600_000
const KEEP_MS = 48 * HOUR
const MAX_IDS = 500
const MAX_CONFIRMATIONS = 1000
const MAX_AGE_MS = 10 * 60_000
export const HELP_COOLDOWN_MS = 30 * 60_000
export const FALLBACK_COOLDOWN_MS = 12 * HOUR

export type PhoneState = { help?: number; fallback?: number; orders?: Record<string, number>; touched: number }
export type InboxState = {
  ids: Array<{ id: string; t: number }>
  phones: Record<string, PhoneState>
  confirmations: Array<{ id: string; t: number }>
}
export type ReplyKind = 'command' | 'welcome' | 'order-ack' | 'fallback' | 'duplicate' | 'stale' | 'auto-echo' | 'throttled' | 'empty'
export type Decision = { kind: ReplyKind; reply: string | null; nextState: InboxState }

export const emptyInboxState = (): InboxState => ({ ids: [], phones: {}, confirmations: [] })

export function normaliseInboxState(value: any): InboxState {
  const list = (input: any) => (Array.isArray(input) ? input.filter((x) => x && typeof x.id === 'string' && typeof x.t === 'number') : [])
  return {
    ids: list(value?.ids),
    phones: value?.phones && typeof value.phones === 'object' ? value.phones : {},
    confirmations: list(value?.confirmations),
  }
}

export const hashPhone = (phone: string) => createHash('sha256').update(phone.replace(/\D/g, '')).digest('hex')

export function pruneInboxState(state: InboxState, now: number): InboxState {
  const fresh = (entry: { t: number }) => now - entry.t <= KEEP_MS
  const phones: Record<string, PhoneState> = {}
  for (const [hash, phone] of Object.entries(state.phones)) {
    if (now - phone.touched > KEEP_MS) continue
    const orders: Record<string, number> = {}
    for (const [number, at] of Object.entries(phone.orders ?? {})) if (now - at <= KEEP_MS) orders[number] = at
    phones[hash] = { ...phone, orders }
  }
  return {
    ids: state.ids.filter(fresh).slice(-MAX_IDS),
    phones,
    confirmations: state.confirmations.filter(fresh).slice(-MAX_CONFIRMATIONS),
  }
}

const ORDER_NUMBER_PATTERN = /^(qms-?|#)?\d{3,10}$/i
const STATUS_COMMAND_WORD = /^(confirm|confirmed|ok|accept|accepted|yes|pack|packed|packing|ship|shipped|sent|dispatch|dispatched|transit|in_transit|intransit|onway|ontheway|out|deliver|delivered|done|received|cancel|cancelled|canceled|reject|rejected|no|status|show|see|check|info|details)$/i

// True only for messages that are clearly owner commands:
//   "packed 1034", "cancel 1034 out of stock", "1034 shipped", "status 1034",
//   "orders", "pending", "commands", "admin help".
export function isOwnerCommand(text: string): boolean {
  const words = text.trim().replace(/\s+/g, ' ').toLowerCase().split(' ').filter(Boolean)
  if (!words.length) return false
  if (words.length === 1 && ['orders', 'pending', 'commands'].includes(words[0])) return true
  if (words.length === 2 && words[0] === 'admin' && words[1] === 'help') return true
  if (words.length >= 2 && STATUS_COMMAND_WORD.test(words[0]) && ORDER_NUMBER_PATTERN.test(words[1])) return true
  if (words.length >= 2 && ORDER_NUMBER_PATTERN.test(words[0]) && STATUS_COMMAND_WORD.test(words[1])) return true
  return false
}

export function isCommandListRequest(text: string) {
  const clean = text.trim().replace(/\s+/g, ' ').toLowerCase()
  return clean === 'commands' || clean === 'admin help'
}

// "QMS-103", "QMS 103" or "#103" anywhere in the text.
export function findOrderNumber(text: string): string | null {
  const match = /(?:\bqms[-\s]?|#)(\d{1,10})\b/i.exec(text)
  return match ? String(Number(match[1])) : null
}

const HELP_WORDS = /^(help|hi+|hii+|hello+|hey+|heya|hlo|menu|start|\?+|assalam\S*|assalaam\S*|salaam\S*|salam\S*|salaams|aslam\S*|slm|namaste|namaskar)$/i
export function isHelpMessage(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[.,!;:'"()\[\]{}~*_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return false
  const words = cleaned.split(' ')
  return words.length <= 3 && HELP_WORDS.test(words[0])
}

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()
const AUTO_TEXTS = [WELCOME_TEXT, FALLBACK_TEXT].map(squash)
export function isOurAutoText(text: string): boolean {
  const clean = squash(text)
  return AUTO_TEXTS.includes(clean) || /^thank you! we have received your message about order #\d+\. our team will check it and reply here shortly\.$/.test(clean)
}

export function decideReply(input: {
  text: string
  isOwner: boolean
  now: number
  state: InboxState
  messageId?: string
  phone: string
  timestampMs?: number
}): Decision {
  const { text, isOwner, now, messageId } = input
  const state = pruneInboxState(input.state, now)
  const result = (kind: ReplyKind, reply: string | null, next: InboxState = state): Decision => ({ kind, reply, nextState: next })
  if (input.timestampMs !== undefined && now - input.timestampMs > MAX_AGE_MS) return result('stale', null)
  if (messageId && state.ids.some((entry) => entry.id === messageId)) return result('duplicate', null)
  const withId: InboxState = messageId ? { ...state, ids: [...state.ids, { id: messageId, t: now }].slice(-MAX_IDS) } : state
  const body = text.trim()
  if (!body) return result('empty', null, withId)
  if (isOwner && isOwnerCommand(body)) return result('command', null, withId)
  if (isOurAutoText(body)) return result('auto-echo', null, withId)

  const hash = hashPhone(input.phone)
  const phone: PhoneState = { ...(withId.phones[hash] ?? { touched: now }), touched: now }
  const save = (patch: Partial<PhoneState>): InboxState => ({ ...withId, phones: { ...withId.phones, [hash]: { ...phone, ...patch } } })

  const orderNumber = findOrderNumber(body)
  if (orderNumber) {
    if (phone.orders?.[orderNumber] !== undefined) return result('throttled', null, save({}))
    return result('order-ack', orderAckText(orderNumber), save({ orders: { ...(phone.orders ?? {}), [orderNumber]: now }, fallback: now }))
  }
  if (isHelpMessage(body)) {
    if (phone.help !== undefined && now - phone.help < HELP_COOLDOWN_MS) return result('throttled', null, save({}))
    return result('welcome', WELCOME_TEXT, save({ help: now, fallback: now }))
  }
  if (phone.fallback !== undefined && now - phone.fallback < FALLBACK_COOLDOWN_MS) return result('throttled', null, save({}))
  return result('fallback', FALLBACK_TEXT, save({ fallback: now }))
}
