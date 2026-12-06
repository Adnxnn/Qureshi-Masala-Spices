import 'server-only'
import { createAdminSupabaseClient } from './supabaseAdmin'
import { emptyInboxState, INBOX_KEY, normaliseInboxState, pruneInboxState, type InboxState } from './whatsapp-inbox'

// Durable WhatsApp bookkeeping in the existing site_config table (one row),
// so it survives across Vercel instances. A tiny race between two parallel
// instances is accepted.

export async function loadInbox(): Promise<InboxState> {
  const { data, error } = await (createAdminSupabaseClient() as any).from('site_config').select('value').eq('key', INBOX_KEY).maybeSingle()
  if (error) throw new Error(`could not read ${INBOX_KEY}: ${error.message}`)
  return data?.value ? normaliseInboxState(data.value) : emptyInboxState()
}

export async function saveInbox(state: InboxState): Promise<void> {
  const { error } = await (createAdminSupabaseClient() as any)
    .from('site_config')
    .upsert({ key: INBOX_KEY, value: state, published_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw new Error(`could not save ${INBOX_KEY}: ${error.message}`)
}

// Returns true when this call is the first to claim the confirmation for the order.
export async function claimOrderConfirmation(orderId: string): Promise<boolean> {
  const now = Date.now()
  const state = await loadInbox()
  if (state.confirmations.some((entry) => entry.id === orderId)) return false
  await saveInbox(pruneInboxState({ ...state, confirmations: [...state.confirmations, { id: orderId, t: now }] }, now))
  return true
}

// Lets a later retry send the confirmation again after a failed send.
export async function releaseOrderConfirmation(orderId: string): Promise<void> {
  const state = await loadInbox()
  await saveInbox({ ...state, confirmations: state.confirmations.filter((entry) => entry.id !== orderId) })
}

// Durable "seen this message id" check for button presses. True the first time.
export async function claimMessage(messageId: string): Promise<boolean> {
  const now = Date.now()
  const state = await loadInbox()
  if (state.ids.some((entry) => entry.id === messageId)) return false
  await saveInbox(pruneInboxState({ ...state, ids: [...state.ids, { id: messageId, t: now }] }, now))
  return true
}