import 'server-only'

import { createServerSupabaseClient } from './supabaseServer'
import { can, normaliseRole, type AdminRole, type Permission } from './permissions'
import type { AdminActor } from './activity'

export type AdminContext = {
  supabase: ReturnType<typeof createServerSupabaseClient>
  actor: AdminActor & { role: AdminRole }
}

// Signed-in admin with their role, or null.
export async function getAdminContext(): Promise<AdminContext | null> {
  const supabase = createServerSupabaseClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user) return null

  const { data: profile } = await (supabase as any)
    .from('users')
    .select('is_admin, admin_role, email')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile?.is_admin) return null

  return {
    supabase,
    actor: { id: user.id, email: profile.email ?? user.email ?? null, role: normaliseRole(profile.admin_role) },
  }
}

// Throws unless the signed-in admin has the permission.
export async function requireAdminContext(permission?: Permission): Promise<AdminContext> {
  const context = await getAdminContext()
  if (!context) throw new Error('You are not authorised to perform this action.')
  if (permission && !can(context.actor.role, permission)) {
    throw new Error('Your admin role does not allow this action.')
  }
  return context
}
