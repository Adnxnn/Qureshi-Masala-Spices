'use server'

import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { runWhatsAppSetup, type SetupStep } from './whatsapp-setup'
import { sendTestOrderAlert, type TestAlertResult } from './whatsapp-server'
import { getDeliveryStatus, type DeliveryStatus } from './whatsapp-delivery'
import { listSupportRequests, setSupportRequestStatus } from './support-requests'

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.qmsfoods.in').replace(/\/$/, '')

// Connects the website to WhatsApp using the keys saved in Vercel.
export async function adminRunWhatsAppSetup(): Promise<{ steps: SetupStep[]; ready: boolean }> {
  const { actor } = await requireAdminContext('store_settings')
  const result = await runWhatsAppSetup(siteUrl())
  await logActivity(actor, {
    action: 'whatsapp_setup',
    entityType: 'settings',
    summary: result.ready ? 'Set up WhatsApp order alerts: everything is ready' : `Ran WhatsApp set-up: ${result.steps.filter((step) => !step.ok).map((step) => step.label).join(', ') || 'waiting'} still to do`,
    after: result.steps.map(({ id, ok, warning }) => ({ id, ok, warning })),
  })
  return result
}

export async function adminSendWhatsAppTest(): Promise<TestAlertResult> {
  await requireAdminContext('store_settings')
  return sendTestOrderAlert()
}

// What Meta reported for a sent message (delivered, read or why it failed).
export async function adminGetWhatsAppDelivery(messageId: string): Promise<DeliveryStatus | null> {
  await requireAdminContext('store_settings')
  if (!/^wamid\.[\w=+/-]+$/.test(messageId)) return null
  return getDeliveryStatus(messageId)
}

// Customer requests from the WhatsApp menu.
export async function adminListSupportRequests(status: 'open' | 'resolved' | 'all' = 'open') {
  await requireAdminContext('orders')
  return listSupportRequests(status === 'resolved' || status === 'all' ? status : 'open')
}

export async function adminSetSupportRequestStatus(id: string, status: 'open' | 'resolved') {
  const { actor } = await requireAdminContext('orders')
  if (!/^[0-9a-f-]{36}$/i.test(id) || (status !== 'open' && status !== 'resolved')) throw new Error('Invalid request.')
  await setSupportRequestStatus(id, status)
  await logActivity(actor, { action: 'support_request_status', entityType: 'settings', summary: `Marked a WhatsApp request as ${status}`, after: { id, status } })
}
