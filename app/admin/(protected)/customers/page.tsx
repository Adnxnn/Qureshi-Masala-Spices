import { requireAdminContext } from '@/lib/admin-auth'
import { can } from '@/lib/permissions'
import CustomersClient from './CustomersClient'

export const dynamic = 'force-dynamic'

export default async function CustomersPage() {
  const { actor } = await requireAdminContext('customers')
  return <CustomersClient canEditRules={can(actor.role, 'site_config')} />
}
