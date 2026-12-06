import 'server-only'
import { getAlertTemplate, metaErrorMessage } from './whatsapp-server'
import { createAdminSupabaseClient } from './supabaseAdmin'

// Sets up the WhatsApp (Meta) connection from the website's server, using the
// keys saved in Vercel. Nothing secret is ever returned to the browser.
//
// Steps: read the app from the token -> check the token -> check the phone
// number -> make sure an order-alert template with Confirm/Reject buttons
// exists (create one if not) -> connect the app to the WhatsApp account ->
// point Meta's webhook at this website.

const API = () => `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || 'v23.0'}`
export const QMS_TEMPLATE_NAME = 'qms_order_alert'
export const QMS_RECEIVED_TEMPLATE_NAME = 'qms_order_received'
const SETUP_KEY = 'whatsapp_setup'

export type SetupStep = { id: string; label: string; ok: boolean; detail: string; warning?: boolean }

type Graph = { ok: boolean; status: number; data: any; raw: string }
async function graph(path: string, init: { method?: string; token: string; body?: unknown; query?: Record<string, string> }): Promise<Graph> {
  const url = new URL(`${API()}/${path.replace(/^\//, '')}`)
  for (const [key, value] of Object.entries(init.query ?? {})) url.searchParams.set(key, value)
  const response = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${init.token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  const raw = await response.text()
  let data: any = null
  try { data = JSON.parse(raw) } catch { /* not JSON */ }
  return { ok: response.ok, status: response.status, data, raw }
}

// Saves part of the setup state without wiping the other parts.
async function saveSetupPatch(patch: Record<string, unknown>) {
  const db = createAdminSupabaseClient() as any
  const { data } = await db.from('site_config').select('value').eq('key', SETUP_KEY).maybeSingle()
  await db.from('site_config').upsert({ key: SETUP_KEY, value: { ...(data?.value ?? {}), ...patch }, published_at: new Date().toISOString() }, { onConflict: 'key' })
}
const saveAlertTemplate = (name: string, language: string) => saveSetupPatch({ template_name: name, template_language: language })
const RECEIVED_BODY = 'Thank you for shopping with QMS!\n\nYour order has been successfully received.\n\nOrder Number: {{1}}\n\nWe will keep you updated on your order status.\n\nThank you for choosing us!'
const receivedFits = (template: any) => {
  const body = (template?.components ?? []).find((c: any) => c.type === 'BODY')
  return new Set(String(body?.text ?? '').match(/\{\{\d+\}\}/g) ?? []).size === 1
}

// A template fits if it matches exactly what we send: 7 body fields and 2 quick-reply buttons.
function templateFits(template: any) {
  const body = (template?.components ?? []).find((c: any) => c.type === 'BODY')
  const vars = new Set(String(body?.text ?? '').match(/\{\{\d+\}\}/g) ?? [])
  const buttons = (template?.components ?? []).find((c: any) => c.type === 'BUTTONS')?.buttons ?? []
  const quick = buttons.filter((b: any) => b.type === 'QUICK_REPLY').length
  return vars.size === 7 && quick === 2 && buttons.length === 2
}

const TEMPLATE_BODY = [
  'New QMS order {{1}}',
  'Customer: {{2}}',
  'Phone: {{3}}',
  'Address: {{4}}',
  'Items: {{5}}',
  'Total: ₹{{6}}',
  'Note: {{7}}',
  '',
  'Tap Confirm to accept or Reject to cancel this order.',
].join('\n')

export async function runWhatsAppSetup(siteUrl: string): Promise<{ steps: SetupStep[]; ready: boolean }> {
  const steps: SetupStep[] = []
  const add = (step: SetupStep) => { steps.push(step); return step.ok }
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim()
  const appSecret = process.env.META_APP_SECRET?.trim()
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').replace(/\D/g, '')
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim()
  let wabaId = (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? '').replace(/\D/g, '')

  const missing = [
    !token && 'WHATSAPP_ACCESS_TOKEN', !appSecret && 'META_APP_SECRET', !phoneId && 'WHATSAPP_PHONE_NUMBER_ID',
    !verifyToken && 'WHATSAPP_VERIFY_TOKEN', !process.env.WHATSAPP_ADMIN_NUMBER?.trim() && 'WHATSAPP_ADMIN_NUMBER',
  ].filter(Boolean)
  if (!add({ id: 'keys', label: 'Keys saved in Vercel', ok: missing.length === 0, detail: missing.length ? `Missing: ${missing.join(', ')}` : 'All 5 keys are saved.' })) return { steps, ready: false }

  // 1. Which Meta app the token belongs to.
  const app = await graph('app', { token: token! })
  if (!add({ id: 'app', label: 'Meta app found', ok: app.ok && Boolean(app.data?.id), detail: app.ok ? `App: ${app.data?.name ?? app.data?.id}` : metaErrorMessage(app.raw) })) return { steps, ready: false }
  const appId = String(app.data.id)
  const appToken = `${appId}|${appSecret}`

  // 2. Is the token valid, permanent and allowed to manage WhatsApp?
  const debug = await graph('debug_token', { token: appToken, query: { input_token: token! } })
  const info = debug.data?.data
  if (!debug.ok || !info) {
    add({ id: 'token', label: 'Access token', ok: false, detail: debug.ok ? 'Meta did not return token details.' : `${metaErrorMessage(debug.raw)} (This can also mean META_APP_SECRET is wrong.)` })
    return { steps, ready: false }
  }
  const scopes: string[] = info.scopes ?? []
  const needed = ['whatsapp_business_messaging', 'whatsapp_business_management'].filter((scope) => !scopes.includes(scope))
  const expires = Number(info.expires_at ?? 0)
  const permanent = expires === 0
  if (!wabaId) {
    const granular = (info.granular_scopes ?? []).find((g: any) => g.scope === 'whatsapp_business_management')
    wabaId = String(granular?.target_ids?.[0] ?? '')
  }
  add({
    id: 'token',
    label: 'Access token',
    ok: Boolean(info.is_valid) && needed.length === 0,
    warning: Boolean(info.is_valid) && needed.length === 0 && !permanent,
    detail: !info.is_valid ? 'The token is not valid any more. Make a new permanent token (see help below).'
      : needed.length ? `The token is missing permission: ${needed.join(', ')}.`
      : permanent ? `Valid and permanent (${info.type === 'SYSTEM_USER' ? 'system user' : info.type?.toLowerCase() ?? 'token'}).`
      : `Valid, but it stops working on ${new Date(expires * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. Make a permanent token before then.`,
  })
  if (!info.is_valid || needed.length) return { steps, ready: false }

  // 3. The business phone number.
  const phone = await graph(phoneId, { token: token!, query: { fields: 'display_phone_number,verified_name,quality_rating' } })
  if (!add({ id: 'phone', label: 'Business phone number', ok: phone.ok, detail: phone.ok ? `${phone.data?.verified_name ?? ''} ${phone.data?.display_phone_number ?? ''}`.trim() : metaErrorMessage(phone.raw) })) return { steps, ready: false }
  const businessDigits = String(phone.data?.display_phone_number ?? '').replace(/\D/g, '')
  const ownerDigits = (process.env.WHATSAPP_ADMIN_NUMBER ?? '').replace(/\D/g, '')
  const sameNumber = Boolean(businessDigits) && (businessDigits === ownerDigits || businessDigits.endsWith(ownerDigits.slice(-10)))
  if (!add({ id: 'owner', label: 'Number that gets the alerts', ok: !sameNumber && ownerDigits.length >= 11, detail: sameNumber ? 'The alert number is the SAME as your business WhatsApp number. WhatsApp cannot send a message to itself. Set WHATSAPP_ADMIN_NUMBER in Vercel to your personal WhatsApp number (with 91 in front), then redeploy.' : ownerDigits.length < 11 ? 'The alert number must include the country code, for example 919876543210 (no + or spaces). Fix WHATSAPP_ADMIN_NUMBER in Vercel.' : `Alerts go to the number ending in ${ownerDigits.slice(-4)}.` })) return { steps, ready: false }

  if (!add({ id: 'waba', label: 'WhatsApp Business account', ok: Boolean(wabaId), detail: wabaId ? 'Found.' : 'Add WHATSAPP_BUSINESS_ACCOUNT_ID in Vercel (WhatsApp Manager → Account tools → Account ID).' })) return { steps, ready: false }

  // 4. Order-alert template with Confirm / Reject buttons.
  const list = await graph(`${wabaId}/message_templates`, { token: token!, query: { fields: 'name,status,language,components,category', limit: '250' } })
  if (!list.ok) {
    add({ id: 'template', label: 'Order alert message', ok: false, detail: metaErrorMessage(list.raw) })
    return { steps, ready: false }
  }
  const templates: any[] = list.data?.data ?? []
  const current = await getAlertTemplate()
  const usable = (t: any) => t.status === 'APPROVED' && templateFits(t)
  const pick = templates.find((t) => t.name === current.name && t.language === current.language && usable(t))
    ?? templates.find((t) => t.name === QMS_TEMPLATE_NAME && usable(t))
    ?? templates.find((t) => t.name === 'new_order_alert' && usable(t))
  let templateReady = false
  if (pick) {
    await saveAlertTemplate(pick.name, pick.language)
    templateReady = add({ id: 'template', label: 'Order alert message (with Confirm and Reject buttons)', ok: true, detail: `Using approved template "${pick.name}".` })
  } else {
    const ours = templates.find((t) => t.name === QMS_TEMPLATE_NAME)
    if (ours && ours.status === 'PENDING') {
      add({ id: 'template', label: 'Order alert message (with Confirm and Reject buttons)', ok: false, warning: true, detail: 'Created and waiting for Meta to approve it. This usually takes a few minutes, sometimes up to 24 hours. Press "Set up WhatsApp for me" again later.' })
    } else if (ours && ours.status === 'REJECTED') {
      add({ id: 'template', label: 'Order alert message (with Confirm and Reject buttons)', ok: false, detail: 'Meta rejected the order alert message. Delete "qms_order_alert" in WhatsApp Manager → Message templates, then press the button again.' })
    } else {
      const created = await graph(`${wabaId}/message_templates`, {
        method: 'POST',
        token: token!,
        body: {
          name: QMS_TEMPLATE_NAME,
          language: 'en_US',
          category: 'UTILITY',
          components: [
            { type: 'BODY', text: TEMPLATE_BODY, example: { body_text: [['QMS-1001', 'Ayesha Khan', '+91 98765 43210', '12 MG Road, Bengaluru, 560001', 'Biryani Masala (200 g) x 1 = ₹150', '150', 'Please call before delivery']] } },
            { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirm' }, { type: 'QUICK_REPLY', text: 'Reject' }] },
          ],
        },
      })
      const status = created.data?.status
      if (created.ok && status === 'APPROVED') {
        await saveAlertTemplate(QMS_TEMPLATE_NAME, 'en_US')
        templateReady = add({ id: 'template', label: 'Order alert message (with Confirm and Reject buttons)', ok: true, detail: 'Created and approved.' })
      } else {
        add({ id: 'template', label: 'Order alert message (with Confirm and Reject buttons)', ok: false, warning: created.ok, detail: created.ok ? 'Created and sent to Meta for approval. This usually takes a few minutes, sometimes up to 24 hours. Press "Set up WhatsApp for me" again later.' : metaErrorMessage(created.raw) })
      }
    }
  }

  // 4b. Customer "order received" message (a UTILITY template, so it can be sent
  // to a customer who has not messaged us). Optional for the owner alerts.
  const receivedLabel = 'Customer order confirmation message'
  const received = templates.find((t) => t.name === QMS_RECEIVED_TEMPLATE_NAME && t.language === 'en_US')
  if (received && received.status === 'APPROVED' && receivedFits(received)) {
    await saveSetupPatch({ received_template_name: received.name, received_template_language: received.language })
    add({ id: 'received_template', label: receivedLabel, ok: true, detail: `Using approved template "${received.name}". Customers get this once per order.` })
  } else if (received) {
    await saveSetupPatch({ received_template_name: null, received_template_language: null })
    const waiting = received.status === 'PENDING' || received.status === 'IN_APPEAL'
    add({
      id: 'received_template', label: receivedLabel, ok: true, warning: true,
      detail: waiting ? 'Created and waiting for Meta to approve it (usually minutes, sometimes up to 24 hours). Customers get no confirmation until then. Press "Set up WhatsApp for me" again later.'
        : received.status === 'APPROVED' ? 'The template does not have exactly one field. Delete "qms_order_received" in WhatsApp Manager → Message templates, then press the button again.'
        : `Meta status is ${received.status}. Delete "${QMS_RECEIVED_TEMPLATE_NAME}" in WhatsApp Manager → Message templates, then press the button again. Customers get no confirmation until it is approved.`,
    })
  } else {
    const created = await graph(`${wabaId}/message_templates`, {
      method: 'POST',
      token: token!,
      body: { name: QMS_RECEIVED_TEMPLATE_NAME, language: 'en_US', category: 'UTILITY', components: [{ type: 'BODY', text: RECEIVED_BODY, example: { body_text: [['#103']] } }] },
    })
    if (created.ok) {
      if (created.data?.status === 'APPROVED') await saveSetupPatch({ received_template_name: QMS_RECEIVED_TEMPLATE_NAME, received_template_language: 'en_US' })
      add({ id: 'received_template', label: receivedLabel, ok: true, warning: created.data?.status !== 'APPROVED', detail: created.data?.status === 'APPROVED' ? 'Created and approved.' : 'Created and sent to Meta for approval (usually minutes, sometimes up to 24 hours). Press "Set up WhatsApp for me" again later. Customers get no confirmation until it is approved.' })
    } else {
      add({ id: 'received_template', label: receivedLabel, ok: true, warning: true, detail: `Could not create it: ${metaErrorMessage(created.raw)}` })
    }
  }
  // 5. Let the app receive this WhatsApp account's messages.
  const subscribe = await graph(`${wabaId}/subscribed_apps`, { method: 'POST', token: token! })
  add({ id: 'subscribe', label: 'Website allowed to receive your WhatsApp messages', ok: subscribe.ok, detail: subscribe.ok ? 'Connected.' : metaErrorMessage(subscribe.raw) })

  // 6. Point Meta's webhook at this website (Meta checks it straight away).
  const callback = `${siteUrl.replace(/\/$/, '')}/api/whatsapp/webhook`
  const hook = await graph(`${appId}/subscriptions`, {
    method: 'POST',
    token: appToken,
    query: { object: 'whatsapp_business_account', callback_url: callback, verify_token: verifyToken!, fields: 'messages', include_values: 'true' },
  })
  add({ id: 'webhook', label: 'Button presses come back to the website', ok: hook.ok && hook.data?.success !== false, detail: hook.ok ? `Webhook set to ${callback}` : metaErrorMessage(hook.raw) })

  const ready = steps.every((step) => step.ok) && templateReady
  return { steps, ready }
}
