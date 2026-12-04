import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import { getAdminContext } from '@/lib/admin-auth'
import { can, ROLE_LABELS, type Permission } from '@/lib/permissions'
import AdminSidebarClient from './_components/AdminSidebarClient'

type AdminIconName =
  | 'dashboard'
  | 'products'
  | 'recipes'
  | 'orders'
  | 'promos'
  | 'homepage'
  | 'settings'
  | 'site'
  | 'team'
  | 'activity'
  | 'storefront'
  | 'pages'
  | 'media'
  | 'categories'
  | 'returns'
  | 'reports'
  | 'ordersettings'
  | 'customers'
  | 'inventory'

type AdminNavItem = {
  href: string
  label: string
  icon: AdminIconName
  permission: Permission
}

const NAV_ITEMS: AdminNavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: 'dashboard', permission: 'dashboard' },
  { href: '/admin/orders', label: 'Orders', icon: 'orders', permission: 'orders' },
  { href: '/admin/returns', label: 'Returns', icon: 'returns', permission: 'orders' },
  { href: '/admin/reports', label: 'Reports', icon: 'reports', permission: 'orders' },
  { href: '/admin/order-settings', label: 'Order Settings', icon: 'ordersettings', permission: 'site_config' },
  { href: '/admin/customers', label: 'Customers', icon: 'customers', permission: 'customers' },
  { href: '/admin/products', label: 'Products', icon: 'products', permission: 'products' },
  { href: '/admin/inventory', label: 'Inventory', icon: 'inventory', permission: 'products' },
  { href: '/admin/categories', label: 'Categories', icon: 'categories', permission: 'products' },
  { href: '/admin/recipes', label: 'Recipes', icon: 'recipes', permission: 'recipes' },
  { href: '/admin/promotions', label: 'Offers', icon: 'promos', permission: 'promos' },
  { href: '/admin/storefront', label: 'Storefront', icon: 'storefront', permission: 'site_config' },
  { href: '/admin/homepage', label: 'Deal & Reviews', icon: 'homepage', permission: 'homepage' },
  { href: '/admin/pages', label: 'Pages', icon: 'pages', permission: 'homepage' },
  { href: '/admin/media', label: 'Media Library', icon: 'media', permission: 'homepage' },
  { href: '/admin/settings', label: 'Store Settings', icon: 'settings', permission: 'store_settings' },
  { href: '/admin/site-settings', label: 'Site Settings', icon: 'site', permission: 'site_config' },
  { href: '/admin/team', label: 'Team', icon: 'team', permission: 'team' },
  { href: '/admin/activity', label: 'Activity Log', icon: 'activity', permission: 'activity' },
]

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const {
    data: { user },
  } = await createServerSupabaseClient().auth.getUser()

  if (!user) {
    redirect('/admin/login')
  }

  const admin = await getAdminContext()
  if (!admin) {
    redirect('/')
  }

  const navItems = NAV_ITEMS.filter((item) => can(admin.actor.role, item.permission)).map(({ permission: _permission, ...item }) => item)

  return (
    <div className="admin-panel royal-grain flex min-h-screen bg-[#080705]">
      <AdminSidebarClient
        navItems={navItems}
        roleLabel={ROLE_LABELS[admin.actor.role].label}
        email={admin.actor.email ?? ''}
        canSearch={can(admin.actor.role, 'search')}
      />

      <main
        id="admin-main-content"
        className="admin-mobile-content min-w-0 flex-1 overflow-x-hidden bg-[radial-gradient(circle_at_82%_0%,rgba(91,23,24,0.12),transparent_26rem)]"
      >
        <div className="mx-auto w-full max-w-[1600px] px-4 pb-8 pt-5 sm:px-6 sm:pb-10 sm:pt-7 md:p-8">
          {children}
        </div>
      </main>
    </div>
  )
}
