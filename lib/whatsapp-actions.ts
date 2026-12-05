'use server'

import { requireAdminContext } from './admin-auth'
import { logActivity } from './activity'
import { runWhatsAppSetup, type SetupStep } from './whatsapp-setup'
import { sendTestOrderAlert } from './whatsapp-server'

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

export async function adminSendWhatsAppTest(): Promise<{ ok: boolean; error?: string }> {
  await requireAdminContext('store_settings')
  return sendTestOrderAlert()
}
