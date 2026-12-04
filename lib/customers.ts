// Customer groups, worked out from order history with the rules in
// Customers → Customer groups. Pure code so the list, the detail page and
// the export always agree.
import type { ConfigValues } from './config-registry'

export type CustomerSegment = 'no_orders' | 'new' | 'regular' | 'vip'

export const SEGMENT_LABELS: Record<CustomerSegment, string> = {
  no_orders: 'No orders yet',
  new: 'New',
  regular: 'Regular',
  vip: 'VIP',
}

export const SEGMENT_STYLE: Record<CustomerSegment, string> = {
  vip: 'bg-gold/20 text-gold',
  regular: 'bg-blue-500/15 text-blue-300',
  new: 'bg-green-500/15 text-green-300',
  no_orders: 'bg-white/5 text-white/45',
}

// Orders that count towards spend: not cancelled and not waiting for payment.
export const countsTowardsSpend = (status: string) => status !== 'cancelled' && status !== 'awaiting_payment'

export function customerSegment(orders: number, spend: number, rules: ConfigValues['customer_segments']): CustomerSegment {
  if (orders <= 0) return 'no_orders'
  if (orders >= rules.vip_min_orders || (rules.vip_min_spend > 0 && spend >= rules.vip_min_spend)) return 'vip'
  if (orders >= rules.regular_min_orders) return 'regular'
  return 'new'
}

export function isInactive(lastOrderAt: string | null, rules: ConfigValues['customer_segments'], now = Date.now()) {
  if (!lastOrderAt) return false
  return now - new Date(lastOrderAt).getTime() > rules.inactive_days * 86_400_000
}
