import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'

// Cashfree Payment Gateway (PG) API, version 2026-01-01.
// Docs: https://www.cashfree.com/docs/api-reference/payments/latest/orders/create
const API_VERSION = '2026-01-01'

export type CashfreeMode = 'sandbox' | 'production'

type CashfreeConfig = {
  appId: string
  secretKey: string
  mode: CashfreeMode
  baseUrl: string
}

export function getCashfreeConfig(): CashfreeConfig | null {
  const appId = process.env.CASHFREE_APP_ID?.trim()
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim()
  if (!appId || !secretKey) return null

  const mode: CashfreeMode =
    process.env.CASHFREE_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox'

  return {
    appId,
    secretKey,
    mode,
    baseUrl: mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg',
  }
}

export function isCashfreeConfigured() {
  return getCashfreeConfig() !== null
}

async function cashfreeRequest<T>(
  config: CashfreeConfig,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown; idempotencyKey?: string },
): Promise<T> {
  const response = await fetch(`${config.baseUrl}${path}`, {
    method: init.method,
    headers: {
      'x-client-id': config.appId,
      'x-client-secret': config.secretKey,
      'x-api-version': API_VERSION,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.idempotencyKey ? { 'x-idempotency-key': init.idempotencyKey } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })

  const text = await response.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!response.ok) {
    const message = data?.message || text.slice(0, 300) || `HTTP ${response.status}`
    throw new Error(`Cashfree ${init.method} ${path} failed: ${response.status} ${message}`)
  }

  return data as T
}

export type CashfreeOrder = {
  cf_order_id: string | number
  order_id: string
  order_amount: number
  order_currency: string
  order_status: 'ACTIVE' | 'PAID' | 'EXPIRED' | 'TERMINATED' | 'TERMINATION_REQUESTED' | string
  payment_session_id: string
  order_expiry_time?: string
}

export type CashfreePayment = {
  cf_payment_id: string | number
  payment_status: 'SUCCESS' | 'FAILED' | 'PENDING' | 'USER_DROPPED' | 'NOT_ATTEMPTED' | 'CANCELLED' | 'VOID' | string
  payment_amount: number
  payment_time?: string
}

// Cashfree requires a 10-digit phone number.
function cashfreePhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}

export async function createCashfreeOrder(input: {
  orderId: string
  amount: number
  customerId: string
  customerName: string
  customerEmail: string
  customerPhone: string
  returnUrl: string
  notifyUrl: string
  expiresAt: Date
}): Promise<CashfreeOrder> {
  const config = getCashfreeConfig()
  if (!config) throw new Error('Cashfree is not configured')

  return cashfreeRequest<CashfreeOrder>(config, '/orders', {
    method: 'POST',
    idempotencyKey: input.orderId,
    body: {
      order_id: input.orderId,
      order_amount: Number(input.amount.toFixed(2)),
      order_currency: 'INR',
      customer_details: {
        customer_id: input.customerId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 50),
        customer_name: input.customerName.slice(0, 100),
        customer_email: input.customerEmail,
        customer_phone: cashfreePhone(input.customerPhone),
      },
      order_meta: {
        return_url: input.returnUrl,
        notify_url: input.notifyUrl,
      },
      order_expiry_time: input.expiresAt.toISOString(),
      order_note: `QMS order ${input.orderId.slice(0, 8).toUpperCase()}`,
    },
  })
}

export async function getCashfreeOrder(orderId: string): Promise<CashfreeOrder> {
  const config = getCashfreeConfig()
  if (!config) throw new Error('Cashfree is not configured')
  return cashfreeRequest<CashfreeOrder>(config, `/orders/${encodeURIComponent(orderId)}`, { method: 'GET' })
}

export async function getCashfreePayments(orderId: string): Promise<CashfreePayment[]> {
  const config = getCashfreeConfig()
  if (!config) throw new Error('Cashfree is not configured')
  const result = await cashfreeRequest<CashfreePayment[]>(
    config,
    `/orders/${encodeURIComponent(orderId)}/payments`,
    { method: 'GET' },
  )
  return Array.isArray(result) ? result : []
}

export async function createCashfreeRefund(input: {
  orderId: string
  amount: number
  refundId: string
  note: string
}) {
  const config = getCashfreeConfig()
  if (!config) throw new Error('Cashfree is not configured')
  return cashfreeRequest<{ refund_id: string; refund_status: string }>(
    config,
    `/orders/${encodeURIComponent(input.orderId)}/refunds`,
    {
      // refund_id is unique per order, so Cashfree rejects a duplicate refund.
      method: 'POST',
      body: {
        refund_amount: Number(input.amount.toFixed(2)),
        refund_id: input.refundId,
        refund_note: input.note.slice(0, 100),
      },
    },
  )
}

// Signature = Base64(HMAC-SHA256(timestamp + rawBody, secretKey)).
// https://www.cashfree.com/docs/payments/online/webhooks/signature-verification
export function verifyCashfreeWebhook(rawBody: string, signature: string | null, timestamp: string | null) {
  const config = getCashfreeConfig()
  if (!config || !signature || !timestamp) return false

  const expected = createHmac('sha256', config.secretKey).update(timestamp + rawBody).digest('base64')
  const expectedBuffer = Buffer.from(expected)
  const receivedBuffer = Buffer.from(signature)
  return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer)
}
