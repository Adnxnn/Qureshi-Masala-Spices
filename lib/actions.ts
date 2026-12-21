'use server'
import { revalidatePath } from './revalidate'
import { createClient } from '@supabase/supabase-js'
import type { CartItem, User, OrderWithItems, PlaceOrderPayload, Product, ProductVariant, Database, PromoCode } from '@/types'
import { createServerSupabaseClient } from './supabaseServer'
import { unstable_cache } from 'next/cache'
import { CATALOG_TAG, createPublicClient } from './public-data'
import { calculateOrderTotal } from './utils'
import { getSiteConfig } from './site-config-server'
import { sendNewOrderWhatsAppAlert } from './whatsapp-server'
import { sendOrderEmails, sendOrderStatusEmail } from './order-emails'
import { sendLowStockAlerts } from './inventory-alerts'
import { ensureComboMania } from './combo-seed'
import { attachBundles, comboSlugs, isCombo, COMBO_WEIGHT } from './combos'
import { comboRemaining, isMarkedOutOfStock, isSoldOut, variantStock } from './stock'
import { applyDeal, applyStorefrontRules, getActiveDeal, getStoreSettings } from './store-settings'
import { formatWeight } from './product-utils'
import { getUpiConfig, isUpiConfigured, normaliseUtr, type PaymentStart } from './upi'
import { formatOrderNumber } from './order-number'
import { sendWhatsAppText, whatsAppAdminNumber } from './whatsapp-server'
import { requireAdminContext } from './admin-auth'
import { applyPromotions, type EngineResult } from './promotions'
import { loadActivePromotions, loadCustomerContext } from './promotions-server'
import { PACK_WEIGHTS } from '@/types'
import { logActivity } from './activity'

// ============================================
// ADMIN SUPABASE CLIENT (for orders bypassing RLS)
// ============================================
const createAdminSupabaseClient = () => {

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_URL is missing')
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  })
}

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

type PromoRedemptionRecord = PromoCodeRecord & {
  usage_id: string
}

function normalisePromoCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

function normaliseEmail(email: string) {
  return email.trim().toLowerCase()
}

function getEmailConfirmationUrl() {
  const configuredSiteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    'https://www.qmsfoods.in'

  try {
    return new URL('/auth/confirmed', configuredSiteUrl).toString()
  } catch {
    return 'https://www.qmsfoods.in/auth/confirmed'
  }
}

function normalisePhone(phone: string) {
  return phone.replace(/\D/g, '')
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

async function redeemPromoCode(
  supabase: ReturnType<typeof createAdminSupabaseClient>,
  code: string,
  user: User | null,
  customerData: { email: string; phone: string },
) {
  const { data, error } = await (supabase as any).rpc('redeem_promo_code', {
    p_code: normalisePromoCode(code),
    p_user_id: user?.id ?? null,
    p_customer_email: normaliseEmail(customerData.email),
    p_customer_phone: normalisePhone(customerData.phone),
  })

  if (error) {
    console.error('[redeemPromoCode]', error)
    throw new Error(`Unable to redeem promo code: ${error.message}`)
  }

  const record = (Array.isArray(data) ? data[0] : data) as
    | PromoRedemptionRecord
    | null

  if (!record) return null

  return {
    usageId: record.usage_id,
    promoCode: mapPromoCode(record),
  }
}

async function releasePromoCodeRedemption(
  supabase: ReturnType<typeof createAdminSupabaseClient>,
  usageId: string | null,
) {
  if (!usageId) return

  const { error } = await (supabase as any).rpc(
    'release_promo_code_redemption',
    { p_usage_id: usageId },
  )

  if (error) {
    console.error('[releasePromoCodeRedemption]', error)
  }
}

// Helper function to generate slugs
const generateSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// ============================================
// PRODUCTS
// ============================================
// Live on the storefront: active, not archived, inside its publish window.
function isVisibleProduct(product: Product, now = Date.now()) {
  if (!product.is_active || product.archived_at) return false
  if (product.publish_at && new Date(product.publish_at).getTime() > now) return false
  if (product.unpublish_at && new Date(product.unpublish_at).getTime() <= now) return false
  return true
}

// Active products, the same for every visitor: cached for a minute and refreshed
// at once whenever an admin or an order changes anything (lib/revalidate.ts).
const loadActiveProducts = unstable_cache(
  async (): Promise<Product[]> => {
    const { data, error } = await createPublicClient().from('products').select('*').eq('is_active', true).order('name')
    if (error) throw error
    return (data ?? []) as unknown as Product[]
  },
  ['active-products'],
  { tags: [CATALOG_TAG], revalidate: 60 },
)

export async function getProducts(): Promise<Product[]> {
  await ensureComboMania()
  const all = await loadActiveProducts()
  return attachBundles(applyStorefrontRules(all.filter((product) => isVisibleProduct(product)), await getStoreSettings()), all.filter((product) => isVisibleProduct(product)))
}

const loadProductRow = (slug: string) => unstable_cache(
  async () => {
    const { data, error } = await createPublicClient().from('products').select('*').eq('slug', slug).single()
    if (error) throw error
    return data as unknown as Product
  },
  ['product-row', slug],
  { tags: [CATALOG_TAG], revalidate: 60 },
)()

export async function getProductBySlug(slug: string) {
  const supabase = createServerSupabaseClient()
  const data = await loadProductRow(slug)
  if (!isVisibleProduct(data as Product)) return null
  const product = applyStorefrontRules([data as Product], await getStoreSettings())[0] ?? null
  if (!product || !isCombo(product) || comboSlugs(product).length === 0) return product
  // Combos: load the packs inside so the page can list them and check stock.
  const { data: parts } = await supabase.from('products').select('*').in('slug', comboSlugs(product))
  return attachBundles([product], ((parts ?? []) as Product[]).filter((part) => isVisibleProduct(part)))[0]
}

// Admin functions (the rest live in lib/admin-actions.ts, which enforces admin access)
export async function adminUpdateProductImage(productId: string, imageUrl: string) {
  const { supabase, actor } = await requireAdminContext('products')
  const { error } = await supabase.from('products').update({ image_url: imageUrl }).eq('id', productId)
  if (error) throw new Error(error.message)
  await logActivity(actor, { action: 'update', entityType: 'product', entityId: productId, summary: 'Changed a product image', after: { image_url: imageUrl } })
  revalidatePath('/admin/products')
  revalidatePath('/')
}

// ============================================
// USER AUTHENTICATION
// ============================================
export type AuthActionResult =
  | { success: true; requiresEmailConfirmation?: boolean }
  | { success: false; error: string }

type ProfileDetails = {
  full_name?: string
  phone?: string
  address?: string
  city?: string
  pincode?: string
}

function authErrorMessage(message: string) {
  const normalisedMessage = message.toLowerCase()

  if (normalisedMessage.includes('invalid login credentials')) {
    return 'The email or password is incorrect.'
  }

  if (normalisedMessage.includes('email not confirmed')) {
    return 'Please confirm your email before signing in.'
  }

  if (normalisedMessage.includes('already registered')) {
    return 'An account with this email already exists. Sign in instead.'
  }

  return 'We could not complete the sign-in request. Please try again.'
}

async function ensureUserProfile(
  authUser: {
    id: string
    email?: string | null
    phone?: string | null
    user_metadata?: Record<string, unknown>
  },
  details: ProfileDetails = {},
) {
  const adminSupabase = createAdminSupabaseClient()
  const metadata = authUser.user_metadata ?? {}
  const email = normaliseEmail(authUser.email ?? '') || null
  const fallbackName = email?.split('@')[0] || (authUser.phone ? `Customer ${authUser.phone.slice(-4)}` : 'Customer')

  const { data: existingProfile, error: existingProfileError } = await (
    adminSupabase as any
  )
    .from('users')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle()

  if (existingProfileError) {
    console.error('[ensureUserProfile] lookup failed', existingProfileError)
    return null
  }

  if (existingProfile) {
    return existingProfile as User
  }

  const { data, error } = await (adminSupabase as any)
    .from('users')
    .insert({
      id: authUser.id,
      email,
      full_name:
        details.full_name?.trim() ||
        (typeof metadata.full_name === 'string'
          ? metadata.full_name.trim()
          : '') ||
        fallbackName,
      phone:
        details.phone?.trim() ||
        authUser.phone ||
        (typeof metadata.phone === 'string' ? metadata.phone.trim() : ''),
      address: details.address?.trim() || null,
      city: details.city?.trim() || null,
      pincode: details.pincode?.trim() || null,
    })
    .select('*')
    .single()

  if (error) {
    console.error('[ensureUserProfile]', error)
    return null
  }

  return data as User
}

export async function getCurrentUser(): Promise<User | null> {
  const supabase = createServerSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    return null
  }

  try {
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()

    if (profileError) {
      console.warn('Error fetching user profile:', profileError)
      return null
    }

    if (userProfile) {
      return userProfile
    }

    // Repair older auth accounts that were created before their public profile
    // row. This runs with the server-only service role and never exposes admin
    // credentials to the browser.
    return ensureUserProfile(user)
  } catch (err) {
    console.error('Unexpected error in getCurrentUser:', err)
    return null
  }
}

export async function completeOtpSignIn(): Promise<AuthActionResult> {
  const profile = await getCurrentUser()
  if (!profile) {
    return { success: false, error: 'Your code was accepted, but we could not load your account. Please try again.' }
  }
  revalidatePath('/')
  revalidatePath('/account')
  return { success: true }
}

export async function registerUser(formData: {
  full_name: string
  email: string
  phone: string
  password: string
  address?: string
  city?: string
  pincode?: string
}): Promise<AuthActionResult> {
  const supabase = createServerSupabaseClient()
  const email = normaliseEmail(formData.email)

  if (!formData.full_name.trim() || !email || !formData.phone.trim()) {
    return { success: false, error: 'Name, email and phone number are required.' }
  }

  if (formData.password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters.' }
  }

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password: formData.password,
    options: {
      emailRedirectTo: getEmailConfirmationUrl(),
      data: {
        full_name: formData.full_name.trim(),
        phone: formData.phone.trim(),
      },
    },
  })

  if (authError) {
    return { success: false, error: authErrorMessage(authError.message) }
  }

  if (!authData.user || authData.user.identities?.length === 0) {
    return {
      success: false,
      error: 'An account with this email already exists. Sign in instead.',
    }
  }

  const profile = await ensureUserProfile(authData.user, formData)

  if (!profile) {
    return {
      success: false,
      error: 'Your account was created, but the profile could not be prepared. Please sign in and try again.',
    }
  }

  revalidatePath('/')

  return {
    success: true,
    requiresEmailConfirmation: !authData.session,
  }
}

export async function loginUser(formData: {
  email: string
  password: string
}): Promise<AuthActionResult> {
  const supabase = createServerSupabaseClient()

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normaliseEmail(formData.email),
    password: formData.password
  })

  if (error || !data.user) {
    return {
      success: false,
      error: authErrorMessage(error?.message ?? 'Unable to sign in'),
    }
  }

  const profile = await ensureUserProfile(data.user)
  if (!profile) {
    await supabase.auth.signOut()
    return {
      success: false,
      error: 'We could not load your account profile. Please try again.',
    }
  }

  revalidatePath('/')
  revalidatePath('/account')
  return { success: true }
}

async function isApprovedAdminEmail(email: string) {
  const { data, error } = await createAdminSupabaseClient()
    .from('users')
    .select('id')
    .eq('email', email)
    .eq('is_admin', true)
    .maybeSingle()
  if (error) {
    console.error('[admin OTP] admin lookup failed', error)
    return false
  }
  return Boolean(data)
}

export async function requestAdminLoginCode(emailInput: string): Promise<AuthActionResult> {
  const email = normaliseEmail(emailInput)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: 'Enter the email address of your admin account.' }
  }

  // Do not disclose whether an address has administrator access.
  const response: AuthActionResult = { success: true }
  try {
    if (!(await isApprovedAdminEmail(email))) return response
    const supabase = createServerSupabaseClient()
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${getEmailConfirmationUrl()}?flow=admin`,
      },
    })
    if (error) console.error('[admin OTP] delivery failed', error.message)
  } catch (error) {
    console.error('[admin OTP] request failed', error)
  }
  return response
}

export async function verifyAdminLoginCode(formData: {
  email: string
  code: string
}): Promise<AuthActionResult> {
  const email = normaliseEmail(formData.email)
  const code = formData.code.trim()
  if (!/^\d{6,8}$/.test(code)) {
    return { success: false, error: 'Enter the code sent to your admin email.' }
  }
  const supabase = createServerSupabaseClient()
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: 'email',
  })

  if (error || !data.user) {
    return {
      success: false,
      error: 'That code is incorrect or has expired. Request a new code and try again.',
    }
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('is_admin')
    .eq('id', data.user.id)
    .single()
  if (profileError || !profile?.is_admin || data.user.email?.toLowerCase() !== email) {
    await supabase.auth.signOut()
    return {
      success: false,
      error: 'This account does not have administrator access.',
    }
  }

  revalidatePath('/admin')
  return { success: true }
}

// The caller reloads the page afterwards so every part of the UI
// (header, cart prompts, account page) forgets the signed-in user at once.
export async function logoutUser() {
  const supabase = createServerSupabaseClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  return { success: true as const }
}

export async function updateUserProfile(formData: {
  full_name?: string
  phone?: string
  address?: string
  city?: string
  pincode?: string
}) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      console.warn('Cannot update profile: user not logged in')
      return { success: false, error: 'Please sign in again to update your profile.' }
    }

    // Only copy the fields a customer may edit. Never pass the raw payload
    // through, or a crafted request could set is_admin.
    const editable = ['full_name', 'phone', 'address', 'city', 'pincode'] as const
    const updates: Partial<Record<(typeof editable)[number], string>> = {}
    for (const key of editable) {
      const value = (formData as Record<string, unknown>)[key]
      if (typeof value === 'string') updates[key] = value.trim().slice(0, 300)
    }

    const supabase = createServerSupabaseClient()
    const { error } = await supabase.from('users').update(updates).eq('id', user.id)
    if (error) {
      console.warn('Error updating user profile:', error)
      return { success: false, error: 'We could not save your details. Please try again.' }
    }

    revalidatePath('/account')
    return { success: true }
  } catch (err) {
    console.error('Unexpected error in updateUserProfile:', err)
    return { success: false, error: 'We could not save your details. Please try again.' }
  }
}

// ============================================
// ORDERS
// ============================================
export type { PaymentStart }

export type PlaceOrderResult =
  | { success: true; order: Database['public']['Tables']['orders']['Row']; payment?: PaymentStart }
  | { success: false; error: string }

// Generic, customer-safe message. Next.js redacts the .message of any error
// *thrown* out of a Server Action in production builds (you only get a
// "digest" to correlate with server logs), so to actually show the customer
// something useful we catch everything below and return it as a normal
// value instead of throwing. Full technical detail always goes to the
// server console via console.error so it's still visible in deployment logs.
const ORDER_FAILURE_MESSAGE =
  'We could not place your order right now. Please try again in a moment, or message us on WhatsApp and we will sort it out directly.'
const PROMO_FAILURE_MESSAGE =
  'This promo code is no longer available, has reached its usage limit, or has already been used with these customer details.'

export async function placeOrder(
  formData: PlaceOrderPayload,
  // Coupon code entered by the customer (older carts may send { code }).
  promoCode: string | { code?: string } | null = null
): Promise<PlaceOrderResult> {
  let adminSupabase: ReturnType<typeof createAdminSupabaseClient> | null = null

  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Please sign in to place your order.' }
    }
    adminSupabase = createAdminSupabaseClient()

    const { data: customerFlags } = await (adminSupabase as any).from('customer_admin').select('is_blocked').eq('user_id', user.id).maybeSingle()
    if (customerFlags?.is_blocked) {
      return { success: false, error: 'We can’t take orders from this account right now. Please contact us for help.' }
    }

    if (!Array.isArray(formData.items) || formData.items.length === 0) {
      return { success: false, error: 'Add some spices to your bag before ordering.' }
    }

    const [storeSettings, business] = await Promise.all([getStoreSettings(), getSiteConfig('business')])
    const MINIMUM_ORDER_AMOUNT = business.minimum_order_amount
    if (!storeSettings.accepting_orders) {
      return {
        success: false,
        error: storeSettings.closed_message?.trim() || 'We are not taking orders right now. Please check back soon.',
      }
    }
    // Only the standard sizes have on/off switches; custom sizes are always allowed.
    const disabledItem = formData.items.find(
      item => (PACK_WEIGHTS as readonly number[]).includes(item.variant?.weight_grams) && !storeSettings.enabled_weights.includes(item.variant?.weight_grams),
    )
    if (disabledItem) {
      return {
        success: false,
        error: `${formatWeight(disabledItem.variant.weight_grams)} packs are not available right now. Please remove ${disabledItem.product.name} (${formatWeight(disabledItem.variant.weight_grams)}) from your bag.`,
      }
    }

    // Prepaid mode: every order must be paid online before it counts.
    const prepaid = storeSettings.online_payments_enabled
    if (prepaid && !isUpiConfigured()) {
      console.error('[placeOrder] online payments are on but UPI_ID is not valid')
      return { success: false, error: 'Online payment is temporarily unavailable. Please try again shortly.' }
    }

    // Never use prices or product details supplied by the browser to decide eligibility.
    const productIds = Array.from(new Set(formData.items.map(item => item.product.id)))
    const { data: rawProducts, error: productsError } = await adminSupabase
      .from('products')
      .select('id, name, slug, tags, attributes, variants, stock_qty, stock_mode, is_active, archived_at, publish_at, unpublish_at, category_ids')
      .in('id', productIds)
    const products = rawProducts as unknown as Product[] | null
    if (productsError || !products || products.length !== productIds.length || products.some(product => !isVisibleProduct(product))) {
      return { success: false, error: 'A product in your bag is no longer available. Please refresh your bag.' }
    }
    // Admin switched it to "Out of stock".
    const markedOut = products.find(product => isMarkedOutOfStock(product))
    if (markedOut) {
      return { success: false, error: `${markedOut.name} is out of stock right now. Please remove it from your bag.` }
    }
    // Combos: load the packs inside. Their stock is taken when the combo is ordered.
    const comboParts = new Map<string, Product[]>()
    const partSlugs = Array.from(new Set(products.filter(product => isCombo(product)).flatMap(product => comboSlugs(product))))
    if (partSlugs.length) {
      const { data: rawParts } = await adminSupabase
        .from('products')
        .select('id, name, slug, attributes, variants, stock_qty, stock_mode, is_active, archived_at, publish_at, unpublish_at, category_ids')
        .in('slug', partSlugs)
      const parts = (rawParts ?? []) as unknown as Product[]
      for (const combo of products.filter(product => isCombo(product))) {
        const inside = comboSlugs(combo).map(slug => parts.find(part => part.slug === slug))
        if (inside.length === 0) continue
        if (inside.some(part => !part || !isVisibleProduct(part) || part.stock_qty <= 0 || isMarkedOutOfStock(part))) {
          return { success: false, error: `${combo.name} is not available right now because one of its packs is sold out. Please remove it from your bag.` }
        }
        comboParts.set(combo.id, inside as Product[])
      }
      for (const part of parts) if (!products.some(product => product.id === part.id)) products.push(part)
    }
    // Deal-of-the-day prices are applied here too, so checkout charges the shown price.
  const byId = new Map(applyDeal(products, getActiveDeal(storeSettings)).map(product => [product.id, product]))
    const quantities = new Map<string, number>()
    const rpcItems = [] as Array<{ product_id: string; product_name: string; variant_weight_grams: number; quantity: number; unit_price: number }>
    const verifiedItems: CartItem[] = []
    for (const item of formData.items) {
      const product = byId.get(item.product.id)
      const variant = product?.variants.find(v => v.weight_grams === item.variant.weight_grams)
      if (!product || !variant || !Number.isInteger(item.quantity) || item.quantity < 1 || !Number.isFinite(variant.price) || variant.price < 0) {
        return { success: false, error: 'An item in your bag has changed. Please refresh your bag and try again.' }
      }
      quantities.set(product.id, (quantities.get(product.id) ?? 0) + item.quantity)
      rpcItems.push({ product_id: product.id, product_name: product.name, variant_weight_grams: variant.weight_grams, quantity: item.quantity, unit_price: variant.price })
      const inside = comboParts.get(product.id)
      if (inside) {
        // One ₹0 line per pack inside, so place_order takes (and a cancel returns) their stock.
        for (const part of inside) {
          const partWeight = part.stock_mode === 'per_variant' ? Math.min(...part.variants.map(entry => entry.weight_grams)) : COMBO_WEIGHT
          quantities.set(part.id, (quantities.get(part.id) ?? 0) + item.quantity)
          rpcItems.push({ product_id: part.id, product_name: `${part.name} (in ${product.name})`, variant_weight_grams: partWeight, quantity: item.quantity, unit_price: 0 })
        }
      }
      verifiedItems.push({ ...item, product: { ...item.product, name: inside ? `${product.name}: ${inside.map(part => part.name).join(' + ')}` : product.name }, variant })
    }
    // Shared stock: total per product. Per-size stock: per pack size.
    const perSize = new Map<string, number>()
    for (const item of rpcItems) perSize.set(`${item.product_id}:${item.variant_weight_grams}`, (perSize.get(`${item.product_id}:${item.variant_weight_grams}`) ?? 0) + item.quantity)
    const overStock = products.some(product => product.stock_mode === 'per_variant'
      ? product.variants.some(variant => (perSize.get(`${product.id}:${variant.weight_grams}`) ?? 0) > Number(variant.stock_qty ?? 0))
      : (quantities.get(product.id) ?? 0) > product.stock_qty)
    if (overStock) {
      return { success: false, error: 'One or more items in your bag just sold out. Please update your bag.' }
    }
    const subtotal = rpcItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)
    if (subtotal < MINIMUM_ORDER_AMOUNT) {
      return { success: false, error: `Minimum order is ₹${MINIMUM_ORDER_AMOUNT}. Add ₹${Math.ceil(MINIMUM_ORDER_AMOUNT - subtotal)} more in spices to continue.` }
    }

    // Offers are worked out here from the database, never from the browser.
    const couponCode = typeof promoCode === 'string' ? promoCode : promoCode?.code ?? null
    const [promotions, promoContext] = await Promise.all([
      loadActivePromotions(),
      loadCustomerContext({ userId: user.id, email: formData.customer_email, phone: formData.customer_phone, couponCode }),
    ])
    const categoryIds = new Map(products.map(product => [product.id, product.category_ids ?? []]))
    const pricing = applyPromotions(
      // Packs inside a combo (₹0 lines) never count towards offers.
      rpcItems.filter(item => item.unit_price > 0).map(item => ({ product_id: item.product_id, category_ids: categoryIds.get(item.product_id) ?? [], unit_price: item.unit_price, quantity: item.quantity })),
      promotions,
      promoContext,
    )
    if (couponCode && !pricing.couponStatus?.ok && !pricing.applied.length) {
      return { success: false, error: pricing.couponStatus?.message ?? PROMO_FAILURE_MESSAGE }
    }
    const total = pricing.total
    if (total < MINIMUM_ORDER_AMOUNT) {
      return { success: false, error: `Minimum order is ₹${MINIMUM_ORDER_AMOUNT} after discounts. Add ₹${Math.ceil(MINIMUM_ORDER_AMOUNT - total)} more in spices to continue.` }
    }

    // place_order is a single Postgres transaction: it inserts the order,
    // inserts the order items, and decrements product stock_qty atomically.
    // If stock is insufficient for any item, the whole thing rolls back.
    const { data: order, error: orderError } = await (adminSupabase as any)
      .rpc('place_order', {
        p_user_id: user?.id || null,
        p_customer_name: formData.customer_name,
        p_customer_phone: formData.customer_phone,
        p_customer_email: formData.customer_email,
        p_customer_address: formData.customer_address,
        p_customer_city: formData.customer_city,
        p_customer_pincode: formData.customer_pincode,
        p_notes: formData.notes ?? null,
        p_total_amount: total,
        p_items: rpcItems,
        ...(prepaid ? { p_status: 'awaiting_payment' } : {}),
      })
      .single()

    if (orderError || !order) {
      console.error('[placeOrder] place_order rpc failed:', JSON.stringify(orderError, null, 2))

      const message = orderError?.message?.includes('INSUFFICIENT_STOCK')
        ? 'One or more items in your cart just sold out. Please update your cart and try again.'
        : ORDER_FAILURE_MESSAGE

      return { success: false, error: message }
    }

    // Count the offer uses. The limits are re-checked under a lock; if an
    // offer ran out in the meantime, undo the order and ask the customer to retry.
    if (pricing.applied.length) {
      const { error: redeemError } = await (adminSupabase as any).rpc('redeem_promotions', {
        p_order_id: order.id,
        p_promotions: pricing.applied.map(item => ({ promotion_id: item.id, amount: item.amount })),
        p_user_id: user.id,
        p_customer_email: formData.customer_email,
        p_customer_phone: formData.customer_phone,
      })
      if (redeemError) {
        console.error('[placeOrder] redeem_promotions failed:', redeemError.message)
        await (adminSupabase as any).rpc('restock_order_items', { p_order_id: order.id })
        await (adminSupabase as any).from('orders').delete().eq('id', order.id)
        return { success: false, error: 'An offer in your bag just ran out. Please review your bag and try again.' }
      }
    }
    await (adminSupabase as any)
      .from('orders')
      .update({ subtotal_amount: pricing.subtotal, discount_amount: pricing.discount, applied_promotions: pricing.applied })
      .eq('id', order.id)

    // Stock is now held for this order: tell the owner if a pack just went low.
    await sendLowStockAlerts(products, rpcItems).catch(error => console.error('[placeOrder] low-stock alert failed:', error))

    if (prepaid) {
      const expiresAt = new Date(Date.now() + business.payment_window_minutes * 60 * 1000)
      await (adminSupabase as any)
        .from('orders')
        .update({ payment_provider: 'upi', payment_expires_at: expiresAt.toISOString() })
        .eq('id', order.id)

      // The customer pays on the /payment/status page (UPI QR or app link).
      const upi = getUpiConfig()!
      revalidatePath('/account')
      return {
        success: true,
        order,
        payment: {
          orderId: order.id,
          orderLabel: formatOrderNumber(order),
          upiId: upi.upiId,
          payeeName: upi.payeeName,
          amount: Number(order.total_amount),
          expiresAt: expiresAt.toISOString(),
        },
      }
    }

    // The order is already safely stored. A notification failure must never
    // fail checkout or create a duplicate order.
    const notificationResults = await Promise.allSettled([
      sendNewOrderWhatsAppAlert({ order, formData: { ...formData, items: verifiedItems } }),
      sendOrderEmails({ order, formData: { ...formData, items: verifiedItems } }),
    ])

    for (const result of notificationResults) {
      if (result.status === 'rejected') {
        console.error('[placeOrder] Post-order notification failed:', result.reason)
      }
    }
    // Optional: confirm pay-later orders straight away (Order Settings).
    const flow = await getSiteConfig('order_flow')
    const confirmStage = flow.steps.find(step => step.id === 'confirmed')
    if (flow.auto_confirm_pay_later && confirmStage?.enabled !== false) {
      const { data: confirmed } = await (adminSupabase as any).from('orders').update({ status: 'confirmed' }).eq('id', order.id).eq('status', 'pending').select('*, order_items(*)').maybeSingle()
      if (confirmed && confirmStage?.send_email !== false) {
        const { order_items, ...row } = confirmed
        await sendOrderStatusEmail({ order: row, items: order_items ?? [], status: 'confirmed', stage: confirmStage }).catch(error => console.error('[placeOrder] confirmation email failed:', error))
      }
    }
    revalidatePath('/admin/orders')
    revalidatePath('/admin/products')
    revalidatePath('/shop')
    revalidatePath('/account')
    return { success: true, order }
  } catch (err) {
    console.error('[placeOrder] unexpected failure:', err)
    return { success: false, error: ORDER_FAILURE_MESSAGE }
  }
}

// Live cart totals with every offer that applies (automatic offers and the
// entered coupon), worked out on the server with the same engine as checkout.
export async function previewCartTotals(input: {
  items: Array<{ product_id: string; weight_grams: number; quantity: number }>
  couponCode?: string | null
}): Promise<EngineResult & { lines: Array<{ product_id: string; weight_grams: number; unit_price: number }> }> {
  const empty = { subtotal: 0, discount: 0, total: 0, applied: [], couponStatus: null, lines: [] }
  const items = (Array.isArray(input.items) ? input.items : []).slice(0, 100).filter(item => item && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 1000)
  if (!items.length) return empty

  const [products, settings, user] = await Promise.all([
    (createAdminSupabaseClient() as any)
      .from('products')
      .select('id, variants, category_ids, is_active, archived_at, publish_at, unpublish_at, stock_qty, stock_mode')
      .in('id', Array.from(new Set(items.map(item => String(item.product_id)))).slice(0, 100))
      .then((result: any) => (result.data ?? []) as Product[]),
    getStoreSettings(),
    getCurrentUser(),
  ])
  const priced = new Map(applyDeal<Product>(products.filter(product => isVisibleProduct(product)), getActiveDeal(settings)).map(product => [product.id, product]))

  const lines = items.flatMap(item => {
    const product = priced.get(item.product_id)
    const variant = product?.variants.find(entry => entry.weight_grams === item.weight_grams)
    return product && variant ? [{ product_id: product.id, weight_grams: variant.weight_grams, category_ids: product.category_ids ?? [], unit_price: variant.price, quantity: item.quantity }] : []
  })
  if (!lines.length) return empty

  const couponCode = input.couponCode?.trim().slice(0, 40) || null
  const [promotions, context] = await Promise.all([
    loadActivePromotions(),
    loadCustomerContext({ userId: user?.id ?? null, email: user?.email ?? null, phone: user?.phone ?? null, couponCode }),
  ])
  const result = applyPromotions(lines, promotions, context)
  return { ...result, lines: lines.map(({ product_id, weight_grams, unit_price }) => ({ product_id, weight_grams, unit_price })) }
}
export async function getUserOrders() {
  const user = await getCurrentUser()
  if (!user) return []

  const supabase = createServerSupabaseClient()
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data as OrderWithItems[]
}

// "Order again": the items of one of the signed-in customer's own orders, as they are
// sold today. Items that are sold out, hidden or no longer in that pack size are left out
// and named in skipped; quantities are capped at what is in stock.
export async function getReorderItems(orderId: string): Promise<{ items: Array<{ product: Product; variant: ProductVariant; quantity: number }>; skipped: string[] }> {
  const empty = { items: [], skipped: [] as string[] }
  if (!/^[0-9a-f-]{36}$/i.test(String(orderId))) return empty
  const user = await getCurrentUser()
  if (!user) return empty
  const { data: order } = await createServerSupabaseClient()
    .from('orders')
    .select('id, order_items(product_id, product_name, variant_weight_grams, quantity, unit_price)')
    .eq('id', orderId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!order) return empty
  const catalog = await getProducts()
  const items: Array<{ product: Product; variant: ProductVariant; quantity: number }> = []
  const skipped: string[] = []
  for (const line of ((order as any).order_items ?? []) as Array<{ product_id: string; product_name: string; variant_weight_grams: number; quantity: number; unit_price: number }>) {
    // Combo orders also hold free "(in Combo)" pack lines used for stock: the combo itself is re-added instead.
    if (Number(line.unit_price) === 0 && /\(in combo\)/i.test(line.product_name)) continue
    const product = catalog.find((entry) => entry.id === line.product_id)
    const variant = product?.variants.find((entry) => entry.weight_grams === line.variant_weight_grams)
    const room = product && variant ? (product.bundle?.length ? comboRemaining([], product) : variantStock(product, variant)) : 0
    if (!product || !variant || isSoldOut(product) || room < 1) { skipped.push(line.product_name); continue }
    items.push({ product, variant, quantity: Math.min(Math.max(1, Math.floor(Number(line.quantity) || 1)), room) })
  }
  return { items, skipped }
}

export async function getCheckoutOptions(): Promise<{ prepaid: boolean }> {
  const settings = await getStoreSettings()
  return { prepaid: settings.online_payments_enabled && isUpiConfigured() }
}

async function getOwnedOrder(orderId: string) {
  const user = await getCurrentUser()
  if (!user || !/^[0-9a-f-]{36}$/i.test(orderId)) return null
  const { data } = await (createAdminSupabaseClient() as any)
    .from('orders')
    .select('id, user_id, order_number, status, payment_status, payment_reference, payment_expires_at, total_amount')
    .eq('id', orderId)
    .maybeSingle()
  return data && data.user_id === user.id ? data : null
}

// UPI payment details for an unpaid order that is still held.
export async function resumeOrderPayment(
  orderId: string,
): Promise<{ success: true; payment: PaymentStart } | { success: false; error: string }> {
  const order = await getOwnedOrder(orderId)
  const upi = getUpiConfig()
  if (!order || !upi) return { success: false, error: 'This order could not be found.' }
  if (order.status !== 'awaiting_payment' || !['awaiting', 'failed'].includes(order.payment_status)) {
    return { success: false, error: 'This order no longer needs payment.' }
  }
  if (order.payment_expires_at && new Date(order.payment_expires_at).getTime() < Date.now()) {
    return { success: false, error: 'The payment window for this order has closed. Please place a new order.' }
  }
  return {
    success: true,
    payment: {
      orderId: order.id,
      orderLabel: formatOrderNumber(order),
      upiId: upi.upiId,
      payeeName: upi.payeeName,
      amount: Number(order.total_amount),
      expiresAt: order.payment_expires_at ?? null,
    },
  }
}

// Late UTRs are accepted for a few minutes after the window, matching the
// grace period of the unpaid-order sweep.
const UTR_GRACE_MS = 5 * 60 * 1000

// The customer says they paid and gives the UTR from their UPI app. The order
// waits for the owner to check the money arrived.
export async function submitUpiPayment(
  orderId: string,
  utrInput: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const order = await getOwnedOrder(orderId)
  if (!order) return { success: false, error: 'This order could not be found.' }
  const utr = normaliseUtr(utrInput ?? '')
  if (!utr) return { success: false, error: 'Enter the 12-digit UTR / UPI reference number from your UPI app.' }
  if (order.status !== 'awaiting_payment' || !['awaiting', 'failed'].includes(order.payment_status)) {
    return { success: false, error: 'This order no longer needs payment.' }
  }
  if (order.payment_expires_at && new Date(order.payment_expires_at).getTime() + UTR_GRACE_MS < Date.now()) {
    return { success: false, error: 'The payment window for this order has closed. If money was taken, contact us with your UTR.' }
  }

  const { data, error } = await (createAdminSupabaseClient() as any)
    .from('orders')
    .update({ payment_status: 'verifying', payment_reference: utr })
    .eq('id', order.id)
    .eq('status', 'awaiting_payment')
    .in('payment_status', ['awaiting', 'failed'])
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23505') return { success: false, error: 'This UTR has already been used for another order.' }
    console.error('[submitUpiPayment] update failed:', error)
    return { success: false, error: 'We could not save your payment details. Please try again.' }
  }
  if (!data) return { success: false, error: 'This order no longer needs payment.' }

  const admin = whatsAppAdminNumber()
  if (admin) {
    await sendWhatsAppText(
      admin,
      `UPI payment to check: order ${formatOrderNumber(order)}, Rs ${Number(order.total_amount).toLocaleString('en-IN')}, UTR ${utr}. Check your UPI app, then press "Payment received" in Admin > Orders.`,
    ).catch((alertError) => console.error('[submitUpiPayment] WhatsApp alert failed:', alertError))
  }
  revalidatePath('/account')
  revalidatePath('/admin/orders')
  return { success: true }
}

export async function checkOrderPayment(orderId: string) {
  const order = await getOwnedOrder(orderId)
  if (!order) return null
  return {
    orderStatus: order.status as OrderWithItems['status'],
    paymentStatus: (order.payment_status ?? 'not_required') as NonNullable<OrderWithItems['payment_status']>,
  }
}


// ============================================
// RECIPES
// ============================================
// Published recipes are the same for every visitor: cached for two minutes and
// refreshed whenever an admin saves (lib/revalidate.ts).
const readPublishedRecipes = unstable_cache(
  async (): Promise<any[]> => {
    const { data, error } = await createPublicClient()
      .from('recipes')
      .select('*, recipe_products(*, products(*))')
      .eq('is_published', true)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },
  ['published-recipes'],
  { tags: [CATALOG_TAG], revalidate: 120 },
)

export async function getPublicRecipes() {
  const data = await readPublishedRecipes()
  const settings = await getStoreSettings()
  return data.map((recipe: any) => filterRecipeProductWeights(recipe, settings))
}

function filterRecipeProductWeights<T extends { recipe_products?: any[] }>(recipe: T, settings: Awaited<ReturnType<typeof getStoreSettings>>): T {
  if (!Array.isArray(recipe.recipe_products)) return recipe
  return {
    ...recipe,
    recipe_products: recipe.recipe_products
      .map((item: any) => {
        if (!item.products) return item
        const [product] = applyStorefrontRules([item.products], settings)
        return product ? { ...item, products: product } : null
      })
      .filter(Boolean),
  }
}

export async function getRecipeBySlug(slug: string) {
  const supabase = createServerSupabaseClient()
  const { data, error } = await supabase
    .from('recipes')
    .select('*, recipe_products(*, products(*))')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()
  if (error) throw error
  return filterRecipeProductWeights(data as any, await getStoreSettings())
}

export async function getRelatedRecipes(currentRecipeSlug: string) {
  const allRecipes = await getPublicRecipes()
  return allRecipes
    .filter((r: any) => r.slug !== currentRecipeSlug)
    .sort(() => 0.5 - Math.random())
    .slice(0, 3)
}
