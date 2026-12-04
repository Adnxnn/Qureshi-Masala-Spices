import 'server-only'

import { createAdminSupabaseClient } from './supabaseAdmin'
import { normalisePhone, type EngineContext, type Promotion } from './promotions'

const db = () => createAdminSupabaseClient() as any

function toPromotion(row: any): Promotion {
  return {
    ...row,
    value: Number(row.value),
    min_subtotal: Number(row.min_subtotal),
    bundle_price: Number(row.bundle_price),
    get_percent: Number(row.get_percent),
    max_discount: row.max_discount === null ? null : Number(row.max_discount),
    bundle_items: Array.isArray(row.bundle_items) ? row.bundle_items.map((item: any) => ({ product_id: String(item.product_id), quantity: Number(item.quantity) || 0 })) : [],
    customer_emails: row.customer_emails ?? [],
    customer_phones: row.customer_phones ?? [],
    product_ids: row.product_ids ?? [],
    category_ids: row.category_ids ?? [],
  }
}

// Active offers that haven't ended. The engine checks the rest.
export async function loadActivePromotions(): Promise<Promotion[]> {
  const nowIso = new Date().toISOString()
  const { data, error } = await db()
    .from('promotions')
    .select('*')
    .eq('is_active', true)
    .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
  if (error) {
    console.error('[promotions] load failed:', error.message)
    return []
  }
  return (data ?? []).map(toPromotion)
}

// Per-customer history: how often they used each offer (including the
// same code in the old promo code system), and whether this is their first order.
export async function loadCustomerContext(input: { userId: string | null; email: string | null; phone: string | null; couponCode: string | null }): Promise<EngineContext> {
  const email = input.email?.trim().toLowerCase() || null
  const phone = input.phone ? normalisePhone(input.phone) || null : null
  const customerUses: Record<string, number> = {}

  const filters = [input.userId && `user_id.eq.${input.userId}`, email && `customer_email.eq.${email}`, phone && `customer_phone.eq.${phone}`].filter(Boolean).join(',')
  if (filters) {
    const [{ data: uses }, { data: legacy }, { data: promotions }] = await Promise.all([
      db().from('promotion_redemptions').select('promotion_id').or(filters),
      db().from('promo_code_usages').select('customer_phone, customer_email, user_id, promo_codes(code)').or([input.userId && `user_id.eq.${input.userId}`, email && `customer_email.eq.${email}`].filter(Boolean).join(',') || 'id.is.null'),
      db().from('promotions').select('id, code').not('code', 'is', null),
    ])
    for (const row of uses ?? []) customerUses[row.promotion_id] = (customerUses[row.promotion_id] ?? 0) + 1
    const idByCode = new Map((promotions ?? []).map((row: any) => [String(row.code).toUpperCase(), row.id]))
    for (const row of legacy ?? []) {
      const id = idByCode.get(String(row.promo_codes?.code ?? '').toUpperCase())
      if (id) customerUses[id as string] = (customerUses[id as string] ?? 0) + 1
    }
    if (phone) {
      // Old usages stored phones with or without the country code.
      const { data: legacyByPhone } = await db().from('promo_code_usages').select('customer_phone, user_id, customer_email, promo_codes(code)').like('customer_phone', `%${phone}`)
      for (const row of legacyByPhone ?? []) {
        const alreadyCounted = (input.userId && row.user_id === input.userId) || (email && row.customer_email === email)
        const id = idByCode.get(String(row.promo_codes?.code ?? '').toUpperCase())
        if (id && !alreadyCounted) customerUses[id as string] = (customerUses[id as string] ?? 0) + 1
      }
    }
  }

  let isFirstOrder = true
  const orderFilters = [input.userId && `user_id.eq.${input.userId}`, email && `customer_email.ilike.${email}`].filter(Boolean).join(',')
  if (orderFilters) {
    const { count } = await db()
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .or(orderFilters)
      .not('status', 'in', '(cancelled,awaiting_payment)')
    isFirstOrder = !count
  }

  return { now: Date.now(), couponCode: input.couponCode, email, phone, isFirstOrder, customerUses }
}
