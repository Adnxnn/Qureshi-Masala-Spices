import assert from 'node:assert/strict'
import {
  decideReply, emptyInboxState, isOwnerCommand, isCommandListRequest, findOrderNumber, ackText,
  WELCOME_TEXT, TEXT_MENU, MENU, MENU_BUTTON, MENU_SECTION, MENU_FOOTER, ACK, ADDED_TEXT, ALREADY_TEXT, ASK_ORDER_TEXT, NUDGE_TEXT, FAILED_TEXT,
  notFoundText, orderStatusText, orderReceivedText, type InboxState, type OrderLookup, type MenuId, type Decision,
} from '../lib/whatsapp-inbox'
import { buildMenuPayload, normaliseCustomerPhone } from '../lib/whatsapp-server'

let pass = 0
const t = (name: string, fn: () => void) => { fn(); pass++; console.log('ok -', name) }
const MIN = 60_000, HOUR = 3_600_000
const T0 = 1_800_000_000_000
const NEW_ORDER = '\u{1F6D2} NEW ORDER\nOrder ID: QMS-1041\nCustomer: A\nPlease confirm this order.'
let seq = 0
type Opts = { owner?: boolean; at?: number; id?: string; phone?: string; choice?: string; order?: OrderLookup['result'] | OrderLookup }
// Simulates the webhook: an order number in the text is looked up first (default: found, theirs, shipped).
const send = (state: InboxState, text: string, o: Opts = {}): Decision => {
  const number = text ? findOrderNumber(text) : null
  const order: OrderLookup | undefined = !number ? undefined
    : typeof o.order === 'object' ? o.order
    : o.order === 'not-found' ? { number, result: 'not-found' }
    : o.order === 'error' ? { number, result: 'error' }
    : { number, result: 'found', ownerMatch: true, status: 'shipped', orderId: 'order-' + number }
  return decideReply({ text, choiceId: o.choice, isOwner: o.owner ?? false, now: o.at ?? T0, state, messageId: o.id ?? `m${++seq}`, phone: o.phone ?? '919000000001', order, newId: `req-${seq}` })
}
const textOf = (d: Decision) => (d.reply?.type === 'text' ? d.reply.text : d.reply?.type === 'request' ? d.reply.ack : d.reply?.type === 'append' ? d.reply.reply ?? '' : '')
const pick = (state: InboxState, id: MenuId, at = T0 + MIN) => send(state, '', { choice: `menu:${id}`, at })
const menuShown = () => send(emptyInboxState(), 'hi').nextState

const ALL_TEXTS = [WELCOME_TEXT, TEXT_MENU, ...MENU.map((m) => m.reply), ...Object.values(ACK), ADDED_TEXT, ALREADY_TEXT, ASK_ORDER_TEXT, NUDGE_TEXT, FAILED_TEXT, notFoundText('1041'), orderReceivedText('1041'),
  ackText('track', { number: '1041', status: 'shipped', ownerMatch: true }),
  ...['awaiting_payment', 'pending', 'confirmed', 'packed', 'shipped', 'in_transit', 'delivered', 'cancelled', 'unknown'].map((s) => orderStatusText('1041', s))]

// ---------- Welcome, menu and branding (unchanged behaviour) ----------
t('welcome text is exactly the requested greeting', () => {
  assert.equal(WELCOME_TEXT, '\u{1F44B} Hello! Welcome to QMS!\n\nThank you for getting in touch with us.\n\nHow can we help you today?\n\nPlease select an option below.')
})
t('branding: only QMS, no religious greeting, no technical text', () => {
  for (const s of ALL_TEXTS) assert.ok(!/qureshi|masala\s*&\s*spices|assalam|salaam|salam\b|namaste|\{|\}|json|undefined|null|error/i.test(s), s)
})
t('menu has the 8 options in order and fits WhatsApp limits', () => {
  assert.deepEqual(MENU.map((m) => m.title), [
    '\u{1F6D2} Place an Order', '\u{1F4E6} Track My Order', '\u2705 Order Confirmation', '\u{1F4B3} Payment Related Query',
    '\u{1F69A} Delivery & Shipping', '\u{1F336}\uFE0F Product Information', '\u21A9\uFE0F Return / Replacement', '\u{1F468}\u200D\u{1F4BC} Talk to Our Team',
  ])
  const p = buildMenuPayload('91 90000 00001')
  assert.ok(MENU_BUTTON.length <= 20 && MENU_SECTION.length <= 24 && MENU_FOOTER.length <= 60)
  for (const r of p.interactive.action.sections[0].rows) { assert.ok(r.title.length <= 24, r.title); assert.ok(r.description.length <= 72) }
})
t('"Hi", "Hello", "Hey", "Start", "Menu" and anything else -> welcome menu', () => {
  for (const w of ['Hi', 'Hello', 'Hey', 'Start', 'Menu', 'Good morning', 'price?']) assert.deepEqual(send(emptyInboxState(), w).reply, { type: 'menu' }, w)
})

// ---------- The screenshot case: Order Confirmation then #1041 ----------
t('Order Confirmation -> asks for number -> "#1041" -> acknowledgement + request', () => {
  const choice = pick(menuShown(), 'confirm')
  assert.equal(choice.kind, 'choice'); assert.match(textOf(choice), /send your order number/)
  const answer = send(choice.nextState, '#1041', { at: T0 + 2 * MIN })
  assert.equal(answer.kind, 'request')
  assert.ok(textOf(answer).startsWith('\u2705 Thank you! We have received your order details.\n\nOur team will review your order and verify its confirmation status. We will get back to you shortly with an update.\n\nThank you for your patience!'))
  assert.equal(answer.reply?.type === 'request' && answer.reply.topic, 'confirm')
  assert.equal(answer.reply?.type === 'request' && answer.reply.orderNumber, '1041')
  assert.equal(answer.reply?.type === 'request' && answer.reply.orderId, 'order-1041')
})
t('the bug case: checkout message first, then Order Confirmation + #1041 still gets an answer', () => {
  const checkout = send(menuShown(), NEW_ORDER, { at: T0 + MIN })
  assert.equal(checkout.kind, 'order')
  const choice = pick(checkout.nextState, 'confirm', T0 + 2 * MIN)
  const answer = send(choice.nextState, '#1041', { at: T0 + 3 * MIN })
  assert.equal(answer.kind, 'request'); assert.match(textOf(answer), /verify its confirmation status/)
})
t('bare "1041" and "QMS-1041" work too', () => {
  for (const w of ['1041', 'QMS-1041', 'order number 1041']) assert.equal(send(pick(menuShown(), 'confirm').nextState, w, { at: T0 + 2 * MIN }).kind, 'request', w)
})
t('status is added only when the order belongs to this phone', () => {
  const mine = send(pick(menuShown(), 'track').nextState, '#1041', { at: T0 + 2 * MIN })
  assert.match(textOf(mine), /Current status of order #1041: Shipped/)
  const other = send(pick(menuShown(), 'track').nextState, '#1041', { at: T0 + 2 * MIN, order: { number: '1041', result: 'found', ownerMatch: false, orderId: 'x' } })
  assert.equal(textOf(other), ACK.track)
})

// ---------- Every option has a follow-up ----------
const FOLLOW: Array<[MenuId, string, string]> = [
  ['order', '2 x Biryani Masala 200 g, 1 x Fish Fry 100 g', ACK.order],
  ['track', '#1041', ACK.track],
  ['payment', 'Money was deducted for #1041 but the order says pending', ACK.payment],
  ['delivery', 'Do you deliver to Mysuru 570001?', ACK.delivery],
  ['product', 'Is the chicken masala very spicy?', ACK.product],
  ['return', 'Order #1041 arrived with a torn pack', ACK.return],
]
for (const [topic, message, ack] of FOLLOW) {
  t(`${topic}: option -> prompt -> details -> acknowledgement + saved request`, () => {
    const choice = pick(menuShown(), topic)
    assert.equal(choice.kind, 'choice')
    const answer = send(choice.nextState, message, { at: T0 + 2 * MIN })
    assert.equal(answer.kind, 'request', topic)
    assert.ok(textOf(answer).startsWith(ack), textOf(answer))
    assert.equal(answer.reply?.type === 'request' && answer.reply.topic, topic)
    assert.equal(answer.reply?.type === 'request' && answer.reply.details, message)
  })
}
t('team: tapping the option records the request and sends the team text at once', () => {
  const d = pick(menuShown(), 'team')
  assert.equal(d.kind, 'request'); assert.equal(textOf(d), ACK.team)
  assert.equal(textOf(d), '\u{1F44B} Thank you for reaching out!\n\nYour request has been forwarded to our team. One of our representatives will get in touch with you shortly.')
})
t('typed number "3" after the text menu works like the tap', () => {
  const choice = send(menuShown(), '3', { at: T0 + MIN })
  assert.equal(choice.kind, 'choice')
  assert.equal(send(choice.nextState, '#1041', { at: T0 + 2 * MIN }).kind, 'request')
})

// ---------- Error handling ----------
t('no order number -> polite ask; wrong number -> "check and resend"; then manual review', () => {
  const choice = pick(menuShown(), 'confirm')
  const a = send(choice.nextState, 'I ordered yesterday', { at: T0 + 2 * MIN })
  assert.equal(a.kind, 'ask'); assert.equal(textOf(a), ASK_ORDER_TEXT)
  const b = send(a.nextState, '#9999', { at: T0 + 3 * MIN, order: 'not-found' })
  assert.equal(b.kind, 'ask'); assert.equal(textOf(b), notFoundText('9999'))
  const c = send(b.nextState, '#9998', { at: T0 + 4 * MIN, order: 'not-found' })
  assert.equal(c.kind, 'request'); assert.equal(textOf(c), ACK.confirm)
  assert.match(c.reply?.type === 'request' ? c.reply.details : '', /check by hand/)
})
t('order lookup failure -> acknowledged and sent for manual review', () => {
  const d = send(pick(menuShown(), 'track').nextState, '#1041', { at: T0 + 2 * MIN, order: 'error' })
  assert.equal(d.kind, 'request'); assert.equal(textOf(d), ACK.track)
  assert.match(d.reply?.type === 'request' ? d.reply.details : '', /lookup failed/)
})
t('more messages after the acknowledgement -> added to the same request, one short reply', () => {
  const req = send(pick(menuShown(), 'return').nextState, 'Order #1041 pack torn', { at: T0 + 2 * MIN })
  const a = send(req.nextState, 'here is the photo', { at: T0 + 3 * MIN })
  const b = send(a.nextState, 'and the box too', { at: T0 + 4 * MIN })
  assert.equal(a.kind, 'append'); assert.equal(textOf(a), ADDED_TEXT)
  assert.equal(a.reply?.type === 'append' && a.reply.requestId, req.reply?.type === 'request' && req.reply.requestId)
  assert.equal(b.kind, 'append'); assert.equal(b.reply?.type === 'append' && b.reply.reply, null)
})
t('same request again (same option and order) -> no duplicate request', () => {
  const first = send(pick(menuShown(), 'confirm').nextState, '#1041', { at: T0 + 2 * MIN })
  const again = send(pick(first.nextState, 'confirm', T0 + 3 * MIN).nextState, '#1041', { at: T0 + 4 * MIN })
  assert.equal(again.kind, 'append'); assert.equal(textOf(again), ALREADY_TEXT)
  const other = send(pick(first.nextState, 'confirm', T0 + 3 * MIN).nextState, '#1042', { at: T0 + 4 * MIN })
  assert.equal(other.kind, 'request')
})
t('order number with no option -> tracking request; unknown number -> ask to check', () => {
  assert.equal(send(menuShown(), 'where is #1041?', { at: T0 + 2 * MIN }).reply?.type, 'request')
  const d = send(menuShown(), '#5555', { at: T0 + 2 * MIN, order: 'not-found' })
  assert.equal(d.kind, 'ask'); assert.equal(textOf(d), notFoundText('5555'))
})
t('unrelated message right after the menu -> gentle pointer, once per 30 min', () => {
  const a = send(menuShown(), 'hmm ok', { at: T0 + 2 * MIN })
  const b = send(a.nextState, 'ok', { at: T0 + 3 * MIN })
  assert.equal(a.kind, 'nudge'); assert.equal(textOf(a), NUDGE_TEXT); assert.equal(b.kind, 'throttled')
  assert.equal(send(b.nextState, 'hello?', { at: T0 + 40 * MIN }).kind, 'menu')
})
t('"menu" during a step ends it and shows the menu again', () => {
  const choice = pick(menuShown(), 'confirm', T0 + 2 * MIN)
  const m = send(choice.nextState, 'menu', { at: T0 + 3 * MIN })
  assert.equal(m.kind, 'menu')
  assert.equal(send(m.nextState, 'hmm', { at: T0 + 4 * MIN }).kind, 'nudge')
})
t('team chat: later messages go to the same request for 12 h', () => {
  const team = pick(menuShown(), 'team')
  const a = send(team.nextState, 'I want 50 packs for a wedding', { at: T0 + 2 * HOUR })
  assert.equal(a.kind, 'append'); assert.equal(textOf(a), ADDED_TEXT)
  assert.equal(send(a.nextState, 'hello?', { at: T0 + 13 * HOUR }).kind, 'menu')
})
t('a step expires after 30 min', () => {
  const choice = pick(menuShown(), 'payment')
  assert.equal(send(choice.nextState, 'hello', { at: T0 + 45 * MIN }).kind, 'menu')
})

// ---------- Safety (unchanged behaviour) ----------
t('owner commands still work; a customer cannot run them', () => {
  assert.equal(send(emptyInboxState(), 'packed 1034', { owner: true }).kind, 'command')
  for (const x of ['1034 shipped', 'cancel 1034 out of stock', 'status 1034', 'orders', 'pending', 'commands', 'admin help']) assert.ok(isOwnerCommand(x), x)
  for (const x of ['help', 'hi', 'menu', NEW_ORDER, '3', '#1041']) assert.ok(!isOwnerCommand(x), x)
  assert.ok(isCommandListRequest('Admin  Help'))
  assert.notEqual(send(emptyInboxState(), 'packed 1034').kind, 'command')
})
t('checkout message is answered once', () => {
  const a = send(emptyInboxState(), NEW_ORDER)
  const b = send(a.nextState, NEW_ORDER, { at: T0 + MIN })
  assert.deepEqual(a.reply, { type: 'order', orderNumber: '1041', fromCheckout: true }); assert.equal(b.kind, 'throttled')
})
t('same message id twice -> one reply; our own texts echoed -> ignored; stale ignored', () => {
  const a = send(emptyInboxState(), 'hi', { id: 'wamid.X' })
  assert.equal(send(a.nextState, 'hi', { id: 'wamid.X', at: T0 + 40 * MIN }).kind, 'duplicate')
  for (const s of ALL_TEXTS) assert.equal(send(emptyInboxState(), s).kind, 'auto-echo', s.slice(0, 50))
  const d = decideReply({ text: 'hi', isOwner: false, now: T0, state: emptyInboxState(), messageId: 'old', phone: '919', timestampMs: T0 - 11 * MIN })
  assert.equal(d.kind, 'stale')
})
t('state stores hashed phone only and stays small', () => {
  let s = emptyInboxState()
  for (let i = 0; i < 600; i++) s = send(s, 'x', { at: T0 + i, id: `id${i}`, phone: '919876543210' }).nextState
  assert.equal(s.ids.length, 500); assert.ok(!JSON.stringify(s).includes('919876543210'))
})
t('customer phone normalising', () => {
  assert.equal(normaliseCustomerPhone('98765 43210'), '919876543210')
  assert.equal(normaliseCustomerPhone('+91 98765-43210'), '919876543210')
  assert.equal(normaliseCustomerPhone('12345'), null)
})
console.log(`\n${pass} tests passed`)
