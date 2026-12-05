import 'server-only'

import { createAdminSupabaseClient } from './supabaseAdmin'

export type AdminActor = { id: string; email: string | null; role: string }

export type ActivityEntry = {
  action: string            // e.g. 'update', 'publish', 'refund'
  entityType: string        // e.g. 'order', 'product', 'site_config'
  entityId?: string | null
  summary: string           // human sentence shown in the log
  before?: unknown
  after?: unknown
}

// Records an admin change. Never throws: a logging failure must not undo
// or block the change itself.
export async function logActivity(actor: AdminActor, entry: ActivityEntry) {
  try {
    const { error } = await (createAdminSupabaseClient() as any).from('admin_activity').insert({
      actor_id: actor.id || null,
      actor_email: actor.email,
      actor_role: actor.role,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      summary: entry.summary.slice(0, 500),
      before_value: entry.before === undefined ? null : entry.before,
      after_value: entry.after === undefined ? null : entry.after,
    })
    if (error) console.error('[activity] insert failed:', error.message)
  } catch (error) {
    console.error('[activity] unexpected failure:', error)
  }
}
