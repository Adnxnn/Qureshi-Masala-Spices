'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { ADMIN_ROLES, ROLE_LABELS, can, normaliseRole, type AdminRole, type Permission } from './permissions'
import { createAdminSupabaseClient } from './supabaseAdmin'

export type TeamMember = { id: string; email: string | null; full_name: string; role: AdminRole }

function assertRole(role: string): AdminRole {
  if (!(ADMIN_ROLES as readonly string[]).includes(role)) throw new Error('Unknown role.')
  return role as AdminRole
}

async function listAdmins(): Promise<TeamMember[]> {
  const { data, error } = await (createAdminSupabaseClient() as any)
    .from('users')
    .select('id, email, full_name, admin_role')
    .eq('is_admin', true)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Could not load the team: ${error.message}`)
  return (data ?? []).map((row: any) => ({ id: row.id, email: row.email, full_name: row.full_name, role: normaliseRole(row.admin_role) }))
}

// The current admin's own role and permissions, for the admin menu.
export async function adminGetMe() {
  const { actor } = await requireAdminContext('dashboard')
  return { id: actor.id, email: actor.email, role: actor.role }
}

export async function adminListTeam(): Promise<TeamMember[]> {
  await requireAdminContext('team')
  return listAdmins()
}

// Give an existing customer account admin access. The person must have
// signed in to the website once with this email.
export async function adminAddTeamMember(email: string, role: string): Promise<TeamMember> {
  const { actor } = await requireAdminContext('team')
  const newRole = assertRole(role)
  const address = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error('Enter a valid email address.')

  const db = createAdminSupabaseClient() as any
  const { data: user } = await db.from('users').select('id, email, full_name, is_admin').ilike('email', address).maybeSingle()
  if (!user) throw new Error('No account uses this email. Ask them to sign in once at www.qmsfoods.in/login, then add them again.')
  if (user.is_admin) throw new Error('This person is already on the team.')

  const { error } = await db.from('users').update({ is_admin: true, admin_role: newRole }).eq('id', user.id)
  if (error) throw new Error(`Could not add them: ${error.message}`)

  await logActivity(actor, { action: 'add_admin', entityType: 'team', entityId: user.id, summary: `Added ${address} as ${ROLE_LABELS[newRole].label}`, after: { role: newRole } })
  revalidatePath('/admin/team')
  return { id: user.id, email: user.email, full_name: user.full_name, role: newRole }
}

async function assertOwnerRemains(userId: string, nextRole: AdminRole | null) {
  const admins = await listAdmins()
  const target = admins.find((member) => member.id === userId)
  if (!target) throw new Error('This person is not on the team.')
  const owners = admins.filter((member) => member.role === 'owner')
  if (target.role === 'owner' && nextRole !== 'owner' && owners.length <= 1) {
    throw new Error('The team needs at least one owner. Make someone else an owner first.')
  }
  return target
}

export async function adminChangeRole(userId: string, role: string) {
  const { actor } = await requireAdminContext('team')
  const newRole = assertRole(role)
  const target = await assertOwnerRemains(userId, newRole)
  const { error } = await (createAdminSupabaseClient() as any).from('users').update({ admin_role: newRole }).eq('id', userId)
  if (error) throw new Error(`Could not change the role: ${error.message}`)
  await logActivity(actor, { action: 'change_role', entityType: 'team', entityId: userId, summary: `Changed ${target.email} from ${ROLE_LABELS[target.role].label} to ${ROLE_LABELS[newRole].label}`, before: { role: target.role }, after: { role: newRole } })
  revalidatePath('/admin/team')
}

export async function adminRemoveTeamMember(userId: string) {
  const { actor } = await requireAdminContext('team')
  const target = await assertOwnerRemains(userId, null)
  const { error } = await (createAdminSupabaseClient() as any).from('users').update({ is_admin: false, admin_role: null }).eq('id', userId)
  if (error) throw new Error(`Could not remove them: ${error.message}`)
  await logActivity(actor, { action: 'remove_admin', entityType: 'team', entityId: userId, summary: `Removed ${target.email} from the team`, before: { role: target.role } })
  revalidatePath('/admin/team')
}

// ============================================
// ACTIVITY LOG
// ============================================

export type ActivityRow = {
  id: number
  created_at: string
  actor_email: string | null
  actor_role: string | null
  action: string
  entity_type: string
  entity_id: string | null
  summary: string
  before_value: unknown
  after_value: unknown
}

export async function adminGetActivity(options: { entityType?: string; before?: number } = {}): Promise<ActivityRow[]> {
  await requireAdminContext('activity')
  let query = (createAdminSupabaseClient() as any)
    .from('admin_activity')
    .select('*')
    .order('id', { ascending: false })
    .limit(50)
  if (options.entityType) query = query.eq('entity_type', options.entityType)
  if (options.before) query = query.lt('id', options.before)
  const { data, error } = await query
  if (error) throw new Error(`Could not load activity: ${error.message}`)
  return (data ?? []) as ActivityRow[]
}

// ============================================
// UNIVERSAL ADMIN SEARCH
// ============================================

const ADMIN_PAGES: Array<{ label: string; href: string; keywords: string; permission: Permission }> = [
  { label: 'Dashboard', href: '/admin', keywords: 'home overview stats', permission: 'dashboard' },
  { label: 'Orders', href: '/admin/orders', keywords: 'orders status refund payment', permission: 'orders' },
  { label: 'Products', href: '/admin/products', keywords: 'products stock price variants', permission: 'products' },
  { label: 'Inventory', href: '/admin/inventory', keywords: 'inventory stock low reorder cost value history adjust', permission: 'products' },
  { label: 'Customers', href: '/admin/customers', keywords: 'customers vip regular segments block notes tags export', permission: 'customers' },
  { label: 'Recipes', href: '/admin/recipes', keywords: 'recipes cooking', permission: 'recipes' },
  { label: 'Offers', href: '/admin/promotions', keywords: 'offers promo coupon discount code bogo bundle campaign automatic', permission: 'promos' },
  { label: 'Categories', href: '/admin/categories', keywords: 'categories subcategories shop filters', permission: 'products' },
  { label: 'Reports', href: '/admin/reports', keywords: 'reports revenue sales analytics export', permission: 'orders' },
  { label: 'Returns', href: '/admin/returns', keywords: 'returns exchanges refunds', permission: 'orders' },
  { label: 'Order settings', href: '/admin/order-settings', keywords: 'order stages emails invoice gst returns policy auto confirm', permission: 'site_config' },
  { label: 'Homepage', href: '/admin/homepage', keywords: 'deal bestseller reviews process homepage', permission: 'homepage' },
  { label: 'Store settings', href: '/admin/settings', keywords: 'open closed pack sizes payments cashfree', permission: 'store_settings' },
  { label: 'Site settings', href: '/admin/site-settings', keywords: 'features switches minimum order whatsapp email contact business rules', permission: 'site_config' },
  { label: 'Team', href: '/admin/team', keywords: 'team admins roles staff', permission: 'team' },
  { label: 'Activity log', href: '/admin/activity', keywords: 'activity history audit log changes', permission: 'activity' },
]

export type SearchResults = {
  orders: Array<{ id: string; order_number?: number; customer_name: string; customer_phone: string; total_amount: number; status: string; created_at: string }>
  products: Array<{ id: string; name: string; stock_qty: number; is_active: boolean }>
  customers: Array<{ id: string; full_name: string; email: string | null; phone: string }>
  pages: Array<{ label: string; href: string }>
}

export async function adminSearch(term: string): Promise<SearchResults> {
  const { supabase, actor } = await requireAdminContext('search')
  const q = term.trim().replace(/[,%()*\\]/g, '').slice(0, 60)
  const empty: SearchResults = { orders: [], products: [], customers: [], pages: [] }
  if (q.length < 2) return empty
  const like = `%${q}%`
  const db = supabase as any

  const pages = ADMIN_PAGES.filter(
    (page) => can(actor.role, page.permission) && `${page.label} ${page.keywords}`.toLowerCase().includes(q.toLowerCase()),
  ).map(({ label, href }) => ({ label, href }))

  const [orders, ordersById, products, customers] = await Promise.all([
    can(actor.role, 'orders')
      ? db.from('orders').select('id, order_number, customer_name, customer_phone, total_amount, status, created_at')
          .or(`customer_name.ilike.${like},customer_email.ilike.${like},customer_phone.ilike.${like}`)
          .order('created_at', { ascending: false }).limit(8)
      : { data: [] },
    can(actor.role, 'orders') && /^(?:qms-?)?\d{3,10}$/i.test(q)
      ? db.from('orders').select('id, order_number, customer_name, customer_phone, total_amount, status, created_at').eq('order_number', Number(q.replace(/\D/g, ''))).limit(1)
      : can(actor.role, 'orders') && /^[0-9a-f-]{4,36}$/i.test(q)
        ? db.rpc('admin_search_orders_by_id', { p_prefix: q.toLowerCase() })
        : { data: [] },
    can(actor.role, 'products')
      ? db.from('products').select('id, name, stock_qty, is_active').ilike('name', like).limit(8)
      : { data: [] },
    can(actor.role, 'customers')
      ? db.from('users').select('id, full_name, email, phone')
          .or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`).limit(8)
      : { data: [] },
  ])

  const orderRows = [...(ordersById.data ?? []), ...(orders.data ?? [])]
  const seen = new Set<string>()
  return {
    orders: orderRows.filter((row: any) => !seen.has(row.id) && seen.add(row.id)).slice(0, 10),
    products: products.data ?? [],
    customers: customers.data ?? [],
    pages,
  }
}
