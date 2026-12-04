'use client'

import { load } from '@cashfreepayments/cashfree-js'

// Opens Cashfree's hosted payment page in the same tab. After payment,
// Cashfree sends the customer back to /payment/status?order_id=...
export async function openCashfreeCheckout(payment: { sessionId: string; mode: 'sandbox' | 'production' }) {
  const cashfree = await load({ mode: payment.mode })
  if (!cashfree) throw new Error('Cashfree could not be loaded')
  await cashfree.checkout({ paymentSessionId: payment.sessionId, redirectTarget: '_self' })
}
