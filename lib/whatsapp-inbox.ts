import { createHash } from 'node:crypto'

// Decides how the QMS business number answers an inbound WhatsApp message, and
// keeps the (durable) bookkeeping that stops Meta retries and chatty customers
// from causing duplicate replies. The decision part is pure so it can be
// tested without any network or database.
//
// Free-form replies are only sent in answer to a message the customer has just
// sent us (inside WhatsApp's 24-hour customer service window).
// Brand rule: the business is only ever called "QMS". Greetings stay neutral.

const SITE = 'https://www.qmsfoods.in'

export const WELCOME_TEXT = '\u{1F44B} Hello! Welcome to QMS!\n\nThank you for getting in touch with us.\n\nHow can we help you today?\n\nPlease select an option below.'
export const MENU_BUTTON = 'View options'
export const MENU_SECTION = 'How can we help?'
export const MENU_FOOTER = 'QMS \u00B7 qmsfoods.in'

export type MenuId = 'order' | 'track' | 'confirm' | 'payment' | 'delivery' | 'product' | 'return' | 'team'

export const MENU: Array<{ id: MenuId; title: string; description: string; reply: string }> = [
  {
    id: 'order', title: '\u{1F6D2} Place an Order', description: 'Order QMS masalas online or here on WhatsApp',
    reply: `\u{1F6D2} You can order on our website:\n${SITE}/shop\n\nAdd the masalas you like to your bag and check out. We'll confirm your order here on WhatsApp.\n\nPrefer to order here? Send us the product names and pack sizes, and we'll take it from there.`,
  },
  {
    id: 'track', title: '\u{1F4E6} Track My Order', description: 'See where your order is',
    reply: '\u{1F4E6} Please send your order number (for example, #103) and we\'ll check the latest status for you.',
  },
  {
    id: 'confirm', title: '\u2705 Order Confirmation', description: 'Check if your order is confirmed',
    reply: '\u2705 Please send your order number (for example, #103) and we\'ll check whether your order is confirmed.',
  },
  {
    id: 'payment', title: '\u{1F4B3} Payment Related Query', description: 'Payment failed, deducted or not updated',
    reply: '\u{1F4B3} Please send your order number and tell us what happened (for example, money was deducted but the order didn\'t update).\n\nIf a payment failed, any amount taken is usually returned by your bank. Our team will check and reply here.',
  },
  {
    id: 'delivery', title: '\u{1F69A} Delivery & Shipping', description: 'Delivery charges and timelines',
    reply: '\u{1F69A} The delivery charge depends on your location and order size. Our team confirms it with you here on WhatsApp.\n\nMost orders arrive within 2 to 7 business days after confirmation. To check an order, send your order number.',
  },
  {
    id: 'product', title: '\u{1F336}\uFE0F Product Information', description: 'Masalas, pack sizes and prices',
    reply: `\u{1F336}\uFE0F You can see all QMS masalas, pack sizes and prices here:\n${SITE}/shop\n\nHave a question about a masala? Send us its name and we'll help.`,
  },
  {
    id: 'return', title: '\u21A9\uFE0F Return / Replacement', description: 'Damaged, wrong or missing items',
    reply: '\u21A9\uFE0F Sorry something wasn\'t right. Please send:\n\u2022 your order number\n\u2022 a photo of the pack and the box\n\nOur team will check it and get back to you here.',
  },
  {
    id: 'team', title: '\u{1F468}\u200D\u{1F4BC} Talk to Our Team', description: 'Chat with a person from QMS',
    reply: '\u{1F468}\u200D\u{1F4BC} Thanks! Someone from the QMS team will reply here soon.\n\nIf it\'s about an order, please share your order number.',
  },
]

// Used when WhatsApp cannot show the list: the customer replies with a number.
export const TEXT_MENU = `${WELCOME_TEXT.replace('Please select an option below.', 'Reply with a number:')}\n\n${MENU.map((item, i) => `${i + 1}. ${item.title}`).join('\n')}`

export const orderReceivedText = (orderNumber: string) => `Thanks! We've noted order #${orderNumber}. Our team will check it and reply here shortly.`

// What a customer sees about their own order (only when the order's phone
// matches the number messaging us).
export function orderStatusText(orderNumber: string, status: string): string {
  const lines: Record<string, string> = {
    awaiting_payment: 'is waiting for payment. If you have already paid, it will update automatically within a few minutes.',
    pending: 'has been received. Our team will confirm it shortly.',
    confirmed: 'is confirmed \u2705 We\'re getting it ready.',
    packed: 'is packed and will be shipped soon.',
    shipped: 'has been shipped \u{1F69A}',
    dispatched: 'has been shipped \u{1F69A}',
    in_transit: 'is on its way \u{1F69A}',
    delivered: 'has been delivered. Enjoy your masalas!',
    cancelled: 'was cancelled. If you have any questions about this, reply here and our team will help.',
  }
  const line = lines[status] ?? 'is being processed. Our team will update you here.'
  return `\u{1F4E6} Your QMS order #${orderNumber} ${line}\n\nNeed anything else? Just reply here.`
}

export const INBOX_KEY = 'whatsapp_inbox'
const MIN = 60_000
const HOUR = 60 * MIN
const KEEP_MS = 48 * HOUR
const MAX_IDS = 500
const MAX_CONFIRMATIONS = 1000
const MAX_AGE_MS = 10 * MIN
export const MENU_COOLDOWN_MS = 30 * MIN
export const MENU_REQUEST_COOLDOWN_MS = 1 * MIN
export const ORDER_COOLDOWN_MS = 10 * MIN
export const HANDOFF_MS = 12 * HOUR

export type PhoneState = { help?: number; handoff?: number; orders?: Record<string, number>; touched: number }
export type InboxState = {
  ids: Array<{ id: string; t: number }>
  phones: Record<string, PhoneState>
  confirmations: Array<{ id: string; t: number }>
}
export type Reply =
  | { type: 'menu' }
  | { type: 'text'; text: string }
  | { type: 'order'; orderNumber: string; fromCheckout: boolean }
export type ReplyKind = 'command' | 'menu' | 'choice' | 'order' | 'duplicate' | 'stale' | 'auto-echo' | 'throttled' | 'handoff' | 'empty'
export type Decision = { kind: ReplyKind; reply: Reply | null; nextState: InboxState }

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
    phones[hash] = { help: phone.help, handoff: phone.handoff, orders, touched: phone.touched }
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

// "QMS-103", "QMS 103", "#103" anywhere in the text, or a message that is only a number (2+ digits).
export function findOrderNumber(text: string): string | null {
  const match = /(?:\bqms[-\s]?|#)(\d{1,10})\b/i.exec(text)
  if (match) return String(Number(match[1]))
  const bare = /^\s*(?:order\s*(?:no\.?|number)?\s*:?\s*)?(\d{2,10})\s*$/i.exec(text)
  return bare ? String(Number(bare[1])) : null
}

// The message the website pre-fills after checkout.
export const isCheckoutMessage = (text: string) => /new order|i would like to place an order/i.test(text)

const MENU_WORDS = /^(menu|start|help|hi+|hello+|hey+|heya|hlo|\?+)$/i
export function isMenuRequest(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[.,!;:'"()\[\]{}~*_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return false
  const words = cleaned.split(' ')
  return words.length <= 3 && MENU_WORDS.test(words[0])
}
const RESTART_WORDS = /^(menu|start)$/i

// A list tap ("menu:track") or a number 1-8 typed after the text menu.
export function menuChoice(input: { choiceId?: string; text?: string; menuShown: boolean }): MenuId | null {
  const fromId = /^menu:([a-z]+)$/.exec(input.choiceId ?? '')?.[1]
  if (fromId) return MENU.find((item) => item.id === fromId)?.id ?? null
  const digit = /^\s*([1-8])\s*[.)]?\s*$/.exec(input.text ?? '')?.[1]
  return digit && input.menuShown ? MENU[Number(digit) - 1].id : null
}

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()
const AUTO_TEXTS = [WELCOME_TEXT, TEXT_MENU, ...MENU.map((item) => item.reply)].map(squash)
export function isOurAutoText(text: string): boolean {
  const clean = squash(text)
  return AUTO_TEXTS.includes(clean) || /^thanks! we've noted order #\d+\./.test(clean) || /^\uD83D\uDCE6 your qms order #\d+ /.test(clean)
}

export function decideReply(input: {
  text?: string
  choiceId?: string
  isOwner: boolean
  now: number
  state: InboxState
  messageId?: string
  phone: string
  timestampMs?: number
}): Decision {
  const { isOwner, now, messageId } = input
  const state = pruneInboxState(input.state, now)
  const result = (kind: ReplyKind, reply: Reply | null, next: InboxState = state): Decision => ({ kind, reply, nextState: next })
  if (input.timestampMs !== undefined && now - input.timestampMs > MAX_AGE_MS) return result('stale', null)
  if (messageId && state.ids.some((entry) => entry.id === messageId)) return result('duplicate', null)
  const withId: InboxState = messageId ? { ...state, ids: [...state.ids, { id: messageId, t: now }].slice(-MAX_IDS) } : state
  const body = (input.text ?? '').trim()
  if (!body && !input.choiceId) return result('empty', null, withId)
  if (isOwner && body && isOwnerCommand(body)) return result('command', null, withId)
  if (body && isOurAutoText(body)) return result('auto-echo', null, withId)

  const hash = hashPhone(input.phone)
  const phone: PhoneState = { ...(withId.phones[hash] ?? { touched: now }), touched: now }
  const save = (patch: Partial<PhoneState>): InboxState => ({ ...withId, phones: { ...withId.phones, [hash]: { ...phone, ...patch } } })

  // 1. A menu option (list tap, or a number after the text menu).
  const choice = menuChoice({ choiceId: input.choiceId, text: body, menuShown: phone.help !== undefined })
  if (choice) {
    const item = MENU.find((entry) => entry.id === choice)!
    return result('choice', { type: 'text', text: item.reply }, save(choice === 'team' ? { handoff: now } : { handoff: undefined }))
  }
  if (!body) return result('empty', null, save({}))

  // 2. An order number: reply with that order's status (once per 10 minutes per order).
  const orderNumber = findOrderNumber(body)
  if (orderNumber) {
    const last = phone.orders?.[orderNumber]
    if (last !== undefined && now - last < ORDER_COOLDOWN_MS) return result('throttled', null, save({}))
    return result('order', { type: 'order', orderNumber, fromCheckout: isCheckoutMessage(body) }, save({ orders: { ...(phone.orders ?? {}), [orderNumber]: now } }))
  }

  // 3. The team is handling this chat: stay quiet unless they ask for the menu.
  const restart = RESTART_WORDS.test(body.replace(/[^a-z]/gi, ''))
  if (phone.handoff !== undefined && now - phone.handoff < HANDOFF_MS && !restart) return result('handoff', null, save({}))

  // 4. Anything else: the welcome menu, at most once per 30 minutes
  //    ("menu", "hi" and similar can bring it back after a minute).
  const cooldown = isMenuRequest(body) ? MENU_REQUEST_COOLDOWN_MS : MENU_COOLDOWN_MS
  if (phone.help !== undefined && now - phone.help < cooldown) return result('throttled', null, save({}))
  return result('menu', { type: 'menu' }, save({ help: now, handoff: restart ? undefined : phone.handoff }))
}
