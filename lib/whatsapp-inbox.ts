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
export const NUDGE_COOLDOWN_MS = 30 * MIN
export const AWAIT_MS = 30 * MIN
export const OPEN_MS = 30 * MIN
export const HANDOFF_MS = 12 * HOUR
export const MAX_ORDER_TRIES = 2

// ---- Follow-up answers (sent after the customer gives the details) ----
export const ACK: Record<MenuId, string> = {
  order: '\u{1F6D2} Thank you! We have received your order request.\n\nOur team will check availability and the delivery charge, and confirm your order here shortly.',
  track: '\u{1F4E6} Thank you! We have received your tracking request.\n\nOur team will check the latest status of your order and share an update with you shortly.',
  confirm: '\u2705 Thank you! We have received your order details.\n\nOur team will review your order and verify its confirmation status. We will get back to you shortly with an update.\n\nThank you for your patience!',
  payment: '\u{1F4B3} Thank you for sharing the details.\n\nOur team will review your payment query and get back to you shortly.',
  delivery: '\u{1F69A} Thank you for contacting us.\n\nWe have received your request. Our team will check the delivery details and assist you shortly.',
  product: '\u{1F336}\uFE0F Thank you for your interest in QMS!\n\nWe have received your query. Our team will be happy to help you with the product information.',
  return: '\u21A9\uFE0F Thank you for sharing the details.\n\nYour request has been received. Our team will review the issue and contact you regarding the next steps shortly.',
  team: '\u{1F44B} Thank you for reaching out!\n\nYour request has been forwarded to our team. One of our representatives will get in touch with you shortly.',
}
export const ADDED_TEXT = '\u2705 Thanks, we have added this to your request. Our team will reply here shortly.'
export const ALREADY_TEXT = 'We already have your request. Our team will reply here shortly.'
export const ASK_ORDER_TEXT = 'Please send your order number (for example, #1041). You can find it in your order confirmation message or email.'
export const notFoundText = (orderNumber: string) => `Sorry, we couldn't find order #${orderNumber}. Please check the number and send it again (for example, #1041).`
export const NUDGE_TEXT = 'To help you faster, please choose an option from the menu above (tap *View options*), or send *menu* to see it again.'
// Used only when the request could not be saved AND the team could not be told.
export const FAILED_TEXT = 'Sorry, we could not log your request right now. Please try again in a few minutes, or call us on the number in our WhatsApp profile.'

const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: 'Waiting for payment', pending: 'Received, waiting for confirmation', confirmed: 'Confirmed \u2705', packed: 'Packed',
  shipped: 'Shipped \u{1F69A}', dispatched: 'Shipped \u{1F69A}', in_transit: 'On the way \u{1F69A}', delivered: 'Delivered', cancelled: 'Cancelled',
}
// The acknowledgement, plus the current status when the order is theirs.
export function ackText(topic: MenuId, order?: { number: string; status?: string; ownerMatch?: boolean }) {
  const status = order?.ownerMatch && order.status ? STATUS_LABEL[order.status] : undefined
  return status && (topic === 'track' || topic === 'confirm') ? `${ACK[topic]}\n\nCurrent status of order #${order!.number}: ${status}` : ACK[topic]
}

export type AwaitingState = { topic: MenuId; at: number; tries: number }
export type OpenRequest = { id: string; topic: MenuId; order?: string; at: number; followed?: boolean }
export type PhoneState = { help?: number; handoff?: number; nudged?: number; awaiting?: AwaitingState; open?: OpenRequest; orders?: Record<string, number>; touched: number }
export type InboxState = {
  ids: Array<{ id: string; t: number }>
  phones: Record<string, PhoneState>
  confirmations: Array<{ id: string; t: number }>
}
// What the website found for an order number in the message (looked up before deciding).
export type OrderLookup = { number: string; result: 'found' | 'not-found' | 'error'; ownerMatch?: boolean; status?: string; orderId?: string }
export type Reply =
  | { type: 'menu' }
  | { type: 'text'; text: string }
  | { type: 'order'; orderNumber: string; fromCheckout: boolean }
  | { type: 'request'; requestId: string; topic: MenuId; orderNumber?: string; orderId?: string; details: string; ack: string }
  | { type: 'append'; requestId: string; topic: MenuId; details: string; reply: string | null }
export type ReplyKind = 'command' | 'menu' | 'choice' | 'request' | 'append' | 'ask' | 'nudge' | 'order' | 'duplicate' | 'stale' | 'auto-echo' | 'throttled' | 'handoff' | 'empty'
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
    phones[hash] = { help: phone.help, handoff: phone.handoff, nudged: phone.nudged, awaiting: phone.awaiting, open: phone.open, orders, touched: phone.touched }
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
const AUTO_TEXTS = [WELCOME_TEXT, TEXT_MENU, ADDED_TEXT, ALREADY_TEXT, ASK_ORDER_TEXT, NUDGE_TEXT, FAILED_TEXT, ...MENU.map((item) => item.reply), ...Object.values(ACK)].map(squash)
export function isOurAutoText(text: string): boolean {
  const clean = squash(text)
  return AUTO_TEXTS.some((auto) => clean === auto || clean.startsWith(auto + ' current status of order #'))
    || /^thanks! we've noted order #\d+\./.test(clean) || /^\uD83D\uDCE6 your qms order #\d+ /.test(clean) || /^sorry, we couldn't find order #\d+\./.test(clean)
}

const ORDER_TOPICS: MenuId[] = ['track', 'confirm']
const label = (topic: MenuId) => MENU.find((item) => item.id === topic)?.title ?? topic

export function decideReply(input: {
  text?: string
  choiceId?: string
  isOwner: boolean
  now: number
  state: InboxState
  messageId?: string
  phone: string
  timestampMs?: number
  order?: OrderLookup
  newId?: string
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
  const newId = input.newId ?? `${now.toString(36)}-${hash.slice(0, 8)}`
  const awaiting = phone.awaiting && now - phone.awaiting.at < AWAIT_MS ? phone.awaiting : undefined
  const openWindow = phone.open?.topic === 'team' ? HANDOFF_MS : OPEN_MS
  const open = phone.open && now - phone.open.at < openWindow ? phone.open : undefined
  const restart = /^(menu|start)$/i.test(body.replace(/[^a-z]/gi, ''))

  // A new request, or the same one again (same topic and order while still open).
  const request = (topic: MenuId, details: string, order?: OrderLookup): Decision => {
    const number = order?.number
    if (open && open.topic === topic && (open.order ?? '') === (number ?? '')) {
      const reply = open.followed ? null : ALREADY_TEXT
      return result('append', { type: 'append', requestId: open.id, topic: open.topic, details, reply }, save({ awaiting: undefined, open: { ...open, followed: true } }))
    }
    const ack = ackText(topic, order ? { number: order.number, status: order.status, ownerMatch: order.ownerMatch } : undefined)
    return result('request', { type: 'request', requestId: newId, topic, orderNumber: number, orderId: order?.result === 'found' ? order.orderId : undefined, details, ack },
      save({ awaiting: undefined, open: { id: newId, topic, order: number, at: now }, handoff: topic === 'team' ? now : undefined }))
  }

  // 1. A menu option (list tap, or a number after the text menu).
  const choice = menuChoice({ choiceId: input.choiceId, text: body, menuShown: phone.help !== undefined })
  if (choice) {
    if (choice === 'team') return request('team', `Chose "${label('team')}" from the menu`)
    const item = MENU.find((entry) => entry.id === choice)!
    return result('choice', { type: 'text', text: item.reply }, save({ awaiting: { topic: choice, at: now, tries: 0 }, handoff: undefined }))
  }
  if (!body) return result('empty', null, save({}))

  // 2. "menu" / "start" always shows the menu again (after a minute) and ends any waiting step.
  if (restart) {
    if (phone.help !== undefined && now - phone.help < MENU_REQUEST_COOLDOWN_MS) return result('throttled', null, save({}))
    return result('menu', { type: 'menu' }, save({ help: now, awaiting: undefined, handoff: undefined, open: undefined }))
  }

  // 3. The website's own "new order" message after checkout.
  const orderNumber = input.order?.number ?? findOrderNumber(body)
  if (orderNumber && isCheckoutMessage(body)) {
    if (phone.orders?.[orderNumber] !== undefined) return result('throttled', null, save({}))
    return result('order', { type: 'order', orderNumber, fromCheckout: true }, save({ orders: { ...(phone.orders ?? {}), [orderNumber]: now } }))
  }

  // 4. We asked for something: this message is the answer.
  if (awaiting) {
    if (ORDER_TOPICS.includes(awaiting.topic)) {
      const order = input.order && orderNumber ? input.order : undefined
      const giveUp = awaiting.tries >= MAX_ORDER_TRIES
      if (!order || order.result === 'not-found') {
        // Wrong or missing number: ask again, then pass it to the team to check by hand.
        if (giveUp) return request(awaiting.topic, `${body}\n(Order number could not be matched, please check by hand.)`, order)
        const text = order ? notFoundText(order.number) : ASK_ORDER_TEXT
        return result('ask', { type: 'text', text }, save({ awaiting: { ...awaiting, tries: awaiting.tries + 1 } }))
      }
      // Found, or the lookup failed (then the team checks it by hand).
      return request(awaiting.topic, order.result === 'error' ? `${body}\n(Order lookup failed, please check by hand.)` : body, order)
    }
    return request(awaiting.topic, body, input.order && input.order.result !== 'not-found' ? input.order : undefined)
  }

  // 5. An order number on its own: a tracking request.
  if (orderNumber && input.order) {
    if (input.order.result === 'not-found') return result('ask', { type: 'text', text: notFoundText(orderNumber) }, save({ awaiting: { topic: 'track', at: now, tries: 1 } }))
    return request('track', input.order.result === 'error' ? `${body}\n(Order lookup failed, please check by hand.)` : body, input.order)
  }

  // 6. More messages about a request we already have: add them to it.
  if (open) {
    return result('append', { type: 'append', requestId: open.id, topic: open.topic, details: body, reply: open.followed ? null : ADDED_TEXT }, save({ open: { ...open, followed: true } }))
  }

  // 7. Anything else: the welcome menu (at most every 30 minutes), otherwise a gentle pointer to it.
  const cooldown = isMenuRequest(body) ? MENU_REQUEST_COOLDOWN_MS : MENU_COOLDOWN_MS
  if (phone.help === undefined || now - phone.help >= cooldown) return result('menu', { type: 'menu' }, save({ help: now }))
  if (phone.nudged !== undefined && now - phone.nudged < NUDGE_COOLDOWN_MS) return result('throttled', null, save({}))
  return result('nudge', { type: 'text', text: NUDGE_TEXT }, save({ nudged: now }))
}
