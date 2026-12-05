'use server'

import { requireAdminContext } from './admin-auth'
import { sendTestOrderAlert } from './whatsapp-server'

export type WhatsAppSetup = {
  keys: Array<{ name: string; label: string; present: boolean }>
  webhookUrl: string
}

const KEYS: Array<[string, string]> = [
  ['WHATSAPP_ACCESS_TOKEN', 'Access token (permanent, from Meta)'],
  ['WHATSAPP_PHONE_NUMBER_ID', 'Phone number ID'],
  ['WHATSAPP_ADMIN_NUMBER', 'Your own WhatsApp number (gets the alerts)'],
  ['META_APP_SECRET', 'App secret (checks messages really come from Meta)'],
  ['WHATSAPP_VERIFY_TOKEN', 'Verify token (any password you typed in Meta)'],
]

// Shows which WhatsApp keys are saved (never their values).
export async function adminGetWhatsAppSetup(): Promise<WhatsAppSetup> {
  await requireAdminContext('store_settings')
  const site = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.qmsfoods.in').replace(/\/$/, '')
  return {
    keys: KEYS.map(([name, label]) => ({ name, label, present: Boolean(process.env[name]?.trim()) })),
    webhookUrl: `${site}/api/whatsapp/webhook`,
  }
}

export async function adminSendWhatsAppTest(): Promise<{ ok: boolean; error?: string }> {
  await requireAdminContext('store_settings')
  return sendTestOrderAlert()
}
