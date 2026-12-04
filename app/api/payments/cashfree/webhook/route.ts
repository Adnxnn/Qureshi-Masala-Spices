import { NextRequest, NextResponse } from 'next/server'
import { verifyCashfreeWebhook } from '@/lib/cashfree'
import { syncOrderPayment } from '@/lib/payments'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_AGE_MS = 15 * 60 * 1000

// Cashfree calls this after payment events. We verify the signature, then
// ask Cashfree's API for the real order state instead of trusting the body.
export async function POST(request: NextRequest) {
  const rawBody = await request.text()
  const signature = request.headers.get('x-webhook-signature')
  const timestamp = request.headers.get('x-webhook-timestamp')

  if (!verifyCashfreeWebhook(rawBody, signature, timestamp)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const sentAt = Number(timestamp)
  if (Number.isFinite(sentAt) && Math.abs(Date.now() - sentAt) > MAX_AGE_MS) {
    return NextResponse.json({ error: 'Stale webhook' }, { status: 401 })
  }

  let orderId: string | undefined
  try {
    orderId = JSON.parse(rawBody)?.data?.order?.order_id
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) {
    // Not one of our orders (e.g. a dashboard test event).
    return NextResponse.json({ received: true })
  }

  try {
    await syncOrderPayment(orderId)
    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('[Cashfree webhook] sync failed:', error)
    // 5xx makes Cashfree retry later.
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 })
  }
}
