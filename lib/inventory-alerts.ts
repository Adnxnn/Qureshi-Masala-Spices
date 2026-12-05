import 'server-only'
import type { Product } from '@/types'
import { linesCrossingLow, type InventorySetting } from './inventory'
import { getSiteConfig } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { button, emailLayout, eyebrow, heading, itemsTable, paragraph } from './email-layout'


export async function loadInventorySettings(productIds?: string[]): Promise<InventorySetting[]> {
  let query = (createAdminSupabaseClient() as any).from('inventory_settings').select('product_id, weight_grams, cost_price, low_stock_threshold')
  if (productIds) query = query.in('product_id', productIds)
  const { data, error } = await query
  // Before the inventory migration runs the table is missing: use defaults.
  if (error) return []
  return data ?? []
}

// Emails the store when an order takes a pack to its low-stock level.
// Never throws into checkout; the caller also catches.
export async function sendLowStockAlerts(
  productsBefore: Product[],
  items: Array<{ product_id: string; variant_weight_grams: number; quantity: number }>,
) {
  const [inventory, business] = await Promise.all([getSiteConfig('inventory'), getSiteConfig('business')])
  if (!inventory.email_alerts) return
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.ORDER_FROM_EMAIL?.trim()
  const to = business.contact_email?.trim()
  if (!apiKey || !from || !to) return

  const settings = await loadInventorySettings(productsBefore.map((product) => product.id))
  const lines = linesCrossingLow(productsBefore, items, settings, inventory.low_stock_default)
  if (!lines.length) return

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.qmsfoods.in').replace(/\/$/, '')
  const rows = lines.map((line) => `${line.productName}${line.packLabel ? ` (${line.packLabel})` : ''}: ${line.stock} left`)
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      subject: lines.length === 1 ? `Low stock: ${rows[0]}` : `Low stock: ${lines.length} items`,
      text: `These items are running low after a new order:\n\n${rows.join('\n')}\n\nUpdate stock: ${siteUrl}/admin/inventory?filter=low`,
      html: emailLayout({
        preheader: `${lines.length} item(s) are running low after a new order.`,
        body: `${eyebrow('Low stock')}${heading('Time to restock')}${paragraph('These items are running low after a new order:')}${itemsTable(lines.map((line) => ({ name: line.productName, detail: line.packLabel || 'All sizes', amount: `${line.stock} left` })))}<div style="height:24px;line-height:24px;">&nbsp;</div>${button('Update stock', `${siteUrl}/admin/inventory?filter=low`)}`,
      }),
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  })
  if (!response.ok) console.error('[low-stock] email rejected:', response.status, (await response.text()).slice(0, 300))
}
