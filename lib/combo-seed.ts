import 'server-only'
import { logActivity } from './activity'
import { getConfigGroup, withDefaults } from './config-registry'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { NAME_PICTURE_LABEL } from './combos'

// One-time set-up of Combo Mania on the live store:
// 1) adds "The Chicken Feast Combo" product (picture + name artwork),
// 2) adds "Combo Mania" to the top menu.
// It runs once (remembered in site_config) so the owner can later change or
// delete the product or menu item without it coming back.

const FLAG_KEY = 'seed_combo_mania_v1'
const COMBO_SLUG = 'the-chicken-feast-combo'
let finished = false
let running: Promise<void> | null = null

async function run() {
  const db = createAdminSupabaseClient() as any
  const { data: flag } = await db.from('site_config').select('key').eq('key', FLAG_KEY).maybeSingle()
  if (flag) { finished = true; return }

  // 1. The combo product. No price yet: it shows "Price coming soon" until the
  //    owner adds a pack with a price in Admin -> Products.
  const { data: existing } = await db.from('products').select('id').eq('slug', COMBO_SLUG).maybeSingle()
  let productId = existing?.id ?? null
  if (!existing) {
    const { data: created, error } = await db.from('products').insert({
      name: 'The Chicken Feast Combo',
      slug: COMBO_SLUG,
      description: 'Four of our best chicken masalas in one box: Chicken Kebab Masala, Chicken Masala, Biryani Masala and Chicken Barbecue Masala. Everything you need for a full chicken feast, from starters to biryani.',
      short_description: 'Chicken Kebab, Chicken Masala, Biryani and Chicken Barbecue masala',
      category: 'chicken',
      tags: ['combo', 'chicken', 'kebab', 'biryani', 'barbecue', 'gift'],
      badge: 'Combo',
      image_url: '/images/combos/chicken-feast-combo.png',
      images: [],
      attributes: [
        { label: NAME_PICTURE_LABEL, value: '/images/combos/chicken-feast-combo-name.png' },
        { label: 'In the box', value: 'Chicken Kebab Masala, Chicken Masala, Biryani Masala (chicken | mutton), Chicken Barbecue Masala' },
        { label: 'Good for', value: 'Kebabs, chicken curry, biryani and barbecue, a full chicken feast' },
      ],
      variants: [],
      stock_mode: 'shared',
      stock_qty: 0,
      is_active: true,
      category_ids: [],
    }).select('id').single()
    if (error) throw new Error(`could not add combo product: ${error.message}`)
    productId = created.id
  }

  // 2. "Combo Mania" in the top menu, right after the shop link.
  const group = getConfigGroup('header')!
  const { data: headerRow } = await db.from('site_config').select('value').eq('key', 'header').maybeSingle()
  const header = withDefaults(group, headerRow?.value) as { logo_url: string; menu: Array<{ label: string; href: string }> }
  const menu = Array.isArray(header.menu) ? [...header.menu] : []
  if (!menu.some((item) => item.href === '/combo-mania')) {
    const shopIndex = menu.findIndex((item) => item.href === '/shop')
    menu.splice(shopIndex >= 0 ? shopIndex + 1 : 0, 0, { label: 'Combo Mania', href: '/combo-mania' })
    await db.from('site_config').upsert({ key: 'header', value: { ...header, menu: menu.slice(0, 12) }, published_at: new Date().toISOString() }, { onConflict: 'key' })
  }

  await db.from('site_config').upsert({ key: FLAG_KEY, value: { done: true, product_id: productId, at: new Date().toISOString() }, published_at: new Date().toISOString() }, { onConflict: 'key' })
  await logActivity({ id: '', email: 'Website set-up', role: 'owner' }, {
    action: 'create',
    entityType: 'product',
    entityId: productId,
    summary: 'Added The Chicken Feast Combo (Combo Mania) and a Combo Mania link in the top menu. Add the price in Products to start selling it.',
  })
  finished = true
}

// Safe to call often: after the first success it does nothing.
export async function ensureComboMania() {
  if (finished || !process.env.SUPABASE_SERVICE_ROLE_KEY) return
  running ??= run().catch((error) => { console.error('[combo-seed]', error); running = null })
  await running
}
