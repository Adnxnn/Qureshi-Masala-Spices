import 'server-only'
import { logActivity } from './activity'
import { getConfigGroup, withDefaults } from './config-registry'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { COMBO_PACKS_LABEL, COMBO_TYPE_LABEL, COMBO_WEIGHT } from './combos'
// One-time set-up of Combo Mania on the live store:
// 1) adds the eight Combo Mania products (or updates them if they exist),
//    turning the earlier "The Chicken Feast Combo" into Murgh Mania Combo,
// 2) makes sure "Combo Mania" is in the top menu.
// It runs once (remembered in site_config) so the owner can later change
// prices, pictures or texts in Admin -> Products without them coming back.
const FLAG_KEY = 'seed_combo_mania_v2'
const OLD_SLUG = 'the-chicken-feast-combo'
const KEBAB = 'chicken-kebab-masala'
const CHICKEN = 'chicken-masala'
const BIRYANI = 'biryani-masala-veg-non-veg'
const BBQ = 'chicken-barbecue-masala'
const FISH_FRY = 'fish-fry-masala'
const FISH_CURRY = 'fish-curry-masala'
type Seed = { name: string; slug: string; type: string; packs: string[]; price: number; badge?: string; featured?: boolean; short: string; description: string; tags: string[] }
// Launch prices: Rs 129. The two combos without Chicken Kebab Masala (our
// lowest-priced pack) are Rs 139, because their four packs cost more singly.
const COMBOS: Seed[] = [
  { name: 'Murgh Mania Combo', slug: 'murgh-mania-combo', type: 'Chicken Special', packs: [KEBAB, CHICKEN, BIRYANI, BBQ], price: 129, badge: 'Bestseller', featured: true, tags: ['chicken', 'kebab', 'biryani', 'barbecue'],
    short: 'Four chicken favourites: kebab, curry, biryani and barbecue.',
    description: 'The ultimate chicken lover’s box. Chicken Kebab Masala for juicy starters, Chicken Masala for a rich everyday curry, Biryani Masala for a festive biryani and Chicken BBQ Masala for smoky grills. Four favourites, one delicious deal.' },
  { name: 'Chicken & Coastal Combo', slug: 'chicken-coastal-combo', type: 'Chicken & Fish Special', packs: [KEBAB, CHICKEN, FISH_FRY, FISH_CURRY], price: 129, tags: ['chicken', 'fish', 'seafood', 'kebab'],
    short: 'Chicken kebab and curry, plus coastal fish fry and fish curry.',
    description: 'The best of both worlds. Chicken Kebab Masala and Chicken Masala for your chicken days, Fish Fry Masala and Fish Curry Masala for coastal-style seafood. One box for every non-veg craving.' },
  { name: 'Biryani & Coastal Feast', slug: 'biryani-coastal-feast', type: 'Mixed Special', packs: [BIRYANI, CHICKEN, FISH_FRY, FISH_CURRY], price: 139, tags: ['biryani', 'chicken', 'fish', 'seafood'],
    short: 'Biryani and chicken curry with fish fry and fish curry.',
    description: 'A feast on the table. Biryani Masala for a fragrant biryani, Chicken Masala for a hearty curry, and Fish Fry and Fish Curry Masala for a coastal spread. Perfect for weekend family meals.' },
  { name: 'Grill & Fry Combo', slug: 'grill-fry-combo', type: 'Grill & Seafood', packs: [KEBAB, BBQ, FISH_FRY, FISH_CURRY], price: 129, badge: 'Seafood Special', tags: ['grill', 'kebab', 'barbecue', 'fish', 'seafood'],
    short: 'Kebab and BBQ for the grill, fish fry and fish curry for the pan.',
    description: 'For the grill master and the seafood lover. Chicken Kebab Masala and Chicken BBQ Masala bring smoky, charred flavour, while Fish Fry Masala and Fish Curry Masala cover crispy fry and a tangy curry.' },
  { name: 'Royal Non-Veg Feast', slug: 'royal-non-veg-feast', type: 'Mixed Special', packs: [BIRYANI, KEBAB, CHICKEN, FISH_CURRY], price: 129, tags: ['biryani', 'kebab', 'chicken', 'fish'],
    short: 'Biryani, kebab and chicken curry with a coastal fish curry.',
    description: 'A royal spread at home. Biryani Masala for the centrepiece, Chicken Kebab Masala for starters, Chicken Masala for a rich gravy and Fish Curry Masala for a coastal touch.' },
  { name: 'BBQ & Seafood Special', slug: 'bbq-seafood-special', type: 'Chicken & Seafood', packs: [BBQ, KEBAB, FISH_FRY, FISH_CURRY], price: 129, tags: ['barbecue', 'kebab', 'fish', 'seafood', 'grill'],
    short: 'Smoky BBQ and kebab with crispy fish fry and fish curry.',
    description: 'Made for parties and get-togethers. Chicken BBQ Masala and Chicken Kebab Masala for the grill, Fish Fry Masala and Fish Curry Masala for seafood lovers.' },
  { name: 'The Family Feast Combo', slug: 'family-feast-combo', type: 'Family Special', packs: [BIRYANI, CHICKEN, BBQ, FISH_FRY], price: 139, badge: 'Value Combo', tags: ['biryani', 'chicken', 'barbecue', 'fish', 'family'],
    short: 'Biryani, chicken curry, BBQ and fish fry for the whole family.',
    description: 'Something for everyone at the table. Biryani Masala, Chicken Masala, Chicken BBQ Masala and Fish Fry Masala: a full family menu from one box.' },
  { name: 'Non-Veg Masala Masti', slug: 'non-veg-masala-masti', type: 'Mixed Special', packs: [KEBAB, BIRYANI, BBQ, FISH_CURRY], price: 129, tags: ['kebab', 'biryani', 'barbecue', 'fish'],
    short: 'Kebab, biryani, BBQ and fish curry: four non-veg favourites.',
    description: 'Four bold flavours for non-veg lovers. Chicken Kebab Masala, Biryani Masala, Chicken BBQ Masala and Fish Curry Masala, ready for starters, mains and everything in between.' },
]
let finished = false
let running: Promise<void> | null = null
async function run() {
  const db = createAdminSupabaseClient() as any
  const { data: flag } = await db.from('site_config').select('key').eq('key', FLAG_KEY).maybeSingle()
  if (flag) { finished = true; return }
  const { data: comboCategory } = await db.from('categories').select('id').eq('slug', 'combo-mania').maybeSingle()
  const ids: string[] = []
  for (const combo of COMBOS) {
    const row = {
      name: combo.name,
      slug: combo.slug,
      description: combo.description,
      short_description: combo.short,
      category: combo.packs.some((slug) => slug.startsWith('fish-')) && !combo.packs.some((slug) => slug.startsWith('chicken')) ? 'seafood' : 'chicken',
      tags: ['combo', 'combo-mania', ...combo.tags],
      badge: combo.badge ?? null,
      is_bestseller: combo.featured === true,
      image_url: `/images/combos/${combo.slug}.png`,
      images: [],
      attributes: [
        { label: COMBO_PACKS_LABEL, value: combo.packs.join(', ') },
        { label: COMBO_TYPE_LABEL, value: combo.type },
      ],
      // Price only; MRP equals the price, so no discount is claimed until the owner enters a real MRP.
      variants: [{ weight_grams: COMBO_WEIGHT, label: '4 packs', price: combo.price, original_price: combo.price }],
      stock_mode: 'shared',
      stock_qty: 500,
      is_active: true,
      category_ids: comboCategory?.id ? [comboCategory.id] : [],
    }
    // Reuse the product with this address, or (for Murgh Mania) the earlier Chicken Feast Combo, so nothing is duplicated.
    const { data: existing } = await db.from('products').select('id').in('slug', combo.slug === 'murgh-mania-combo' ? [combo.slug, OLD_SLUG] : [combo.slug]).order('created_at').limit(1).maybeSingle()
    const result = existing
      ? await db.from('products').update(row).eq('id', existing.id).select('id').single()
      : await db.from('products').insert(row).select('id').single()
    if (result.error) throw new Error(`could not save ${combo.name}: ${result.error.message}`)
    ids.push(result.data.id)
  }
  // "Combo Mania" in the top menu, right after the shop link.
  const group = getConfigGroup('header')!
  const { data: headerRow } = await db.from('site_config').select('value').eq('key', 'header').maybeSingle()
  const header = withDefaults(group, headerRow?.value) as { logo_url: string; menu: Array<{ label: string; href: string }> }
  const menu = Array.isArray(header.menu) ? [...header.menu] : []
  if (!menu.some((item) => item.href === '/combo-mania')) {
    const shopIndex = menu.findIndex((item) => item.href === '/shop')
    menu.splice(shopIndex >= 0 ? shopIndex + 1 : 0, 0, { label: 'Combo Mania', href: '/combo-mania' })
    await db.from('site_config').upsert({ key: 'header', value: { ...header, menu: menu.slice(0, 12) }, published_at: new Date().toISOString() }, { onConflict: 'key' })
  }
  await db.from('site_config').upsert({ key: FLAG_KEY, value: { done: true, product_ids: ids, at: new Date().toISOString() }, published_at: new Date().toISOString() }, { onConflict: 'key' })
  await logActivity({ id: '', email: 'Website set-up', role: 'owner' }, {
    action: 'create',
    entityType: 'product',
    entityId: ids[0] ?? null,
    summary: 'Added the 8 Combo Mania combos (Rs 129 / Rs 139). Change prices, pictures or packs in Products.',
  })
  finished = true
}
// Safe to call often: after the first success it does nothing.
export async function ensureComboMania() {
  if (finished || !process.env.SUPABASE_SERVICE_ROLE_KEY) return
  running ??= run().catch((error) => { console.error('[combo-seed]', error); running = null })
  await running
}
