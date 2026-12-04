'use server'

import { revalidatePath } from 'next/cache'
import { getStoreSettings } from '@/lib/store-settings'
import { requireAdminContext } from '@/lib/admin-auth'
import { getSiteConfig } from '@/lib/site-config-server'
import { formatOrderNumber } from '@/lib/order-number'
import { logActivity, type ActivityEntry, type AdminActor } from '@/lib/activity'
import type { Permission } from '@/lib/permissions'
import { createCashfreeRefund, getCashfreeConfig, isCashfreeConfigured, type CashfreeMode } from '@/lib/cashfree'
import { syncOrderPayment } from '@/lib/payments'
import { createAdminSupabaseClient } from '@/lib/supabaseAdmin'
import { isEmailableStatus, sendOrderStatusEmail } from '@/lib/order-emails'
import { PACK_WEIGHTS } from '@/types'
import type {
  OrderStatus,
  OrderWithItems,
  Product,
  Recipe,
  PromoCode,
  Review,
  StoreSettings,
} from '@/types'

const generateSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Remembers which admin owns each request's Supabase client, so record()
// can attribute the change without another lookup.
const actors = new WeakMap<object, AdminActor>()

async function requireAdmin(permission: Permission) {
  const { supabase, actor } = await requireAdminContext(permission)
  actors.set(supabase, actor)
  return supabase
}

async function record(supabase: object, entry: ActivityEntry) {
  const actor = actors.get(supabase)
  if (actor) await logActivity(actor, entry)
}

// ============================================
// RECIPES — SUPABASE
// ============================================

export async function adminGetRecipes(): Promise<Recipe[]> {
  const supabase = await requireAdmin('recipes')
  const { data, error } = await supabase
    .from('recipes')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[adminGetRecipes]', error)
    throw new Error(`Unable to load recipes: ${error.message}`)
  }

  return (data ?? []) as Recipe[]
}

export async function adminUpsertRecipe(recipe: Partial<Recipe>): Promise<Recipe> {
  const supabase = await requireAdmin('recipes')

  const name = recipe.name?.trim()
  if (!name) throw new Error('Recipe name is required.')

  const payload = {
    name,
    slug: generateSlug(name),
    short_description: recipe.short_description?.trim() || '',
    full_description: recipe.full_description?.trim() || '',
    ingredients: recipe.ingredients ?? [],
    preparation_steps: recipe.preparation_steps ?? [],
    cooking_time: recipe.cooking_time ?? null,
    preparation_time: recipe.preparation_time ?? null,
    servings: recipe.servings ?? null,
    difficulty: recipe.difficulty ?? 'Easy',
    cuisine_or_category: recipe.cuisine_or_category?.trim() || null,
    is_vegetarian: recipe.is_vegetarian ?? false,
    is_featured: recipe.is_featured ?? false,
    thumbnail_url: recipe.thumbnail_url?.trim() || null,
    additional_images: recipe.additional_images ?? [],
    video_url: recipe.video_url?.trim() || null,
    external_video_url: recipe.external_video_url?.trim() || null,
    seo_title: recipe.seo_title?.trim() || null,
    seo_description: recipe.seo_description?.trim() || null,
    is_published: recipe.is_published ?? false,
  }

  // total_time is deliberately omitted because PostgreSQL generates it.
  const query = recipe.id
    ? supabase.from('recipes').update(payload).eq('id', recipe.id)
    : supabase.from('recipes').insert(payload)

  const { data, error } = await query.select().single()

  if (error) {
    console.error('[adminUpsertRecipe]', error)
    throw new Error(`Unable to save recipe: ${error.message}`)
  }

  revalidatePath('/admin/recipes')
  revalidatePath('/recipes')
  revalidatePath(`/recipes/${data.slug}`)
  await record(supabase, { action: recipe.id ? 'update' : 'create', entityType: 'recipe', entityId: data.id, summary: `Saved recipe "${data.name}"`, after: payload })

  return data as Recipe
}

export async function adminDeleteRecipe(id: string): Promise<void> {
  const supabase = await requireAdmin('recipes')
  const { error } = await supabase.from('recipes').delete().eq('id', id)

  if (error) {
    console.error('[adminDeleteRecipe]', error)
    throw new Error(`Unable to delete recipe: ${error.message}`)
  }
  await record(supabase, { action: 'delete', entityType: 'recipe', entityId: id, summary: 'Deleted a recipe' })

  revalidatePath('/admin/recipes')
  revalidatePath('/recipes')
}

// ============================================
// ORDERS — SUPABASE
// ============================================

// Unpaid prepaid orders are hidden unless asked for: they are not real
// orders until the payment arrives.
export async function adminGetOrders(search = '', includeUnpaid = false): Promise<OrderWithItems[]> {
  const supabase = await requireAdmin('orders')
  let query = supabase
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false })

  if (!includeUnpaid) {
    query = query.neq('status', 'awaiting_payment')
  }

  const safeSearch = search.trim().replace(/[,%()]/g, '')
  // "QMS-1042" or "1042" finds one order by number; anything else searches
  // name, email and phone.
  const orderNumber = safeSearch.match(/^(?:qms-?)?(\d{3,10})$/i)?.[1]
  if (orderNumber) {
    query = query.eq('order_number', Number(orderNumber))
  } else if (safeSearch) {
    query = query.or(
      `customer_name.ilike.%${safeSearch}%,customer_email.ilike.%${safeSearch}%,customer_phone.ilike.%${safeSearch}%`,
    )
  }

  const { data, error } = await query

  if (error) {
    console.error('[adminGetOrders]', error)
    throw new Error(`Unable to load orders: ${error.message}`)
  }

  return (data ?? []) as unknown as OrderWithItems[]
}

export type OrderStatusUpdateResult = {
  status: OrderStatus
  emailSent: boolean
  emailAttempted: boolean
}

export async function adminUpdateOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  options: { reason?: string } = {},
): Promise<OrderStatusUpdateResult> {
  const allowedStatuses: OrderStatus[] = [
    'pending',
    'confirmed',
    'packed',
    'shipped',
    'in_transit',
    'delivered',
    'cancelled',
  ]

  if (!allowedStatuses.includes(newStatus)) {
    throw new Error('Invalid order status.')
  }

  const supabase = await requireAdmin('orders')
  const flow = await getSiteConfig('order_flow')
  const stage = flow.steps.find((step) => step.id === newStatus)
  if (stage && !stage.enabled) throw new Error(`The “${stage.label}” stage is switched off in Order Settings.`)

  const { data: current } = await supabase.from('orders').select('status').eq('id', orderId).maybeSingle()
  if (!current) throw new Error('Order not found.')
  if (current.status === 'awaiting_payment') throw new Error('This order is still waiting for payment.')
  if (current.status === 'cancelled' && newStatus !== 'cancelled') throw new Error('Cancelled orders can’t be reopened, because their stock was already returned.')

  let order: any
  if (newStatus === 'cancelled') {
    // Cancelling returns the stock and offer uses (once).
    const { data, error } = await (createAdminSupabaseClient() as any).rpc('admin_cancel_order', { p_order_id: orderId, p_reason: options.reason ?? null })
    if (error) {
      throw new Error(error.message.includes('ORDER_ALREADY_SHIPPED') ? 'This order has already shipped. Create a return instead of cancelling.' : `Unable to cancel: ${error.message}`)
    }
    const { data: withItems } = await supabase.from('orders').select('*, order_items(*)').eq('id', orderId).single()
    order = withItems ?? data
  } else {
    const { data, error } = await supabase
      .from('orders')
      .update(newStatus === 'delivered' ? ({ status: newStatus, delivered_at: new Date().toISOString() } as any) : { status: newStatus })
      .eq('id', orderId)
      .neq('status', 'awaiting_payment')
      .select('*, order_items(*)')
      .single()
    if (error || !data) {
      console.error('[adminUpdateOrderStatus]', error)
      throw new Error(`Unable to update order status: ${error?.message ?? 'order not found'}`)
    }
    order = data
  }

  revalidatePath('/admin/orders')
  revalidatePath('/admin')
  revalidatePath('/account')
  await record(supabase, {
    action: 'update_status',
    entityType: 'order',
    entityId: orderId,
    summary: `Marked order ${formatOrderNumber(order)} as ${stage?.label ?? newStatus.replace('_', ' ')}${newStatus === 'cancelled' && options.reason ? ` (reason: ${options.reason})` : ''}${newStatus === 'cancelled' ? '; stock returned' : ''}`,
    before: { status: current.status },
    after: { status: newStatus },
  })

  // The status change is already saved; a failed email must not undo it.
  let emailSent = false
  const emailAttempted = isEmailableStatus(newStatus) && stage?.send_email !== false
  if (isEmailableStatus(newStatus) && emailAttempted) {
    try {
      const { order_items, ...orderRow } = order as unknown as OrderWithItems
      emailSent = await sendOrderStatusEmail({
        order: orderRow,
        items: order_items ?? [],
        status: newStatus,
        stage: stage ? { label: stage.label, email_message: stage.email_message } : undefined,
      })
    } catch (emailError) {
      console.error('[adminUpdateOrderStatus] status email failed:', emailError)
    }
  }

  return { status: newStatus, emailSent, emailAttempted }
}

// ============================================
// STORE SETTINGS — SUPABASE
// ============================================

export async function adminGetStoreSettings(): Promise<StoreSettings & { cashfree: { configured: boolean; mode: CashfreeMode | null } }> {
  await requireAdmin('dashboard')
  const config = getCashfreeConfig()
  return { ...(await getStoreSettings()), cashfree: { configured: Boolean(config), mode: config?.mode ?? null } }
}

// ============================================
// HOMEPAGE — DEAL, BESTSELLERS, PROCESS, REVIEWS
// ============================================

export async function adminSaveDeal(deal: {
  productId: string | null
  discountPercent: number | null
  endsAt: string | null
  title: string | null
}) {
  const supabase = await requireAdmin('homepage')
  let payload: Record<string, unknown>

  if (!deal.productId) {
    payload = { deal_product_id: null, deal_discount_percent: null, deal_ends_at: null, deal_title: null }
  } else {
    const percent = Math.round(Number(deal.discountPercent))
    if (!(percent >= 1 && percent <= 90)) throw new Error('Discount must be between 1% and 90%.')
    const endsAt = deal.endsAt ? new Date(deal.endsAt) : null
    if (!endsAt || Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= Date.now()) {
      throw new Error('Choose an end time in the future.')
    }
    payload = {
      deal_product_id: deal.productId,
      deal_discount_percent: percent,
      deal_ends_at: endsAt.toISOString(),
      deal_title: deal.title?.trim().slice(0, 80) || null,
    }
  }

  const { error } = await (supabase as any).from('store_settings').update(payload).eq('id', 1)
  if (error) throw new Error(`Unable to save the deal: ${error.message}`)
  await record(supabase, { action: deal.productId ? 'update' : 'clear', entityType: 'deal', summary: deal.productId ? `Set deal of the day: ${payload.deal_discount_percent}% off` : 'Ended the deal of the day', after: payload })
  revalidatePath('/', 'layout')
}

export async function adminSaveProcessSteps(steps: Array<{ title: string; text: string }>) {
  const supabase = await requireAdmin('homepage')
  const cleaned = steps
    .map((step) => ({ title: String(step.title ?? '').trim().slice(0, 40), text: String(step.text ?? '').trim().slice(0, 240) }))
    .filter((step) => step.title)
    .slice(0, 8)
  const { error } = await (supabase as any).from('store_settings').update({ process_steps: cleaned }).eq('id', 1)
  if (error) throw new Error(`Unable to save the steps: ${error.message}`)
  await record(supabase, { action: 'update', entityType: 'process_steps', summary: `Saved ${cleaned.length} "How we make it" steps`, after: cleaned })
  revalidatePath('/')
}

export async function adminSetBestseller(productId: string, isBestseller: boolean) {
  const supabase = await requireAdmin('homepage')
  const { error } = await (supabase as any)
    .from('products')
    .update({ is_bestseller: Boolean(isBestseller) })
    .eq('id', productId)
  if (error) throw new Error(`Unable to update the product: ${error.message}`)
  await record(supabase, { action: 'update', entityType: 'product', entityId: productId, summary: isBestseller ? 'Marked a product as bestseller' : 'Removed a product from bestsellers', after: { is_bestseller: isBestseller } })
  revalidatePath('/')
  revalidatePath('/shop')
}

export async function adminGetReviews(): Promise<Review[]> {
  const supabase = await requireAdmin('homepage')
  const { data, error } = await (supabase as any)
    .from('reviews')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false })
  if (error) throw new Error(`Unable to load reviews: ${error.message}`)
  return (data ?? []) as Review[]
}

export async function adminSaveReview(review: Partial<Review>): Promise<Review> {
  const supabase = await requireAdmin('homepage')
  const payload = {
    customer_name: String(review.customer_name ?? '').trim().slice(0, 80),
    location: String(review.location ?? '').trim().slice(0, 80) || null,
    review_text: String(review.review_text ?? '').trim().slice(0, 600),
    rating: Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5))),
    is_published: review.is_published !== false,
    sort_order: Math.round(Number(review.sort_order) || 0),
  }
  if (!payload.customer_name) throw new Error('Add the customer name.')
  if (payload.review_text.length < 5) throw new Error('The review is too short.')

  const query = review.id
    ? (supabase as any).from('reviews').update(payload).eq('id', review.id)
    : (supabase as any).from('reviews').insert(payload)
  const { data, error } = await query.select().single()
  if (error) throw new Error(`Unable to save the review: ${error.message}`)
  await record(supabase, { action: review.id ? 'update' : 'create', entityType: 'review', entityId: data.id, summary: `Saved review from ${payload.customer_name}`, after: payload })
  revalidatePath('/')
  return data as Review
}

export async function adminDeleteReview(id: string) {
  const supabase = await requireAdmin('homepage')
  const { error } = await (supabase as any).from('reviews').delete().eq('id', id)
  if (error) throw new Error(`Unable to delete the review: ${error.message}`)
  await record(supabase, { action: 'delete', entityType: 'review', entityId: id, summary: 'Deleted a review' })
  revalidatePath('/')
}

// ============================================
// PAYMENTS — CASHFREE
// ============================================

// Re-check an order's payment with Cashfree (e.g. a webhook was missed).
export async function adminSyncPayment(orderId: string) {
  await requireAdmin('payments')
  if (!isCashfreeConfigured()) throw new Error('Cashfree is not configured.')
  const result = await syncOrderPayment(orderId)
  revalidatePath('/admin/orders')
  return result
}

// Refund the full paid amount of a cancelled, paid order through Cashfree.
export async function adminRefundOrder(orderId: string): Promise<{ refundStatus: string }> {
  const supabase = await requireAdmin('payments')
  const { data: order, error } = await (supabase as any)
    .from('orders')
    .select('id, status, payment_status, payment_amount, total_amount')
    .eq('id', orderId)
    .single()

  if (error || !order) throw new Error('Order not found.')
  if (order.payment_status !== 'paid') throw new Error('Only paid orders can be refunded.')
  if (order.status !== 'cancelled') throw new Error('Cancel the order before refunding it.')

  const refund = await createCashfreeRefund({
    orderId: order.id,
    amount: Number(order.payment_amount ?? order.total_amount),
    refundId: `refund_${order.id.replace(/-/g, '')}`.slice(0, 40),
    note: 'QMS order cancelled',
  })

  const refunded = String(refund.refund_status).toUpperCase() === 'SUCCESS'
  await (createAdminSupabaseClient() as any)
    .from('orders')
    .update({
      payment_status: refunded ? 'refunded' : 'refund_pending',
      refunded_at: refunded ? new Date().toISOString() : null,
    } as any)
    .eq('id', order.id)

  revalidatePath('/admin/orders')
  revalidatePath('/account')
  await record(supabase, { action: 'refund', entityType: 'order', entityId: order.id, summary: `Refunded ₹${Number(order.payment_amount ?? order.total_amount)} for order #${order.id.slice(0, 8).toUpperCase()} (${refund.refund_status})` })
  return { refundStatus: refund.refund_status }
}

export async function adminUpdateStoreSettings(
  updates: Partial<StoreSettings>,
): Promise<StoreSettings> {
  const supabase = await requireAdmin('store_settings')
  const before = await getStoreSettings()
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() }

  if (updates.accepting_orders !== undefined) {
    payload.accepting_orders = Boolean(updates.accepting_orders)
  }

  if (updates.closed_message !== undefined) {
    const message = (updates.closed_message ?? '').trim().slice(0, 500)
    payload.closed_message = message || null
  }

  if (updates.online_payments_enabled !== undefined) {
    if (updates.online_payments_enabled && !isCashfreeConfigured()) {
      throw new Error('Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY in Vercel and redeploy before switching on online payments.')
    }
    payload.online_payments_enabled = Boolean(updates.online_payments_enabled)
  }

  if (updates.enabled_weights !== undefined) {
    const weights = Array.from(new Set(updates.enabled_weights.map(Number)))
      .filter((weight) => (PACK_WEIGHTS as readonly number[]).includes(weight))
      .sort((a, b) => a - b)
    if (weights.length === 0) {
      throw new Error('Keep at least one pack size switched on.')
    }
    payload.enabled_weights = weights
  }

  const { error } = await (supabase as any)
    .from('store_settings')
    .update(payload)
    .eq('id', 1)

  if (error) {
    console.error('[adminUpdateStoreSettings]', error)
    throw new Error(`Unable to save settings: ${error.message}`)
  }

  revalidatePath('/', 'layout')
  const { updated_at: _updatedAt, ...changes } = payload
  await record(supabase, { action: 'update', entityType: 'store_settings', summary: `Changed store settings: ${Object.keys(changes).join(', ')}`, before: Object.fromEntries(Object.keys(changes).map((key) => [key, (before as any)[key]])), after: changes })
  return getStoreSettings()
}

// ============================================
// PRODUCTS — SUPABASE
// ============================================

export async function adminGetProducts(): Promise<Product[]> {
  const supabase = await requireAdmin('products')
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw new Error(`Unable to load products: ${error.message}`)
  return (data ?? []) as Product[]
}

export async function adminUpsertProduct(product: any): Promise<Product> {
  const supabase = await requireAdmin('products')
  const name = product.name?.trim()
  if (!name) throw new Error('Product name is required.')

  const payload = {
    name,
    slug: generateSlug(name),
    description: product.description ?? '',
    short_description: product.short_description ?? '',
    variants: product.variants ?? [],
    stock_qty: product.stock_qty ?? 0,
    category: product.category ?? 'spice',
    accent_color: product.accent_color ?? '#E8730A',
    tags: product.tags ?? [],
    badge: product.badge ?? null,
    image_url: product.image_url ?? '',
    is_active: product.is_active ?? true,
  }

  const query = product.id
    ? supabase.from('products').update(payload).eq('id', product.id)
    : supabase.from('products').insert(payload)

  const { data, error } = await query.select().single()
  if (error) throw new Error(`Unable to save product: ${error.message}`)
  await record(supabase, { action: product.id ? 'update' : 'create', entityType: 'product', entityId: data.id, summary: `Saved product "${name}"`, after: payload })

  revalidatePath('/admin/products')
  revalidatePath('/shop')
  revalidatePath('/')
  return data as Product
}

// ============================================
// PROMO CODES — SUPABASE
// ============================================

type PromoCodeRecord = {
  id: string
  code: string
  discount: number
  type: PromoCode['type']
  is_active: boolean
  usage_limit: number
  used_count: number
  created_at: string
  promo_code_usages?: Array<{
    user_id: string | null
    customer_email: string | null
    customer_phone: string | null
    used_at: string
  }>
}

function normalisePromoCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

function mapPromoCode(record: PromoCodeRecord): PromoCode {
  return {
    id: record.id,
    code: record.code,
    discount: Number(record.discount),
    type: record.type,
    isActive: record.is_active,
    usageLimit: record.usage_limit,
    usedCount: record.used_count,
    usedBy: (record.promo_code_usages ?? []).map((usage) => ({
      userId: usage.user_id ?? undefined,
      customerEmail: usage.customer_email ?? undefined,
      customerPhone: usage.customer_phone ?? undefined,
      usedAt: usage.used_at,
    })),
    createdAt: record.created_at,
  }
}

function validatePromoValues(input: {
  code: string
  discount: number
  type: PromoCode['type']
  usageLimit: number
}) {
  if (!/^[A-Z0-9_-]{3,32}$/.test(input.code)) {
    throw new Error('Promo code must be 3–32 letters, numbers, hyphens or underscores.')
  }

  if (!Number.isFinite(input.discount) || input.discount <= 0) {
    throw new Error('Discount must be greater than zero.')
  }

  if (input.type === 'percentage' && input.discount > 100) {
    throw new Error('Percentage discount cannot be more than 100%.')
  }

  if (!Number.isInteger(input.usageLimit) || input.usageLimit < 1) {
    throw new Error('Usage limit must be at least 1.')
  }
}

export async function getPromoCodes(): Promise<PromoCode[]> {
  const supabase = await requireAdmin('promos')
  const { data, error } = await supabase
    .from('promo_codes')
    .select(
      '*, promo_code_usages(user_id, customer_email, customer_phone, used_at)',
    )
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[getPromoCodes]', error)
    throw new Error(`Unable to load promo codes: ${error.message}`)
  }

  return ((data ?? []) as unknown as PromoCodeRecord[]).map(mapPromoCode)
}

export async function addPromoCode(
  promoCode: Omit<
    PromoCode,
    'id' | 'usedCount' | 'createdAt' | 'usedBy' | 'isActive'
  > & {
    isActive?: boolean
  },
): Promise<PromoCode> {
  const supabase = await requireAdmin('promos')
  const code = normalisePromoCode(promoCode.code)
  const discount = Number(promoCode.discount)
  const usageLimit = Number(promoCode.usageLimit)

  validatePromoValues({
    code,
    discount,
    type: promoCode.type,
    usageLimit,
  })

  const { data, error } = await supabase
    .from('promo_codes')
    .insert({
      code,
      discount,
      type: promoCode.type,
      usage_limit: usageLimit,
      is_active: promoCode.isActive ?? true,
      used_count: 0,
    })
    .select('*')
    .single()

  if (error) {
    console.error('[addPromoCode]', error)
    if (error.code === '23505') {
      throw new Error('A promo code with this name already exists.')
    }
    throw new Error(`Unable to create promo code: ${error.message}`)
  }
  await record(supabase, { action: 'create', entityType: 'promo_code', entityId: data.id, summary: `Created promo code ${code}` })

  revalidatePath('/admin/promo-codes')
  revalidatePath('/order')
  return mapPromoCode(data as unknown as PromoCodeRecord)
}

export async function updatePromoCode(
  id: string,
  updates: Partial<PromoCode>,
): Promise<PromoCode> {
  const supabase = await requireAdmin('promos')
  const { data: current, error: currentError } = await supabase
    .from('promo_codes')
    .select('*')
    .eq('id', id)
    .single()

  if (currentError || !current) {
    throw new Error('Promo code could not be found.')
  }

  const currentRecord = current as unknown as PromoCodeRecord
  const code =
    updates.code === undefined
      ? currentRecord.code
      : normalisePromoCode(updates.code)
  const discount =
    updates.discount === undefined
      ? Number(currentRecord.discount)
      : Number(updates.discount)
  const type = updates.type ?? currentRecord.type
  const usageLimit =
    updates.usageLimit === undefined
      ? currentRecord.usage_limit
      : Number(updates.usageLimit)

  validatePromoValues({ code, discount, type, usageLimit })

  if (usageLimit < currentRecord.used_count) {
    throw new Error(
      `Usage limit cannot be lower than the current usage count (${currentRecord.used_count}).`,
    )
  }

  const { data, error } = await supabase
    .from('promo_codes')
    .update({
      code,
      discount,
      type,
      usage_limit: usageLimit,
      is_active: updates.isActive ?? currentRecord.is_active,
    })
    .eq('id', id)
    .select('*')
    .single()

  if (error) {
    console.error('[updatePromoCode]', error)
    if (error.code === '23505') {
      throw new Error('A promo code with this name already exists.')
    }
    throw new Error(`Unable to update promo code: ${error.message}`)
  }
  await record(supabase, { action: 'update', entityType: 'promo_code', entityId: id, summary: `Updated promo code ${code}`, before: currentRecord, after: data })

  revalidatePath('/admin/promo-codes')
  revalidatePath('/order')
  return mapPromoCode(data as unknown as PromoCodeRecord)
}

export async function deletePromoCode(id: string): Promise<void> {
  const supabase = await requireAdmin('promos')
  const { error } = await supabase.from('promo_codes').delete().eq('id', id)

  if (error) {
    console.error('[deletePromoCode]', error)
    throw new Error(`Unable to delete promo code: ${error.message}`)
  }
  await record(supabase, { action: 'delete', entityType: 'promo_code', entityId: id, summary: 'Deleted a promo code' })

  revalidatePath('/admin/promo-codes')
  revalidatePath('/order')
}
