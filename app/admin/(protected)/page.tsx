import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { adminGetOrders, adminGetProducts } from '@/lib/admin-actions'
import { adminGetPendingApprovals } from '@/lib/config-actions'
import { adminGetPendingPageApprovals } from '@/lib/page-actions'
import { requireAdminContext } from '@/lib/admin-auth'
import { can } from '@/lib/permissions'
import { formatOrderNumber } from '@/lib/order-number'
import { getConfigGroup, type ConfigGroup } from '@/lib/config-registry'
import { adminGetLowStock } from '@/lib/inventory-actions'
import type { OrderStatus } from '@/types'

export const dynamic = 'force-dynamic'

const STATUS_STYLES: Record<OrderStatus, string> = {
  awaiting_payment: 'bg-white/10 text-white/50',
  pending: 'bg-amber-500/15 text-amber-300',
  confirmed: 'bg-blue-500/15 text-blue-300',
  packed: 'bg-cyan-500/15 text-cyan-300',
  shipped: 'bg-purple-500/15 text-purple-300',
  in_transit: 'bg-orange-500/15 text-orange-300',
  dispatched: 'bg-purple-500/15 text-purple-300',
  delivered: 'bg-green-500/15 text-green-300',
  cancelled: 'bg-red-500/15 text-red-300',
}

export default async function AdminDashboard() {
  const { actor } = await requireAdminContext('dashboard')
  const showOrders = can(actor.role, 'orders')
  const [orders, products, approvals] = await Promise.all([
    showOrders ? adminGetOrders() : Promise.resolve([]),
    can(actor.role, 'products') ? adminGetProducts() : Promise.resolve([]),
    adminGetPendingApprovals(),
  ])
  const pageApprovals = await adminGetPendingPageApprovals()
  const SECTION_PAGES: Record<ConfigGroup['section'], string> = {
    storefront: '/admin/storefront',
    business: '/admin/site-settings',
    orders: '/admin/order-settings',
    customers: '/admin/customers',
    inventory: '/admin/inventory',
  }
  const configHref = (key: string) => SECTION_PAGES[getConfigGroup(key)?.section ?? 'storefront']

  const totalRevenue = orders
    .filter((order) => order.status !== 'cancelled')
    .reduce((sum, order) => sum + Number(order.total_amount), 0)
  const pending = orders.filter((order) => order.status === 'pending').length
  const lowStockLines = can(actor.role, 'products') ? await adminGetLowStock() : []
  const lowStock = lowStockLines.length
  const recentOrders = orders.slice(0, 10)

  const stats = [
    { label: 'Total Orders', value: orders.length, sub: `${pending} pending` },
    {
      label: 'Revenue',
      value: `₹${totalRevenue.toLocaleString('en-IN')}`,
      sub: 'All time',
    },
    {
      label: 'Products',
      value: products.filter((product) => product.is_active).length,
      sub: `${lowStock} low stock`,
    },
    {
      label: 'Avg Order',
      value: orders.length
        ? `₹${Math.round(totalRevenue / orders.length).toLocaleString('en-IN')}`
        : '—',
      sub: 'Per order',
    },
  ]

  // Big buttons for the jobs people do most, in plain words.
  const quickTasks = [
    { label: 'See new orders', hint: pending ? `${pending} waiting for you` : 'Check and update orders', href: '/admin/orders', emoji: '📦', tint: '#fde9dc', permission: 'orders' as const },
    { label: 'Add a new product', hint: 'A new spice with photo and price', href: '/admin/products', emoji: '➕', tint: '#e3f5e8', permission: 'products' as const },
    { label: 'Change a price or photo', hint: 'Edit any product', href: '/admin/products', emoji: '✏️', tint: '#fdf0d5', permission: 'products' as const },
    { label: 'Update stock', hint: lowStock ? `${lowStock} running low` : 'How many packs are left', href: lowStock ? '/admin/inventory?filter=low' : '/admin/inventory', emoji: '📊', tint: '#e3ecfd', permission: 'products' as const },
    { label: 'Make a coupon or offer', hint: 'For example 10% off', href: '/admin/promotions', emoji: '🏷️', tint: '#efe6fb', permission: 'promos' as const },
    { label: 'Change homepage banner', hint: 'Pictures and words on the homepage', href: '/admin/storefront', emoji: '🖼️', tint: '#ddf3f7', permission: 'site_config' as const },
    { label: 'Pause or open the shop', hint: 'Shop controls', href: '/admin/settings', emoji: '⏯️', tint: '#fde8e6', permission: 'store_settings' as const },
    { label: 'WhatsApp order alerts', hint: 'Confirm orders from your phone', href: '/admin/whatsapp', emoji: '💬', tint: '#e3f5e8', permission: 'store_settings' as const },
    { label: 'Change phone or email', hint: 'Contact details on the website', href: '/admin/site-settings', emoji: '☎️', tint: '#f5f1ea', permission: 'site_config' as const },
  ].filter((task) => can(actor.role, task.permission))

  return (
    <div>
      <div className="mb-6">
        <h1 className="royal-title">Hello! What would you like to do?</h1>
        <p className="mt-2 text-[15px] text-white/60">Pick a task below. Each one takes you to the right page.</p>
      </div>

      {quickTasks.length > 0 && (
        <section aria-label="Quick tasks" className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {quickTasks.map((task) => (
            <Link key={task.label} href={task.href} className="group flex min-h-[88px] items-center gap-4 rounded-2xl border border-[#e4dccf] bg-white p-4 shadow-[0_1px_2px_#1f1a140d] transition hover:-translate-y-0.5 hover:border-[#c4431c] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4431c]">
              <span className="grid h-12 w-12 flex-none place-items-center rounded-xl text-2xl" style={{ background: task.tint }} aria-hidden="true">{task.emoji}</span>
              <span className="min-w-0">
                <span className="block text-base font-bold leading-5 text-[#1f1a14]">{task.label}</span>
                <span className="mt-1 block text-sm leading-5 text-[#6b5c4d]">{task.hint}</span>
              </span>
            </Link>
          ))}
        </section>
      )}

      {(approvals.length > 0 || pageApprovals.length > 0) && (
        <section className="mb-6 rounded-[2px] border border-gold/30 bg-gold/10 p-4">
          <h2 className="mb-2 text-sm font-semibold text-gold">Waiting for your approval</h2>
          <ul className="space-y-1 text-sm text-white/80">
            {approvals.map((item) => (
              <li key={item.key}>
                <Link href={`${configHref(item.key)}#${item.key}`} className="underline-offset-4 hover:underline">{item.label}</Link>
                <span className="text-white/45"> · draft by {item.updated_by_email ?? 'a team member'}</span>
              </li>
            ))}
            {pageApprovals.map((item) => (
              <li key={item.id}>
                <Link href={`/admin/pages/${item.id}`} className="underline-offset-4 hover:underline">Page: {item.title}</Link>
                <span className="text-white/45"> · draft by {item.updated_by_email ?? 'a team member'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lowStockLines.length > 0 && (
        <section className="mb-6 rounded-[2px] border border-amber-500/30 bg-amber-500/10 p-4">
          <h2 className="mb-2 text-sm font-semibold text-amber-300">Low on stock</h2>
          <ul className="space-y-1 text-sm text-white/80">
            {lowStockLines.slice(0, 6).map((line) => (
              <li key={line.key}>
                {line.productName}{line.packLabel ? ` · ${line.packLabel}` : ''}
                <span className="text-white/45"> · {line.stock} left</span>
              </li>
            ))}
          </ul>
          <Link href="/admin/inventory?filter=low" className="mt-2 inline-block text-xs font-semibold text-amber-300 underline-offset-4 hover:underline">
            {lowStockLines.length > 6 ? `See all ${lowStockLines.length} in Inventory` : 'Open Inventory'}
          </Link>
        </section>
      )}

      {!showOrders && (
        <p className="mb-6 text-sm text-white/55">Use the menu to manage the parts of the store your role can access.</p>
      )}

      {showOrders && <>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:mb-10">
        {stats.map((stat) => (
          <section
            key={stat.label}
            className="min-w-0 rounded-[2px] border border-white/10 bg-dark p-4 sm:p-5"
          >
            <div className="mb-2 truncate text-[10px] font-medium uppercase tracking-[0.16em] text-white/45 sm:text-[11px] sm:tracking-[0.2em]">
              {stat.label}
            </div>
            <div className="mb-1 break-words font-display text-2xl leading-none text-gold sm:text-3xl">
              {stat.value}
            </div>
            <div className="text-xs text-white/45">{stat.sub}</div>
          </section>
        ))}
      </div>

      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/50 sm:tracking-[0.3em]">
          Recent Orders
        </h2>
        <Link
          href="/admin/orders"
          className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gold transition-colors hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          View all
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      <section className="overflow-hidden rounded-[2px] border border-white/10 bg-dark">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-white/10">
                {['Order ID', 'Customer', 'Items', 'Amount', 'Status', 'Date'].map(
                  (heading) => (
                    <th
                      key={heading}
                      className="px-4 py-3 text-left text-[11px] font-medium uppercase tracking-[0.15em] text-white/35"
                    >
                      {heading}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {recentOrders.map((order) => (
                <tr
                  key={order.id}
                  className="border-b border-white/5 transition-colors last:border-0 hover:bg-white/[0.02]"
                >
                  <td className="px-4 py-3 font-mono text-xs text-gold">
                    {formatOrderNumber(order)}
                  </td>
                  <td className="px-4 py-3 text-white/75">
                    {order.customer_name}
                  </td>
                  <td className="px-4 py-3 text-white/50">
                    {order.order_items?.length ?? 0}
                  </td>
                  <td className="px-4 py-3 text-white">
                    ₹{Number(order.total_amount).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${STATUS_STYLES[order.status]}`}
                    >
                      {order.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-white/40">
                    {new Date(order.created_at).toLocaleDateString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-white/10 md:hidden">
          {recentOrders.map((order) => (
            <article key={order.id} className="p-4">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-gold">
                    {formatOrderNumber(order)}
                  </div>
                  <div className="mt-1 truncate text-sm font-medium text-white">
                    {order.customer_name}
                  </div>
                </div>
                <span
                  className={`flex-shrink-0 rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wider ${STATUS_STYLES[order.status]}`}
                >
                  {order.status.replace('_', ' ')}
                </span>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="text-xs leading-5 text-white/45">
                  <div>{order.order_items?.length ?? 0} items</div>
                  <time dateTime={order.created_at}>
                    {new Date(order.created_at).toLocaleDateString('en-IN')}
                  </time>
                </div>
                <div className="font-display text-2xl text-white">
                  ₹{Number(order.total_amount).toLocaleString('en-IN')}
                </div>
              </div>
            </article>
          ))}
        </div>

        {orders.length === 0 ? (
          <div className="px-4 py-14 text-center text-sm text-white/35">
            No orders yet.
          </div>
        ) : null}
      </section>
      </>}
    </div>
  )
}
