// Direct UPI payments to the shop's own UPI ID, using the standard UPI
// deep link (upi://pay) that every UPI app (GPay, PhonePe, Paytm, BHIM)
// understands. No payment company is involved, so the website cannot see
// whether money arrived: the customer enters the UTR from their UPI app and
// the owner checks it against the bank/UPI app before confirming the order.

const DEFAULT_UPI_ID = '8660808166@ptyes'
const DEFAULT_PAYEE_NAME = 'QMS Foods'

const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/

// What the server hands the browser to show the UPI payment screen.
export type PaymentStart = {
  orderId: string
  orderLabel: string
  upiId: string
  payeeName: string
  amount: number // rupees
  expiresAt: string | null
}

// Server only: reads env, falls back to the shop's UPI ID.
export function getUpiConfig(): { upiId: string; payeeName: string } | null {
  const upiId = process.env.UPI_ID?.trim() || DEFAULT_UPI_ID
  const payeeName = process.env.UPI_PAYEE_NAME?.trim() || DEFAULT_PAYEE_NAME
  if (!UPI_ID_PATTERN.test(upiId)) return null
  return { upiId, payeeName }
}

export function isUpiConfigured() {
  return getUpiConfig() !== null
}

// upi://pay?pa=<id>&pn=<name>&am=<amount>&cu=INR&tn=<note>
export function buildUpiLink(payment: Pick<PaymentStart, 'upiId' | 'payeeName' | 'amount' | 'orderLabel'>) {
  const params = [
    `pa=${payment.upiId}`,
    `pn=${encodeURIComponent(payment.payeeName)}`,
    `am=${payment.amount.toFixed(2)}`,
    'cu=INR',
    `tn=${encodeURIComponent(`QMS order ${payment.orderLabel}`)}`,
  ]
  return `upi://pay?${params.join('&')}`
}

// UPI transaction reference (UTR / UPI Ref No.) is 12 digits.
export function normaliseUtr(value: string) {
  const digits = value.replace(/\s+/g, '')
  return /^\d{12}$/.test(digits) ? digits : null
}
