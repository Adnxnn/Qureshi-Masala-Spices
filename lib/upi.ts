// Direct UPI payments to the shop's own UPI ID, using the standard UPI
// deep link (upi://pay) that every UPI app (GPay, PhonePe, Paytm, BHIM)
// understands. No payment company is involved, so the website cannot see
// whether money arrived: the customer enters the UTR from their UPI app and
// the owner checks it against the bank/UPI app before confirming the order.

const DEFAULT_UPI_ID = 'adnanaslam1704-1@oksbi'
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

type UpiLinkInput = Pick<PaymentStart, 'upiId' | 'payeeName' | 'amount' | 'orderLabel'>

// pa=<id>&pn=<name>&am=<amount>&cu=INR&tn=<note>
function upiQuery(payment: UpiLinkInput) {
  return [
    `pa=${payment.upiId}`,
    `pn=${encodeURIComponent(payment.payeeName)}`,
    `am=${payment.amount.toFixed(2)}`,
    'cu=INR',
    `tn=${encodeURIComponent(`QMS order ${payment.orderLabel}`)}`,
  ].join('&')
}

// Generic link: the phone opens its default UPI app (or asks which one).
export function buildUpiLink(payment: UpiLinkInput) {
  return `upi://pay?${upiQuery(payment)}`
}

export type UpiApp = 'gpay' | 'phonepe' | 'paytm'

export const UPI_APPS: Array<{ id: UpiApp; label: string; androidPackage: string; iosScheme: string }> = [
  { id: 'gpay', label: 'Google Pay', androidPackage: 'com.google.android.apps.nbu.paisa.user', iosScheme: 'gpay://upi/pay' },
  { id: 'phonepe', label: 'PhonePe', androidPackage: 'com.phonepe.app', iosScheme: 'phonepe://pay' },
  { id: 'paytm', label: 'Paytm', androidPackage: 'net.one97.paytm', iosScheme: 'paytmmp://pay' },
]

// Link that opens one specific UPI app instead of the phone's default (which
// may be WhatsApp). On Android an intent link names the app's package; if the
// app is missing, Chrome opens its Play Store page. iOS uses each app's scheme.
export function buildUpiAppLink(payment: UpiLinkInput, app: UpiApp, platform: 'android' | 'ios') {
  const target = UPI_APPS.find((entry) => entry.id === app)!
  const query = upiQuery(payment)
  if (platform === 'ios') return `${target.iosScheme}?${query}`
  return `intent://pay?${query}#Intent;scheme=upi;package=${target.androidPackage};end`
}

// UPI transaction reference (UTR / UPI Ref No.) is 12 digits.
export function normaliseUtr(value: string) {
  const digits = value.replace(/\s+/g, '')
  return /^\d{12}$/.test(digits) ? digits : null
}
