'use server'

import { revalidatePath } from './revalidate'
import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { countsTowardsSpend, customerSegment, isInactive, type CustomerSegment } from './customers'
import { getSiteConfig } from './site-config-server'
import { createAdminSupabaseClient } from './supabaseAdmin'

const db = () => createAdminSupabaseClient() as any

// Supabase returns at most 1000 rows per request.
async function fetchAll<T>(build: () => any): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if (!data || data.length < 1000) return rows
  }
}

export type CustomerSummary = {
  key: string                 // user id, or g_<base64url email> for orders placed without an account
  userId: string | null
  name: string
  email: string
  phone: string
  city: string
  joinedAt: string | null
  orders: number              // counted orders
  spend: number
  averageOrder: number
  lastOrderAt: string | null
  segment: CustomerSegment
  inactive: boolean
  tags: string[]
  blocked: boolean
  isAdmin: boolean
}

type OrderRow = {
  id: string
  order_number: number
  user_id: string | null
  customer_name: string
  customer_email: string
  customer_phone: string
  customer_city: string
  total_amount: number
  status: string
  created_at: string
}

const guestKey = (email: string) => `g_${Buffer.from(email.toLowerCase(), 'utf8').toString('base64url')}`
const guestEmail = (key: string) => Buffer.from(key.slice(2), 'base64url').toString('utf8')

async function loadAdminFlags(): Promise<Map<string, { tags: string[]; notes: string | null; is_blocked: boolean }>> {
  const { data, error } = await db().from('customer_admin').select('user_id, tags, notes, is_blocked')
  // Before the customers migration runs the table is missing: no flags yet.
  if (error) return new Map()
  return new Map((data ?? []).map((row: any) => [row.user_id, row]))
}

async function buildCustomers(): Promise<CustomerSummary[]> {
  const [users, orders, flags, rules] = await Promise.all([
    fetchAll<any>(() => db().from('users').select('id, email, full_name, phone, city, created_at, is_admin').order('created_at')),
    fetchAll<OrderRow>(() => db().from('orders').select('id, order_number, user_id, customer_name, customer_email, customer_phone, customer_city, total_amount, status, created_at').order('created_at')),
    loadAdminFlags(),
    getSiteConfig('customer_segments'),
  ])
  type Acc = { orders: number; spend: number; last: string | null; latest?: OrderRow }
  const byKey = new Map<string, Acc>()
  const userIds = new Set(users.map((user) => user.id))
  for (const order of orders) {
    const key = order.user_id && userIds.has(order.user_id) ? order.user_id : guestKey(order.customer_email || order.customer_phone || order.id)
    const acc = byKey.get(key) ?? { orders: 0, spend: 0, last: null }
    acc.latest = order // orders are oldest first, so this ends on the newest
    if (countsTowardsSpend(order.status)) {
      acc.orders += 1
      acc.spend += Number(order.total_amount) || 0
      acc.last = order.created_at
    }
    byKey.set(key, acc)
  }
  const summary = (key: string, base: Omit<CustomerSummary, 'orders' | 'spend' | 'averageOrder' | 'lastOrderAt' | 'segment' | 'inactive'>): CustomerSummary => {
    const acc = byKey.get(key) ?? { orders: 0, spend: 0, last: null }
    const spend = Math.round(acc.spend * 100) / 100
    return {
      ...base,
      orders: acc.orders,
      spend,
      averageOrder: acc.orders ? Math.round(spend / acc.orders) : 0,
      lastOrderAt: acc.last,
      segment: customerSegment(acc.orders, spend, rules),
      inactive: isInactive(acc.last, rules),
    }
  }
  const list: CustomerSummary[] = users.map((user) => {
    const flag = flags.get(user.id)
    const latest = byKey.get(user.id)?.latest
    return summary(user.id, {
      key: user.id,
      userId: user.id,
      name: user.full_name || latest?.customer_name || '',
      email: user.email || '',
      phone: user.phone || latest?.customer_phone || '',
      city: user.city || latest?.customer_city || '',
      joinedAt: user.created_at,
      tags: flag?.tags ?? [],
      blocked: flag?.is_blocked ?? false,
      isAdmin: user.is_admin === true,
    })
  })
  for (const [key, acc] of Array.from(byKey.entries())) {
    if (!key.startsWith('g_') || !acc.latest) continue
    list.push(summary(key, {
      key,
      userId: null,
      name: acc.latest.customer_name,
      email: acc.latest.customer_email,
      phone: acc.latest.customer_phone,
      city: acc.latest.customer_city,
      joinedAt: null,
      tags: [],
      blocked: false,
      isAdmin: false,
    }))
  }
  return list
}

export async function adminListCustomers(): Promise<CustomerSummary[]> {
  await requireAdminContext('customers')
  return (await buildCustomers()).sort((a, b) => (b.lastOrderAt ?? b.joinedAt ?? '').localeCompare(a.lastOrderAt ?? a.joinedAt ?? ''))
}

export type CustomerDetail = CustomerSummary & {
  notes: string
  address: string
  pincode: string
  orderList: Array<{ id: string; order_number: number; created_at: string; status: string; total_amount: number; items: number }>
  topProducts: Array<{ name: string; packs: number }>
}

export async function adminGetCustomer(key: string): Promise<CustomerDetail | null> {
  await requireAdminContext('customers')
  const customers = await buildCustomers()
  const customer = customers.find((row) => row.key === key)
  if (!customer) return null
  let query = db().from('orders').select('id, order_number, created_at, status, total_amount, order_items(product_name, quantity)').order('created_at', { ascending: false }).limit(500)
  query = customer.userId ? query.eq('user_id', customer.userId) : query.is('user_id', null).ilike('customer_email', guestEmail(key).replace(/[\\%_]/g, (char) => `\\${char}`))
  const [{ data: orders, error }, profile, flags] = await Promise.all([
    query,
    customer.userId ? db().from('users').select('address, pincode').eq('id', customer.userId).maybeSingle() : Promise.resolve({ data: null }),
    loadAdminFlags(),
  ])
  if (error) throw new Error(`Could not load orders: ${error.message}`)
  const products = new Map<string, number>()
  for (const order of orders ?? []) {
    if (!countsTowardsSpend(order.status)) continue
    for (const item of order.order_items ?? []) products.set(item.product_name, (products.get(item.product_name) ?? 0) + item.quantity)
  }
  return {
    ...customer,
    notes: (customer.userId && flags.get(customer.userId)?.notes) || '',
    address: profile.data?.address ?? '',
    pincode: profile.data?.pincode ?? '',
    orderList: (orders ?? []).map((order: any) => ({
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at,
      status: order.status,
      total_amount: Number(order.total_amount),
      items: (order.order_items ?? []).reduce((sum: number, item: any) => sum + item.quantity, 0),
    })),
    topProducts: Array.from(products.entries()).map(([name, packs]) => ({ name, packs })).sort((a, b) => b.packs - a.packs).slice(0, 5),
  }
}

// Tags, private notes and blocking. Only for customers with an account.
export async function adminUpdateCustomer(userId: string, input: { tags: string[]; notes: string; blocked: boolean }) {
  const { actor } = await requireAdminContext('customers')
  const { data: user } = await db().from('users').select('id, email, is_admin').eq('id', userId).maybeSingle()
  if (!user) throw new Error('Customer not found.')
  if (input.blocked && user.is_admin) throw new Error('Admin accounts can’t be blocked. Remove them from the team first.')
  const tags = Array.from(new Set((Array.isArray(input.tags) ? input.tags : []).map((tag) => String(tag).trim().toLowerCase().slice(0, 30)).filter(Boolean))).slice(0, 10)
  const row = { user_id: userId, tags, notes: String(input.notes ?? '').trim().slice(0, 2000) || null, is_blocked: input.blocked === true, updated_at: new Date().toISOString() }
  const { data: before } = await db().from('customer_admin').select('tags, notes, is_blocked').eq('user_id', userId).maybeSingle()
  const { error } = await db().from('customer_admin').upsert(row, { onConflict: 'user_id' })
  if (error) throw new Error(`Could not save: ${error.message}`)
  const blockChanged = (before?.is_blocked ?? false) !== row.is_blocked
  await logActivity(actor, {
    action: blockChanged ? (row.is_blocked ? 'block' : 'unblock') : 'update',
    entityType: 'customer',
    entityId: userId,
    summary: blockChanged ? `${row.is_blocked ? 'Blocked' : 'Unblocked'} customer ${user.email}` : `Updated notes/tags for ${user.email}`,
    before: before ?? null,
    after: { tags: row.tags, notes: row.notes, is_blocked: row.is_blocked },
  })
  revalidatePath('/admin/customers')
  return { ok: true }
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export async function adminExportCustomersCsv(keys?: string[]): Promise<string> {
  const { actor } = await requireAdminContext('customers')
  let customers = await buildCustomers()
  if (keys?.length) {
    const wanted = new Set(keys)
    customers = customers.filter((customer) => wanted.has(customer.key))
  }
  const header = ['name', 'email', 'phone', 'city', 'account', 'group', 'inactive', 'orders', 'total_spent', 'average_order', 'last_order', 'joined', 'tags', 'blocked']
  const rows = customers.map((c) => [
    c.name, c.email, c.phone, c.city, c.userId ? 'yes' : 'no', c.segment, c.inactive ? 'yes' : 'no', c.orders, c.spend, c.averageOrder,
    c.lastOrderAt?.slice(0, 10) ?? '', c.joinedAt?.slice(0, 10) ?? '', c.tags.join(' '), c.blocked ? 'yes' : 'no',
  ].map(csvCell).join(','))
  await logActivity(actor, { action: 'export', entityType: 'customer', summary: `Exported ${customers.length} customers to CSV` })
  return [header.join(','), ...rows].join('\n')
}
