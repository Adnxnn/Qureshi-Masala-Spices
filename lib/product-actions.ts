'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { cleanScalar } from './config-registry'
import { slugify } from './page-blocks'
import { createAdminSupabaseClient } from './supabaseAdmin'
import type { Category, Product, ProductAttribute, ProductVariant } from '@/types'
import { AVAILABILITY_LABEL, OUT_OF_STOCK_VALUE } from './stock'

const db = () => createAdminSupabaseClient() as any
const PRODUCT_TYPES = ['chicken', 'seafood', 'vegetarian', 'spice'] as const
const MAX_VARIANTS = 12

type SaveResult<T = unknown> = { ok: true; data: T } | { ok: false; errors: Record<string, string>; message: string }

function refreshStorefront(slug?: string) {
  revalidatePath('/admin/products')
  revalidatePath('/shop')
  revalidatePath('/combo-mania')
  revalidatePath('/')
  if (slug) revalidatePath(`/product/${slug}`)
}

function cleanImage(value: unknown) {
  return cleanScalar({ name: 'image', label: 'Image', type: 'image', folder: 'media' }, value, '')
}

function toInt(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number) : NaN
}

export type ProductInput = Partial<Product>

// Validate a full product from the editor. Errors keyed by field (or
// "variants.i.field" / "attributes.i.field").
async function validateProduct(input: ProductInput, existingId?: string) {
  const errors: Record<string, string> = {}
  const name = String(input.name ?? '').trim().slice(0, 120)
  if (!name) errors.name = 'Add a product name.'

  const slug = slugify(String(input.slug || name))
  if (!slug) errors.slug = 'Add a product address.'
  else {
    const { data: clash } = await db().from('products').select('id').eq('slug', slug).maybeSingle()
    if (clash && clash.id !== existingId) errors.slug = 'Another product already uses this address.'
  }

  const category = PRODUCT_TYPES.includes(input.category as any) ? (input.category as Product['category']) : 'spice'

  const image = cleanImage(input.image_url)
  if (image.error) errors.image_url = image.error
  const images = (Array.isArray(input.images) ? input.images : []).slice(0, 10).map((url) => cleanImage(url).value as string).filter(Boolean)

  const videoUrl = String(input.video_url ?? '').trim()
  if (videoUrl && !/^https:\/\/\S+$/.test(videoUrl)) errors.video_url = 'Use a full link starting with https://'

  const accent = String(input.accent_color ?? '#E8730A').trim()
  const accentColor = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#E8730A'

  const attributes: ProductAttribute[] = (Array.isArray(input.attributes) ? input.attributes : []).slice(0, 20)
    .map((item) => ({ label: String(item?.label ?? '').trim().slice(0, 40), value: String(item?.value ?? '').trim().slice(0, 500) }))
    .filter((item) => item.label || item.value)
  attributes.forEach((item, index) => {
    if (!item.label) errors[`attributes.${index}.label`] = 'Add a label.'
    if (!item.value) errors[`attributes.${index}.value`] = 'Add a value.'
  })

  const stockMode: Product['stock_mode'] = input.stock_mode === 'per_variant' ? 'per_variant' : 'shared'
  const weights = new Set<number>()
  const variants: ProductVariant[] = (Array.isArray(input.variants) ? input.variants : []).slice(0, MAX_VARIANTS).map((variant, index) => {
    const weight = toInt(variant?.weight_grams)
    const price = Number(variant?.price)
    const mrp = Number(variant?.original_price) || price
    const stock = toInt(variant?.stock_qty ?? 0)
    if (!(weight >= 1 && weight <= 100000)) errors[`variants.${index}.weight_grams`] = 'Enter the weight in grams.'
    else if (weights.has(weight)) errors[`variants.${index}.weight_grams`] = 'Each pack size needs a different weight.'
    weights.add(weight)
    if (!(price >= 1 && price <= 1000000)) errors[`variants.${index}.price`] = 'Enter a price.'
    if (mrp < price) errors[`variants.${index}.original_price`] = 'MRP can’t be lower than the price.'
    if (stockMode === 'per_variant' && !(stock >= 0 && stock <= 1000000)) errors[`variants.${index}.stock_qty`] = 'Enter stock (0 or more).'
    const clean: ProductVariant = { weight_grams: weight, price: Math.round(price * 100) / 100, original_price: Math.round(mrp * 100) / 100 }
    const label = String(variant?.label ?? '').trim().slice(0, 30)
    const sku = String(variant?.sku ?? '').trim().slice(0, 40)
    if (label) clean.label = label
    if (sku) clean.sku = sku
    if (stockMode === 'per_variant') clean.stock_qty = Math.max(0, stock || 0)
    return clean
  })
  if (variants.length === 0) errors.variants = 'Add at least one pack size.'

  const tagsClean = (Array.isArray(input.tags) ? input.tags : []).map((tag) => String(tag).trim().toLowerCase())
  const packsFact = attributes.find((item) => item.label.toLowerCase() === 'combo packs')?.value ?? ''
  if (tagsClean.includes('combo') && packsFact) {
    const wanted = Array.from(new Set(packsFact.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean)))
    const { data: found } = await db().from('products').select('slug').in('slug', wanted)
    const have = new Set((found ?? []).map((row: any) => row.slug))
    if (wanted.some((item) => !have.has(item))) errors.combo_packs = 'One of the products inside this combo no longer exists.'
  }

  const sharedStock = toInt(input.stock_qty ?? 0)
  if (stockMode === 'shared' && !(sharedStock >= 0 && sharedStock <= 1000000)) errors.stock_qty = 'Enter stock (0 or more).'
  const stockQty = stockMode === 'per_variant' ? variants.reduce((sum, variant) => sum + (variant.stock_qty ?? 0), 0) : Math.max(0, sharedStock || 0)

  const { data: knownCategories } = await db().from('categories').select('id')
  const known = new Set((knownCategories ?? []).map((row: any) => row.id))
  const categoryIds = Array.from(new Set((input.category_ids ?? []).filter((id) => known.has(id))))

  const dateOrNull = (value: unknown, key: string) => {
    if (!value) return null
    const date = new Date(String(value))
    if (Number.isNaN(date.getTime())) { errors[key] = 'Enter a valid date and time.'; return null }
    return date.toISOString()
  }
  const publishAt = dateOrNull(input.publish_at, 'publish_at')
  const unpublishAt = dateOrNull(input.unpublish_at, 'unpublish_at')
  if (publishAt && unpublishAt && unpublishAt <= publishAt) errors.unpublish_at = 'Must be after the start time.'

  const payload = {
    name,
    slug,
    description: String(input.description ?? '').trim().slice(0, 4000),
    short_description: String(input.short_description ?? '').trim().slice(0, 300),
    category,
    tags: (Array.isArray(input.tags) ? input.tags : []).map((tag) => String(tag).trim().toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 20),
    badge: String(input.badge ?? '').trim().slice(0, 30) || null,
    is_bestseller: input.is_bestseller === true,
    accent_color: accentColor,
    image_url: (image.value as string) || '',
    images,
    video_url: videoUrl || null,
    attributes,
    category_ids: categoryIds,
    is_active: input.is_active === true,
    publish_at: publishAt,
    unpublish_at: unpublishAt,
    stock_mode: stockMode,
    stock_qty: stockQty,
    variants,
  }
  return { payload, errors }
}

export async function adminGetProduct(id: string): Promise<Product> {
  await requireAdminContext('products')
  const { data, error } = await db().from('products').select('*').eq('id', id).maybeSingle()
  if (error || !data) throw new Error('Product not found.')
  return data as Product
}

export async function adminSaveProduct(id: string, input: ProductInput): Promise<SaveResult<Product>> {
  const { actor } = await requireAdminContext('products')
  const { data: before } = await db().from('products').select('*').eq('id', id).maybeSingle()
  if (!before) return { ok: false, errors: {}, message: 'Product not found.' }

  const { payload, errors } = await validateProduct(input, id)
  if (Object.keys(errors).length) return { ok: false, errors, message: 'Please fix the highlighted fields.' }
  if (payload.is_active && !payload.image_url) return { ok: false, errors: { image_url: 'Add a main image before making the product visible.' }, message: 'Add a main image first.' }

  const { data, error } = await db().from('products').update(payload).eq('id', id).select('*').single()
  if (error) throw new Error(`Could not save: ${error.message}`)

  const changed = Object.keys(payload).filter((key) => JSON.stringify((before as any)[key]) !== JSON.stringify((payload as any)[key]))
  await logActivity(actor, {
    action: 'update',
    entityType: 'product',
    entityId: id,
    summary: `Updated "${payload.name}"${changed.length ? `: ${changed.join(', ')}` : ''}`,
    before: Object.fromEntries(changed.map((key) => [key, (before as any)[key]])),
    after: Object.fromEntries(changed.map((key) => [key, (payload as any)[key]])),
  })
  refreshStorefront(payload.slug)
  if (before.slug !== payload.slug) revalidatePath(`/product/${before.slug}`)
  return { ok: true, data: data as Product }
}

// One-click "In stock / Out of stock" switch. Only the Availability fact
// changes; stock numbers stay as they are.
export async function adminSetProductAvailability(productId: string, outOfStock: boolean): Promise<{ ok: true; attributes: ProductAttribute[] }> {
  const { actor } = await requireAdminContext('products')
  const { data: before } = await db().from('products').select('id, name, slug, attributes').eq('id', productId).maybeSingle()
  if (!before) throw new Error('Product not found.')
  const rest = ((before.attributes ?? []) as ProductAttribute[]).filter((item) => String(item.label ?? '').trim().toLowerCase() !== AVAILABILITY_LABEL.toLowerCase())
  const attributes = outOfStock ? [...rest, { label: AVAILABILITY_LABEL, value: OUT_OF_STOCK_VALUE }] : rest
  const { error } = await db().from('products').update({ attributes }).eq('id', productId)
  if (error) throw new Error('Could not save: ' + error.message)
  await logActivity(actor, { action: 'update', entityType: 'product', entityId: productId, summary: 'Marked "' + before.name + '" as ' + (outOfStock ? 'out of stock' : 'in stock'), before: { attributes: before.attributes }, after: { attributes } })
  refreshStorefront(before.slug)
  revalidatePath('/combo-mania')
  return { ok: true, attributes }
}

// New products start hidden with the standard three pack sizes.
export async function adminCreateProduct(name: string): Promise<{ id: string }> {
  const { actor } = await requireAdminContext('products')
  const cleanName = name.trim().slice(0, 120)
  if (!cleanName) throw new Error('Add a product name.')
  let slug = slugify(cleanName)
  const { data: clash } = await db().from('products').select('id').eq('slug', slug).maybeSingle()
  if (clash) slug = `${slug}-${Date.now().toString(36).slice(-4)}`

  const { data, error } = await db().from('products').insert({
    name: cleanName,
    slug,
    description: '',
    short_description: '',
    category: 'spice',
    accent_color: '#E8730A',
    tags: [],
    image_url: '',
    is_active: false,
    stock_qty: 0,
    variants: [
      { weight_grams: 200, price: 120, original_price: 150 },
      { weight_grams: 500, price: 300, original_price: 375 },
      { weight_grams: 1000, price: 600, original_price: 750 },
    ],
  }).select('id').single()
  if (error) throw new Error(`Could not create the product: ${error.message}`)

  await logActivity(actor, { action: 'create', entityType: 'product', entityId: data.id, summary: `Created product "${cleanName}" (hidden)` })
  revalidatePath('/admin/products')
  return { id: data.id }
}

export async function adminDuplicateProduct(id: string): Promise<{ id: string }> {
  const { actor } = await requireAdminContext('products')
  const { data: source } = await db().from('products').select('*').eq('id', id).maybeSingle()
  if (!source) throw new Error('Product not found.')
  const { id: _id, created_at: _created, updated_at: _updated, ...rest } = source
  const name = `${source.name} (copy)`.slice(0, 120)
  const slug = `${source.slug}-copy-${Date.now().toString(36).slice(-4)}`
  const { data, error } = await db().from('products').insert({ ...rest, name, slug, is_active: false, is_bestseller: false, archived_at: null }).select('id').single()
  if (error) throw new Error(`Could not duplicate: ${error.message}`)
  await logActivity(actor, { action: 'duplicate', entityType: 'product', entityId: data.id, summary: `Duplicated "${source.name}" (copy is hidden)` })
  revalidatePath('/admin/products')
  return { id: data.id }
}

// Archive hides a product everywhere but keeps it for past orders.
export async function adminArchiveProduct(id: string, archive: boolean) {
  const { actor } = await requireAdminContext('products')
  const { data, error } = await db()
    .from('products')
    .update(archive ? { archived_at: new Date().toISOString(), is_active: false } : { archived_at: null })
    .eq('id', id)
    .select('name, slug')
    .single()
  if (error) throw new Error(`Could not update: ${error.message}`)
  await logActivity(actor, { action: archive ? 'archive' : 'unarchive', entityType: 'product', entityId: id, summary: `${archive ? 'Archived' : 'Restored'} "${data.name}"` })
  refreshStorefront(data.slug)
}

// Permanent delete is only possible for products that were never ordered.
export async function adminDeleteProduct(id: string) {
  const { actor } = await requireAdminContext('products')
  const { count } = await db().from('order_items').select('id', { count: 'exact', head: true }).eq('product_id', id)
  if (count) throw new Error(`This product appears in ${count} past order line${count === 1 ? '' : 's'}, so it can't be deleted. Archive it instead.`)
  const { data, error } = await db().from('products').delete().eq('id', id).select('name, slug').single()
  if (error) throw new Error(`Could not delete: ${error.message}`)
  await logActivity(actor, { action: 'delete', entityType: 'product', entityId: id, summary: `Deleted "${data.name}"`, before: data })
  refreshStorefront(data.slug)
}

// ============================================
// CATEGORIES
// ============================================

export async function adminListCategories(): Promise<Array<Category & { product_count: number }>> {
  await requireAdminContext('products')
  const [{ data: categories, error }, { data: products }] = await Promise.all([
    db().from('categories').select('*').order('sort_order').order('name'),
    db().from('products').select('category_ids'),
  ])
  if (error) throw new Error(`Could not load categories: ${error.message}`)
  const counts = new Map<string, number>()
  for (const product of products ?? []) for (const id of product.category_ids ?? []) counts.set(id, (counts.get(id) ?? 0) + 1)
  return (categories ?? []).map((category: Category) => ({ ...category, product_count: counts.get(category.id) ?? 0 }))
}

export async function adminSaveCategory(input: Partial<Category>): Promise<SaveResult<Category>> {
  const { actor } = await requireAdminContext('products')
  const errors: Record<string, string> = {}
  const name = String(input.name ?? '').trim().slice(0, 60)
  if (!name) errors.name = 'Add a name.'
  const slug = slugify(String(input.slug || name))
  if (!slug) errors.slug = 'Add an address.'
  const image = cleanImage(input.image_url)
  if (image.error) errors.image_url = image.error

  let parentId = input.parent_id || null
  if (parentId) {
    if (parentId === input.id) errors.parent_id = 'A category can’t be inside itself.'
    else {
      // Prevent loops: the chosen parent must not be inside this category.
      const { data: all } = await db().from('categories').select('id, parent_id')
      const byId = new Map((all ?? []).map((row: any) => [row.id, row.parent_id]))
      let cursor: string | null = parentId
      for (let depth = 0; cursor && depth < 20; depth += 1) {
        if (cursor === input.id) { errors.parent_id = 'That would put the category inside itself.'; break }
        cursor = (byId.get(cursor) as string | null) ?? null
      }
      if (!byId.has(parentId)) parentId = null
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors, message: 'Please fix the highlighted fields.' }

  const payload = {
    name,
    slug,
    parent_id: parentId,
    description: String(input.description ?? '').trim().slice(0, 300) || null,
    image_url: (image.value as string) || null,
    sort_order: toInt(input.sort_order) || 0,
    is_active: input.is_active !== false,
  }
  const query = input.id ? db().from('categories').update(payload).eq('id', input.id) : db().from('categories').insert(payload)
  const { data, error } = await query.select('*').single()
  if (error) {
    if (error.code === '23505') return { ok: false, errors: { slug: 'Another category already uses this address.' }, message: 'Address already used.' }
    throw new Error(`Could not save: ${error.message}`)
  }
  await logActivity(actor, { action: input.id ? 'update' : 'create', entityType: 'category', entityId: data.id, summary: `Saved category "${name}"`, after: payload })
  refreshStorefront()
  return { ok: true, data: data as Category }
}

export async function adminDeleteCategory(id: string) {
  const { actor } = await requireAdminContext('products')
  const { data: products } = await db().from('products').select('id, category_ids').contains('category_ids', [id])
  for (const product of products ?? []) {
    await db().from('products').update({ category_ids: (product.category_ids ?? []).filter((value: string) => value !== id) }).eq('id', product.id)
  }
  const { data, error } = await db().from('categories').delete().eq('id', id).select('name').single()
  if (error) throw new Error(`Could not delete: ${error.message}`)
  await logActivity(actor, { action: 'delete', entityType: 'category', entityId: id, summary: `Deleted category "${data.name}" (removed from ${products?.length ?? 0} products)` })
  refreshStorefront()
}

// ============================================
// CSV EXPORT / IMPORT (one row per pack size)
// ============================================

const CSV_COLUMNS = [
  'product_slug', 'product_name', 'type', 'categories', 'visible', 'bestseller', 'badge', 'stock_mode', 'shared_stock',
  'weight_grams', 'pack_label', 'sku', 'price', 'mrp', 'pack_stock', 'short_description',
] as const

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i]
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i += 1 }
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((cells) => cells.some((value) => value.trim()))
}

export async function adminExportProductsCsv(): Promise<string> {
  const { actor } = await requireAdminContext('products')
  const [{ data: products }, { data: categories }] = await Promise.all([
    db().from('products').select('*').is('archived_at', null).order('name'),
    db().from('categories').select('id, slug'),
  ])
  const slugById = new Map((categories ?? []).map((row: any) => [row.id, row.slug]))
  const lines = [CSV_COLUMNS.join(',')]
  for (const product of (products ?? []) as Product[]) {
    for (const variant of product.variants ?? []) {
      lines.push([
        product.slug, product.name, product.category, (product.category_ids ?? []).map((id) => slugById.get(id)).filter(Boolean).join('|'),
        product.is_active ? 'yes' : 'no', product.is_bestseller ? 'yes' : 'no', product.badge ?? '', product.stock_mode ?? 'shared',
        product.stock_mode === 'per_variant' ? '' : product.stock_qty, variant.weight_grams, variant.label ?? '', variant.sku ?? '',
        variant.price, variant.original_price, product.stock_mode === 'per_variant' ? variant.stock_qty ?? 0 : '', product.short_description ?? '',
      ].map(csvCell).join(','))
    }
  }
  await logActivity(actor, { action: 'export', entityType: 'product', summary: `Exported ${products?.length ?? 0} products to CSV` })
  return '\uFEFF' + lines.join('\r\n')
}

type ImportPlan = {
  creates: Array<{ slug: string; name: string; packs: number }>
  updates: Array<{ slug: string; name: string; changes: string[] }>
  errors: string[]
  rows: number
}

async function planImport(csv: string) {
  const rows = parseCsv(csv)
  const plan: ImportPlan = { creates: [], updates: [], errors: [], rows: Math.max(0, rows.length - 1) }
  if (rows.length < 2) { plan.errors.push('The file has no product rows.'); return { plan, products: new Map<string, ProductInput & { _new?: boolean }>() } }

  const header = rows[0].map((cell) => cell.trim().toLowerCase())
  const col = (name: string) => header.indexOf(name)
  for (const required of ['product_slug', 'weight_grams', 'price']) {
    if (col(required) < 0) plan.errors.push(`Missing column "${required}". Export a CSV first to get the right columns.`)
  }
  if (plan.errors.length) return { plan, products: new Map() }

  const [{ data: existing }, { data: categories }] = await Promise.all([
    db().from('products').select('*'),
    db().from('categories').select('id, slug'),
  ])
  const bySlug = new Map((existing ?? []).map((product: Product) => [product.slug, product]))
  const categoryBySlug = new Map((categories ?? []).map((row: any) => [row.slug, row.id]))
  const products = new Map<string, ProductInput & { _new?: boolean }>()
  const get = (cells: string[], name: string) => (col(name) >= 0 ? (cells[col(name)] ?? '').trim() : undefined)
  const yes = (value: string | undefined) => (value === undefined ? undefined : /^(yes|y|true|1)$/i.test(value))

  rows.slice(1).forEach((cells, index) => {
    const line = index + 2
    const slug = slugify(get(cells, 'product_slug') ?? '')
    if (!slug) { plan.errors.push(`Row ${line}: product_slug is empty.`); return }
    const current = products.get(slug) ?? (bySlug.has(slug) ? { ...(bySlug.get(slug) as Product), variants: [...((bySlug.get(slug) as Product).variants ?? [])] } : { _new: true, slug, name: '', variants: [], is_active: false, category: 'spice', tags: [], category_ids: [] })

    const name = get(cells, 'product_name'); if (name) current.name = name
    const type = get(cells, 'type'); if (type && PRODUCT_TYPES.includes(type as any)) current.category = type as Product['category']
    const visible = yes(get(cells, 'visible')); if (visible !== undefined && get(cells, 'visible') !== '') current.is_active = visible
    const best = yes(get(cells, 'bestseller')); if (best !== undefined && get(cells, 'bestseller') !== '') current.is_bestseller = best
    const badge = get(cells, 'badge'); if (badge !== undefined) current.badge = badge || null
    const mode = get(cells, 'stock_mode'); if (mode === 'per_variant' || mode === 'shared') current.stock_mode = mode
    const shared = get(cells, 'shared_stock'); if (shared) current.stock_qty = Number(shared)
    const shortText = get(cells, 'short_description'); if (shortText !== undefined && shortText !== '') current.short_description = shortText
    const cats = get(cells, 'categories')
    if (cats !== undefined && cats !== '') {
      const ids = cats.split('|').map((value) => value.trim()).filter(Boolean).map((value) => {
        const id = categoryBySlug.get(value)
        if (!id) plan.errors.push(`Row ${line}: unknown category "${value}".`)
        return id
      }).filter(Boolean) as string[]
      current.category_ids = ids
    }

    const weight = toInt(get(cells, 'weight_grams'))
    if (!(weight >= 1)) { plan.errors.push(`Row ${line}: weight_grams must be a number of grams.`); products.set(slug, current); return }
    const variants = current.variants ?? []
    const at = variants.findIndex((variant) => variant.weight_grams === weight)
    const variant: ProductVariant = at >= 0 ? { ...variants[at] } : { weight_grams: weight, price: 0, original_price: 0 }
    const price = get(cells, 'price'); if (price) variant.price = Number(price)
    const mrp = get(cells, 'mrp'); if (mrp) variant.original_price = Number(mrp)
    if (!variant.original_price) variant.original_price = variant.price
    const label = get(cells, 'pack_label'); if (label !== undefined) variant.label = label || undefined
    const sku = get(cells, 'sku'); if (sku !== undefined) variant.sku = sku || undefined
    const packStock = get(cells, 'pack_stock'); if (packStock) variant.stock_qty = Number(packStock)
    if (at >= 0) variants[at] = variant
    else variants.push(variant)
    current.variants = variants
    products.set(slug, current)
  })

  for (const [slug, product] of Array.from(products)) {
    const { errors } = await validateProduct(product, product._new ? undefined : (product as Product).id)
    const messages = Object.entries(errors).filter(([key]) => key !== 'image_url').map(([key, message]) => `${product.name || slug}: ${key.replace(/\./g, ' ')} – ${message}`)
    plan.errors.push(...messages)
    if (product._new) {
      if (!product.name) plan.errors.push(`${slug}: new products need a product_name.`)
      plan.creates.push({ slug, name: product.name || slug, packs: product.variants?.length ?? 0 })
    } else {
      const before = bySlug.get(slug) as Product
      const changes = (['name', 'category', 'is_active', 'is_bestseller', 'badge', 'stock_mode', 'stock_qty', 'short_description', 'category_ids', 'variants'] as const)
        .filter((key) => JSON.stringify((before as any)[key] ?? null) !== JSON.stringify((product as any)[key] ?? null))
      if (changes.length) plan.updates.push({ slug, name: product.name || slug, changes: changes.map((key) => (key === 'variants' ? 'pack sizes / prices / stock' : key.replace(/_/g, ' '))) })
    }
  }
  return { plan, products }
}

export async function adminPreviewProductImport(csv: string): Promise<ImportPlan> {
  await requireAdminContext('products')
  if (csv.length > 2_000_000) throw new Error('The file is too large (2 MB maximum).')
  return (await planImport(csv)).plan
}

export async function adminApplyProductImport(csv: string): Promise<{ created: number; updated: number }> {
  const { actor } = await requireAdminContext('products')
  if (csv.length > 2_000_000) throw new Error('The file is too large (2 MB maximum).')
  const { plan, products } = await planImport(csv)
  if (plan.errors.length) throw new Error('Fix the errors in the file and preview again.')

  let created = 0
  let updated = 0
  for (const [slug, product] of Array.from(products)) {
    const isNew = product._new
    const existingId = isNew ? undefined : (product as Product).id
    if (!isNew && !plan.updates.some((item) => item.slug === slug)) continue
    const { payload } = await validateProduct(product, existingId)
    if (isNew) {
      const { error } = await db().from('products').insert({ ...payload, is_active: false, image_url: payload.image_url || '' })
      if (error) throw new Error(`${slug}: ${error.message}`)
      created += 1
    } else {
      // A visible product must keep an image; imports never remove it.
      const { error } = await db().from('products').update({ ...payload, is_active: payload.is_active && Boolean(payload.image_url) }).eq('id', existingId)
      if (error) throw new Error(`${slug}: ${error.message}`)
      updated += 1
    }
  }
  await logActivity(actor, { action: 'import', entityType: 'product', summary: `Imported products from CSV: ${created} created, ${updated} updated`, after: { creates: plan.creates, updates: plan.updates } })
  refreshStorefront()
  return { created, updated }
}
