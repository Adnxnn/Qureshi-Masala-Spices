'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { normaliseCode, normalisePhone, type Promotion } from './promotions'
import { createAdminSupabaseClient } from './supabaseAdmin'

const db = () => createAdminSupabaseClient() as any
type SaveResult<T = unknown> = { ok: true; data: T } | { ok: false; errors: Record<string, string>; message: string }

export type PromotionRow = Promotion & { created_at: string; updated_at: string; redemptions: number; total_saved: number }

export async function adminListPromotions(): Promise<PromotionRow[]> {
  await requireAdminContext('promos')
  const [{ data, error }, { data: redemptions }] = await Promise.all([
    db().from('promotions').select('*').order('created_at', { ascending: false }),
    db().from('promotion_redemptions').select('promotion_id, amount'),
  ])
  if (error) throw new Error(`Could not load offers: ${error.message}`)
  const stats = new Map<string, { count: number; saved: number }>()
  for (const row of redemptions ?? []) {
    const current = stats.get(row.promotion_id) ?? { count: 0, saved: 0 }
    stats.set(row.promotion_id, { count: current.count + 1, saved: current.saved + Number(row.amount) })
  }
  return (data ?? []).map((row: any) => ({
    ...row,
    value: Number(row.value),
    min_subtotal: Number(row.min_subtotal),
    bundle_price: Number(row.bundle_price),
    get_percent: Number(row.get_percent),
    max_discount: row.max_discount === null ? null : Number(row.max_discount),
    redemptions: stats.get(row.id)?.count ?? 0,
    total_saved: Math.round((stats.get(row.id)?.saved ?? 0) * 100) / 100,
  }))
}

function validate(input: Partial<Promotion>) {
  const errors: Record<string, string> = {}
  const number = (value: unknown, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
  const intOrNull = (value: unknown) => (value === null || value === undefined || value === '' ? null : Math.round(Number(value)))

  const name = String(input.name ?? '').trim().slice(0, 80)
  if (!name) errors.name = 'Give the offer a name.'
  const kind = input.kind === 'coupon' ? 'coupon' : 'automatic'
  const code = kind === 'coupon' ? normaliseCode(String(input.code ?? '')) : null
  if (kind === 'coupon' && !/^[A-Z0-9_-]{3,32}$/.test(code ?? '')) errors.code = 'Use 3–32 letters, numbers, - or _.'

  const type = (['percentage', 'fixed', 'bogo', 'bundle'] as const).includes(input.type as any) ? (input.type as Promotion['type']) : 'percentage'
  const scope = (['order', 'products', 'categories'] as const).includes(input.scope as any) ? (input.scope as Promotion['scope']) : 'order'
  const value = number(input.value)
  if (type === 'percentage' && !(value > 0 && value <= 100)) errors.value = 'Enter a percentage from 1 to 100.'
  if (type === 'fixed' && !(value > 0)) errors.value = 'Enter the amount off in rupees.'

  const buyQty = Math.round(number(input.buy_qty))
  const getQty = Math.round(number(input.get_qty))
  const getPercent = number(input.get_percent, 100)
  if (type === 'bogo') {
    if (buyQty < 1) errors.buy_qty = 'Buy at least 1.'
    if (getQty < 1) errors.get_qty = 'Get at least 1.'
    if (!(getPercent > 0 && getPercent <= 100)) errors.get_percent = 'From 1 to 100 (100 = free).'
  }

  const bundleItems = (Array.isArray(input.bundle_items) ? input.bundle_items : [])
    .map((item) => ({ product_id: String(item?.product_id ?? ''), quantity: Math.max(0, Math.round(number(item?.quantity))) }))
    .filter((item) => item.product_id && item.quantity > 0)
    .slice(0, 10)
  const bundlePrice = number(input.bundle_price)
  if (type === 'bundle') {
    if (bundleItems.length < 1) errors.bundle_items = 'Add the products in the bundle.'
    if (!(bundlePrice > 0)) errors.bundle_price = 'Enter the bundle price.'
  }

  const productIds = Array.from(new Set((input.product_ids ?? []).map(String))).slice(0, 200)
  const categoryIds = Array.from(new Set((input.category_ids ?? []).map(String))).slice(0, 100)
  if (type !== 'bundle' && scope === 'products' && productIds.length === 0) errors.product_ids = 'Choose at least one product.'
  if (type !== 'bundle' && scope === 'categories' && categoryIds.length === 0) errors.category_ids = 'Choose at least one category.'

  const emails = Array.from(new Set((input.customer_emails ?? []).map((email) => String(email).trim().toLowerCase()).filter(Boolean))).slice(0, 500)
  const badEmail = emails.find((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  if (badEmail) errors.customer_emails = `“${badEmail}” is not a valid email.`
  const phones = Array.from(new Set((input.customer_phones ?? []).map((phone) => normalisePhone(String(phone))).filter(Boolean))).slice(0, 500)
  if (phones.some((phone) => phone.length !== 10)) errors.customer_phones = 'Phone numbers need 10 digits.'

  const date = (value: unknown, key: string) => {
    if (!value) return null
    const parsed = new Date(String(value))
    if (Number.isNaN(parsed.getTime())) { errors[key] = 'Enter a valid date and time.'; return null }
    return parsed.toISOString()
  }
  const startsAt = date(input.starts_at, 'starts_at')
  const endsAt = date(input.ends_at, 'ends_at')
  if (startsAt && endsAt && endsAt <= startsAt) errors.ends_at = 'Must be after the start.'

  const usageLimit = intOrNull(input.usage_limit)
  if (usageLimit !== null && !(usageLimit >= 1)) errors.usage_limit = 'At least 1, or leave empty for no limit.'
  const perCustomer = intOrNull(input.per_customer_limit)
  if (perCustomer !== null && !(perCustomer >= 1)) errors.per_customer_limit = 'At least 1, or leave empty for no limit.'
  const maxDiscount = input.max_discount === null || input.max_discount === undefined || (input.max_discount as unknown) === '' ? null : number(input.max_discount)
  if (maxDiscount !== null && !(maxDiscount > 0)) errors.max_discount = 'Enter an amount, or leave empty.'

  const payload = {
    name,
    description: String(input.description ?? '').trim().slice(0, 200) || null,
    campaign: String(input.campaign ?? '').trim().slice(0, 60) || null,
    kind,
    code,
    type,
    value: type === 'percentage' || type === 'fixed' ? value : 0,
    scope: type === 'bundle' ? 'order' : scope,
    product_ids: scope === 'products' ? productIds : [],
    category_ids: scope === 'categories' ? categoryIds : [],
    min_subtotal: Math.max(0, number(input.min_subtotal)),
    min_quantity: Math.max(0, Math.round(number(input.min_quantity))),
    buy_qty: type === 'bogo' ? buyQty : 0,
    get_qty: type === 'bogo' ? getQty : 0,
    get_percent: type === 'bogo' ? getPercent : 100,
    bundle_items: type === 'bundle' ? bundleItems : [],
    bundle_price: type === 'bundle' ? bundlePrice : 0,
    max_discount: maxDiscount,
    customer_emails: emails,
    customer_phones: phones,
    first_order_only: input.first_order_only === true,
    usage_limit: usageLimit,
    per_customer_limit: perCustomer,
    stackable: input.stackable === true,
    is_active: input.is_active !== false,
    starts_at: startsAt,
    ends_at: endsAt,
    updated_at: new Date().toISOString(),
  }
  return { payload, errors }
}

function refresh() {
  revalidatePath('/admin/promotions')
  revalidatePath('/order')
}

export async function adminSavePromotion(input: Partial<Promotion> & { id?: string }): Promise<SaveResult<{ id: string }>> {
  const { actor } = await requireAdminContext('promos')
  const { payload, errors } = validate(input)
  if (Object.keys(errors).length) return { ok: false, errors, message: 'Please fix the highlighted fields.' }

  const { data: before } = input.id ? await db().from('promotions').select('*').eq('id', input.id).maybeSingle() : { data: null }
  const query = input.id ? db().from('promotions').update(payload).eq('id', input.id) : db().from('promotions').insert(payload)
  const { data, error } = await query.select('id').single()
  if (error) {
    if (error.code === '23505') return { ok: false, errors: { code: 'Another offer already uses this code.' }, message: 'Code already used.' }
    throw new Error(`Could not save: ${error.message}`)
  }
  await logActivity(actor, {
    action: input.id ? 'update' : 'create',
    entityType: 'promotion',
    entityId: data.id,
    summary: `${input.id ? 'Updated' : 'Created'} offer "${payload.name}"${payload.code ? ` (code ${payload.code})` : ''}`,
    before,
    after: payload,
  })
  refresh()
  return { ok: true, data: { id: data.id } }
}

export async function adminTogglePromotion(id: string, active: boolean) {
  const { actor } = await requireAdminContext('promos')
  const { data, error } = await db().from('promotions').update({ is_active: active, updated_at: new Date().toISOString() }).eq('id', id).select('name').single()
  if (error) throw new Error(`Could not update: ${error.message}`)
  await logActivity(actor, { action: active ? 'activate' : 'deactivate', entityType: 'promotion', entityId: id, summary: `${active ? 'Switched on' : 'Switched off'} offer "${data.name}"` })
  refresh()
}

export async function adminDuplicatePromotion(id: string): Promise<{ id: string }> {
  const { actor } = await requireAdminContext('promos')
  const { data: source } = await db().from('promotions').select('*').eq('id', id).maybeSingle()
  if (!source) throw new Error('Offer not found.')
  const { id: _id, created_at: _c, updated_at: _u, used_count: _used, ...rest } = source
  const copy = { ...rest, name: `${source.name} (copy)`.slice(0, 80), code: source.code ? `${source.code}`.slice(0, 27) + '-COPY' : null, is_active: false, used_count: 0 }
  const { data, error } = await db().from('promotions').insert(copy).select('id').single()
  if (error) throw new Error(error.code === '23505' ? 'A copy already exists. Rename its code first.' : `Could not duplicate: ${error.message}`)
  await logActivity(actor, { action: 'duplicate', entityType: 'promotion', entityId: data.id, summary: `Duplicated offer "${source.name}" (copy is off)` })
  refresh()
  return { id: data.id }
}

// Offers that were used are switched off instead of deleted, to keep order history.
export async function adminDeletePromotion(id: string): Promise<{ deleted: boolean }> {
  const { actor } = await requireAdminContext('promos')
  const { count } = await db().from('promotion_redemptions').select('id', { count: 'exact', head: true }).eq('promotion_id', id)
  if (count) {
    await adminTogglePromotion(id, false)
    return { deleted: false }
  }
  const { data, error } = await db().from('promotions').delete().eq('id', id).select('name').single()
  if (error) throw new Error(`Could not delete: ${error.message}`)
  await logActivity(actor, { action: 'delete', entityType: 'promotion', entityId: id, summary: `Deleted offer "${data.name}"`, before: data })
  refresh()
  return { deleted: true }
}

export async function adminGetPromotionPickers() {
  await requireAdminContext('promos')
  const [{ data: products }, { data: categories }] = await Promise.all([
    db().from('products').select('id, name, is_active').is('archived_at', null).order('name'),
    db().from('categories').select('id, name').order('sort_order').order('name'),
  ])
  return { products: (products ?? []) as Array<{ id: string; name: string; is_active: boolean }>, categories: (categories ?? []) as Array<{ id: string; name: string }> }
}
