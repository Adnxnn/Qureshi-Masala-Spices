// Admin roles and what each can do. Shared by server checks and the
// admin menu, so both always agree.

export const ADMIN_ROLES = ['owner', 'manager', 'editor', 'orders'] as const
export type AdminRole = (typeof ADMIN_ROLES)[number]

export const PERMISSIONS = [
  'dashboard',
  'orders',          // view and update orders
  'customers',       // customer list, notes, tags, blocking
  'payments',        // refunds and payment re-checks
  'products',
  'recipes',
  'promos',
  'homepage',
  'store_settings',  // open/closed, pack sizes, online payments
  'site_config',     // edit drafts in Site Settings
  'publish',         // publish / approve drafts, roll back versions
  'team',            // add or remove admins, change roles
  'activity',        // read the activity log
  'search',
] as const
export type Permission = (typeof PERMISSIONS)[number]

const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  manager: PERMISSIONS.filter((permission) => permission !== 'team'),
  editor: ['dashboard', 'products', 'recipes', 'homepage', 'site_config', 'search'],
  orders: ['dashboard', 'orders', 'customers', 'search'],
}

export const ROLE_LABELS: Record<AdminRole, { label: string; description: string }> = {
  owner: { label: 'Owner', description: 'Full access, including the team.' },
  manager: { label: 'Manager', description: 'Everything except managing the team.' },
  editor: { label: 'Editor', description: 'Products, recipes and homepage. Drafts need approval to publish.' },
  orders: { label: 'Orders staff', description: 'View and update orders and customers.' },
}

export function normaliseRole(role: string | null | undefined): AdminRole {
  return (ADMIN_ROLES as readonly string[]).includes(role ?? '') ? (role as AdminRole) : 'owner'
}

export function can(role: AdminRole | null | undefined, permission: Permission) {
  if (!role) return false
  return ROLE_PERMISSIONS[role].includes(permission)
}
