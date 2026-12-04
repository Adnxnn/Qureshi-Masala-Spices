// Promotions engine: works out which offers apply to a cart and how much
// each saves. Pure functions with no database access, used by the cart
// preview and by checkout, so both always agree. The server only ever trusts
// its own calculation.

export type PromotionType = 'percentage' | 'fixed' | 'bogo' | 'bundle'
export type PromotionScope = 'order' | 'products' | 'categories'

export type Promotion = {
  id: string
  name: string
  description: string | null
  campaign: string | null
  kind: 'coupon' | 'automatic'
  code: string | null
  type: PromotionType
  value: number              // percent (percentage) or rupees (fixed)
  scope: PromotionScope
  product_ids: string[]
  category_ids: string[]
  min_subtotal: number
  min_quantity: number
  buy_qty: number            // bogo: buy this many…
  get_qty: number            // …get this many…
  get_percent: number        // …at this % off (100 = free)
  bundle_items: Array<{ product_id: string; quantity: number }>
  bundle_price: number
  max_discount: number | null
  customer_emails: string[]
  customer_phones: string[]
  first_order_only: boolean
  usage_limit: number | null
  per_customer_limit: number | null
  used_count: number
  stackable: boolean
  is_active: boolean
  starts_at: string | null
  ends_at: string | null
}

export type EngineLine = {
  product_id: string
  category_ids: string[]
  unit_price: number
  quantity: number
}

export type EngineContext = {
  now: number
  couponCode: string | null
  email: string | null
  phone: string | null
  isFirstOrder: boolean
  // Times this customer already used each promotion.
  customerUses: Record<string, number>
}

export type AppliedPromotion = { id: string; name: string; code: string | null; amount: number }

export type EngineResult = {
  subtotal: number
  discount: number
  total: number
  applied: AppliedPromotion[]
  couponStatus: { code: string; ok: boolean; message: string } | null
}

const round = (value: number) => Math.round(value * 100) / 100
export const normaliseCode = (code: string) => code.trim().toUpperCase().replace(/\s+/g, '')
export const normalisePhone = (phone: string) => phone.replace(/\D/g, '').slice(-10)

function inScope(promotion: Promotion, line: EngineLine) {
  if (promotion.scope === 'order') return true
  if (promotion.scope === 'products') return promotion.product_ids.includes(line.product_id)
  return line.category_ids.some((id) => promotion.category_ids.includes(id))
}

// Why a promotion can't be used right now, or null if it can.
function ineligibleReason(promotion: Promotion, lines: EngineLine[], context: EngineContext): string | null {
  if (!promotion.is_active) return 'This code is not active.'
  if (promotion.starts_at && new Date(promotion.starts_at).getTime() > context.now) return 'This offer has not started yet.'
  if (promotion.ends_at && new Date(promotion.ends_at).getTime() <= context.now) return 'This offer has ended.'
  if (promotion.usage_limit !== null && promotion.used_count >= promotion.usage_limit) return 'This code has been fully used.'
  if (promotion.per_customer_limit !== null && (context.customerUses[promotion.id] ?? 0) >= promotion.per_customer_limit) return 'You have already used this offer.'
  if (promotion.first_order_only && !context.isFirstOrder) return 'This offer is for first orders only.'

  const targeted = promotion.customer_emails.length > 0 || promotion.customer_phones.length > 0
  if (targeted) {
    const email = context.email?.trim().toLowerCase() ?? ''
    const phone = context.phone ? normalisePhone(context.phone) : ''
    const matches = (email && promotion.customer_emails.includes(email)) || (phone && promotion.customer_phones.includes(phone))
    if (!matches) return 'This offer is not available for your account.'
  }

  const subtotal = lines.reduce((sum, line) => sum + line.unit_price * line.quantity, 0)
  if (subtotal < promotion.min_subtotal) return `Add ₹${Math.ceil(promotion.min_subtotal - subtotal)} more to use this offer.`

  const scoped = lines.filter((line) => inScope(promotion, line))
  if (promotion.type !== 'bundle' && scoped.length === 0) return 'None of the items in your bag are part of this offer.'
  const scopedQuantity = scoped.reduce((sum, line) => sum + line.quantity, 0)
  if (promotion.min_quantity > 0 && scopedQuantity < promotion.min_quantity) {
    return `Add ${promotion.min_quantity - scopedQuantity} more eligible pack${promotion.min_quantity - scopedQuantity === 1 ? '' : 's'} to use this offer.`
  }
  return null
}

// What this promotion saves on the cart, ignoring other offers.
function discountFor(promotion: Promotion, lines: EngineLine[]): number {
  const scoped = lines.filter((line) => inScope(promotion, line))
  const base = scoped.reduce((sum, line) => sum + line.unit_price * line.quantity, 0)
  let amount = 0

  switch (promotion.type) {
    case 'percentage':
      amount = (base * Math.min(100, promotion.value)) / 100
      break
    case 'fixed':
      amount = Math.min(promotion.value, base)
      break
    case 'bogo': {
      // Buy X get Y: group eligible packs from most to least expensive; in
      // each full group the cheapest Y packs get the discount.
      const group = promotion.buy_qty + promotion.get_qty
      if (promotion.buy_qty < 1 || promotion.get_qty < 1) break
      const units = scoped.flatMap((line) => Array.from({ length: line.quantity }, () => line.unit_price)).sort((a, b) => b - a)
      for (let start = 0; start + group <= units.length; start += group) {
        const discounted = units.slice(start + promotion.buy_qty, start + group)
        amount += discounted.reduce((sum, price) => sum + (price * promotion.get_percent) / 100, 0)
      }
      break
    }
    case 'bundle': {
      // Fixed price for a set: each full set saves (normal price − bundle price).
      const items = promotion.bundle_items.filter((item) => item.quantity > 0)
      if (items.length === 0) break
      const pools = new Map<string, number[]>()
      for (const line of lines) {
        const prices = pools.get(line.product_id) ?? []
        prices.push(...Array.from({ length: line.quantity }, () => line.unit_price))
        pools.set(line.product_id, prices)
      }
      pools.forEach((prices) => prices.sort((a, b) => a - b))
      const sets = Math.min(...items.map((item) => Math.floor((pools.get(item.product_id)?.length ?? 0) / item.quantity)))
      for (let set = 0; set < sets; set += 1) {
        const normal = items.reduce((sum, item) => {
          const prices = pools.get(item.product_id) ?? []
          return sum + prices.slice(set * item.quantity, (set + 1) * item.quantity).reduce((total, price) => total + price, 0)
        }, 0)
        amount += Math.max(0, normal - promotion.bundle_price)
      }
      break
    }
  }

  if (promotion.max_discount !== null && promotion.max_discount > 0) amount = Math.min(amount, promotion.max_discount)
  return round(Math.max(0, Math.min(amount, base || amount)))
}

export function applyPromotions(lines: EngineLine[], promotions: Promotion[], context: EngineContext): EngineResult {
  const subtotal = round(lines.reduce((sum, line) => sum + line.unit_price * line.quantity, 0))
  const code = context.couponCode ? normaliseCode(context.couponCode) : null
  let couponStatus: EngineResult['couponStatus'] = null

  const candidates: AppliedPromotion[] = []
  const stackable = new Set<string>()

  for (const promotion of promotions) {
    if (promotion.kind === 'coupon' && (!code || promotion.code !== code)) continue
    const reason = ineligibleReason(promotion, lines, context)
    const amount = reason ? 0 : discountFor(promotion, lines)
    if (promotion.kind === 'coupon') {
      couponStatus = { code: code!, ok: !reason && amount > 0, message: reason ?? (amount > 0 ? `${promotion.name} applied.` : 'This code does not reduce the price of your bag.') }
    }
    if (reason || amount <= 0) continue
    candidates.push({ id: promotion.id, name: promotion.name, code: promotion.code, amount })
    if (promotion.stackable) stackable.add(promotion.id)
  }

  if (code && !couponStatus) couponStatus = { code, ok: false, message: 'This code is not valid.' }

  // Either every combinable offer together, or one non-combinable offer
  // on its own, whichever saves the customer more.
  const cap = (list: AppliedPromotion[]) => {
    let remaining = subtotal
    return list
      .sort((a, b) => b.amount - a.amount)
      .map((item) => {
        const amount = round(Math.min(item.amount, remaining))
        remaining = round(remaining - amount)
        return { ...item, amount }
      })
      .filter((item) => item.amount > 0)
  }
  const options: AppliedPromotion[][] = [cap(candidates.filter((item) => stackable.has(item.id)))]
  for (const item of candidates.filter((entry) => !stackable.has(entry.id))) options.push(cap([item]))
  const total = (list: AppliedPromotion[]) => list.reduce((sum, item) => sum + item.amount, 0)
  const best = options.reduce((winner, option) => (total(option) > total(winner) ? option : winner), options[0])

  if (couponStatus?.ok && !best.some((item) => item.code === code)) {
    couponStatus = { ...couponStatus, ok: false, message: 'Your other offers already save you more, so this code was not added.' }
  }

  const discount = round(total(best))
  return { subtotal, discount, total: round(Math.max(0, subtotal - discount)), applied: best, couponStatus }
}

// Short customer-facing description, e.g. "Buy 2, get 1 free".
export function describePromotion(promotion: Pick<Promotion, 'type' | 'value' | 'buy_qty' | 'get_qty' | 'get_percent' | 'bundle_price' | 'scope'>) {
  switch (promotion.type) {
    case 'percentage':
      return `${promotion.value}% off${promotion.scope === 'order' ? ' your order' : ''}`
    case 'fixed':
      return `₹${promotion.value} off`
    case 'bogo':
      return `Buy ${promotion.buy_qty}, get ${promotion.get_qty} ${promotion.get_percent >= 100 ? 'free' : `${promotion.get_percent}% off`}`
    case 'bundle':
      return `Bundle for ₹${promotion.bundle_price}`
  }
}
