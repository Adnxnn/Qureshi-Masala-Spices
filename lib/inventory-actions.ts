'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { buildInventoryLines, type InventoryLine } from './inventory'
import { loadInventorySettings } from './inventory-alerts'
import { getSiteConfig } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'

const db = () => createAdminSupabaseClient() as any

async function loadLines(): Promise<InventoryLine[]> {
  const [{ data: products, error }, settings, inventory] = await Promise.all([
    db().from('products').select('id, name, is_active, stock_mode, stock_qty, variants, archived_at').order('name'),
    loadInventorySettings(),
    getSiteConfig('inventory'),
  ])
  if (error) throw new Error(`Could not load products: ${error.message}`)
  return buildInventoryLines(products ?? [], settings, inventory.low_stock_default)
}

export async function adminGetInventory(): Promise<InventoryLine[]> {
  await requireAdminContext('products')
  return loadLines()
}

export async function adminGetLowStock(): Promise<InventoryLine[]> {
  await requireAdminContext('products')
  return (await loadLines()).filter((line) => line.productActive && line.status !== 'ok').sort((a, b) => a.stock - b.stock)
}

const ADJUST_ERRORS: Record<string, string> = {
  NEGATIVE_STOCK: 'Stock can’t go below 0.',
  PACK_NOT_FOUND: 'That pack size no longer exists. Refresh the page.',
  PRODUCT_NOT_FOUND: 'Product not found.',
}

// Set or change one stock number, with a reason that goes into the stock history.
export async function adminAdjustStock(input: { productId: string; weightGrams: number; mode: 'set' | 'add'; quantity: number; reason: string; note?: string }) {
  const { actor } = await requireAdminContext('products')
  const quantity = Math.trunc(Number(input.quantity))
  if (!Number.isFinite(quantity) || Math.abs(quantity) > 1_000_000) throw new Error('Enter a whole number.')
  if (input.mode === 'set' && quantity < 0) throw new Error('Stock can’t go below 0.')
  const reason = String(input.reason ?? '').trim().slice(0, 60) || 'Manual adjustment'
  const note = String(input.note ?? '').trim().slice(0, 300)
  const { data, error } = await db().rpc('admin_adjust_stock', {
    p_product_id: input.productId,
    p_weight_grams: Math.trunc(Number(input.weightGrams)) || 0,
    p_mode: input.mode === 'set' ? 'set' : 'add',
    p_qty: quantity,
    p_reason: reason,
    p_note: note || null,
    p_actor_email: actor.email,
  })
  if (error) {
    const code = Object.keys(ADJUST_ERRORS).find((key) => error.message?.includes(key))
    throw new Error(code ? ADJUST_ERRORS[code] : `Could not update stock: ${error.message}`)
  }
  await logActivity(actor, {
    action: 'stock',
    entityType: 'product',
    entityId: input.productId,
    summary: `${input.mode === 'set' ? 'Set' : quantity >= 0 ? 'Added' : 'Removed'} stock${input.mode === 'set' ? ` to ${quantity}` : ` ${Math.abs(quantity)}`}${input.weightGrams ? ` (${input.weightGrams} g pack)` : ''}: ${reason}`,
    after: { stock: data, reason, note },
  })
  revalidatePath('/admin/inventory')
  revalidatePath('/admin/products')
  revalidatePath('/shop')
  return { stock: Number(data) }
}

// Cost price and custom low-stock level for one line. Blank clears the value.
export async function adminSaveInventorySetting(input: { productId: string; weightGrams: number; costPrice: string | number | null; lowStockThreshold: string | number | null }) {
  const { actor } = await requireAdminContext('products')
  const parse = (value: unknown, max: number, decimals: boolean) => {
    if (value === null || value === undefined || String(value).trim() === '') return null
    const number = Number(value)
    if (!Number.isFinite(number) || number < 0 || number > max) throw new Error('Enter a number of 0 or more.')
    return decimals ? Math.round(number * 100) / 100 : Math.floor(number)
  }
  const row = {
    product_id: input.productId,
    weight_grams: Math.trunc(Number(input.weightGrams)) || 0,
    cost_price: parse(input.costPrice, 1_000_000, true),
    low_stock_threshold: parse(input.lowStockThreshold, 100_000, false),
    updated_at: new Date().toISOString(),
  }
  const { error } = await db().from('inventory_settings').upsert(row, { onConflict: 'product_id,weight_grams' })
  if (error) throw new Error(`Could not save: ${error.message}`)
  await logActivity(actor, {
    action: 'update',
    entityType: 'product',
    entityId: input.productId,
    summary: `Updated cost price / low-stock level${row.weight_grams ? ` (${row.weight_grams} g pack)` : ''}`,
    after: row,
  })
  revalidatePath('/admin/inventory')
  return { ok: true }
}

export type StockMovement = {
  id: number
  created_at: string
  product_id: string | null
  product_name: string
  weight_grams: number
  change: number
  stock_after: number
  reason: string
  note: string | null
  actor_email: string | null
}

export async function adminGetStockMovements(options: { productId?: string; limit?: number } = {}): Promise<StockMovement[]> {
  await requireAdminContext('products')
  let query = db().from('stock_movements').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(Math.min(500, options.limit ?? 200))
  if (options.productId) query = query.eq('product_id', options.productId)
  const { data, error } = await query
  if (error) throw new Error(`Could not load stock history: ${error.message}`)
  return data ?? []
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export async function adminExportInventoryCsv(): Promise<string> {
  await requireAdminContext('products')
  const lines = await loadLines()
  const header = ['product', 'pack', 'stock', 'low_stock_level', 'status', 'cost_price', 'stock_value', 'sell_price']
  const rows = lines.map((line) => [line.productName, line.packLabel || 'All sizes (shared stock)', line.stock, line.threshold, line.status, line.costPrice ?? '', line.value ?? '', line.sellPrice ?? ''].map(csvCell).join(','))
  return [header.join(','), ...rows].join('\n')
}
