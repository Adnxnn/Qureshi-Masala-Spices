import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabaseServer'
import { getAdminContext } from '@/lib/admin-auth'
import { can, ROLE_LABELS } from '@/lib/permissions'
import { ADMIN_NAV } from '@/lib/admin-nav'
import AdminSidebarClient from './_components/AdminSidebarClient'
import PageHelp from './_components/PageHelp'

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

  const navItems = ADMIN_NAV.filter((item) => can(admin.actor.role, item.permission)).map(({ permission: _permission, steps: _steps, ...item }) => item)

  return (
    <div className="admin-panel flex min-h-screen">
      <AdminSidebarClient
        navItems={navItems}
        roleLabel={ROLE_LABELS[admin.actor.role].label}
        email={admin.actor.email ?? ''}
        canSearch={can(admin.actor.role, 'search')}
      />

      <main id="admin-main-content" className="admin-mobile-content min-w-0 flex-1 overflow-x-hidden">
        <div className="mx-auto w-full max-w-[1400px] px-4 pb-10 pt-5 sm:px-6 sm:pt-7 md:p-8">
          <PageHelp />
          {children}
        </div>
      </main>
    </div>
  )
}
