'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, Clock, Copy, Loader2, Smartphone, XCircle } from 'lucide-react'
import QRCode from 'qrcode'
import { checkOrderPayment, resumeOrderPayment, submitUpiPayment } from '@/lib/actions'
import { buildUpiAppLink, buildUpiLink, UPI_APPS, type PaymentStart } from '@/lib/upi'

type View = 'checking' | 'pay' | 'verifying' | 'paid' | 'expired' | 'missing'

// While the owner checks the payment, look for updates now and then.
const POLL_INTERVAL_MS = 15000
const MAX_POLLS = 40

function UpiPayPanel({ payment, retry, onSubmitted }: { payment: PaymentStart; retry: boolean; onSubmitted: () => void }) {
  const [qr, setQr] = useState('')
  const [utr, setUtr] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [platform, setPlatform] = useState<'android' | 'ios' | 'desktop'>('desktop')
  const link = buildUpiLink(payment)

  useEffect(() => {
    const agent = navigator.userAgent
    setPlatform(/android/i.test(agent) ? 'android' : /iphone|ipad|ipod/i.test(agent) ? 'ios' : 'desktop')
  }, [])

  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(''))
  }, [link])

  async function copyId() {
    try {
      await navigator.clipboard.writeText(payment.upiId)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard can be blocked; the ID is visible anyway.
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const result = await submitUpiPayment(payment.orderId, utr)
    setBusy(false)
    if (result.success === false) {
      setError(result.error)
      return
    }
    onSubmitted()
  }

  const amount = payment.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })

  return (
    <div className="mx-auto mt-8 max-w-md rounded-2xl border border-gold/30 bg-black/30 p-5 text-left">
      {retry && (
        <p role="alert" className="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          We could not find this payment. Please check the UTR number and send it again, or pay now.
        </p>
      )}
      <p className="text-center text-sm text-white/60">Amount to pay</p>
      <p className="text-center font-display text-4xl text-gold">₹{amount}</p>

      {platform !== 'desktop' && (
        <div className="mt-5">
          <p className="mb-2 text-center text-xs text-white/55">Choose your UPI app:</p>
          <div className="grid grid-cols-3 gap-2">
            {UPI_APPS.map((app) => (
              <a key={app.id} href={buildUpiAppLink(payment, app.id, platform)} className="royal-button flex min-h-11 items-center justify-center px-2 text-center text-sm">
                {app.label}
              </a>
            ))}
          </div>
          <a href={link} className="mt-3 flex items-center justify-center gap-2 text-sm text-white/70 underline-offset-4 hover:text-gold hover:underline">
            <Smartphone size={16} aria-hidden="true" /> Other UPI app (BHIM, bank app…)
          </a>
        </div>
      )}

      {qr && (
        <div className="mt-5 flex flex-col items-center">
          <p className="mb-2 text-xs text-white/55">{platform === 'desktop' ? 'Scan with any UPI app on your phone:' : 'Or scan this QR from another phone:'}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`UPI QR code to pay ₹${amount} to ${payment.upiId}`} width={200} height={200} className="rounded-lg bg-white p-2" />
        </div>
      )}

      <button type="button" onClick={() => void copyId()} className="mx-auto mt-4 flex items-center gap-2 text-sm text-white/70 hover:text-gold">
        UPI ID: <span className="font-mono">{payment.upiId}</span> <Copy size={14} aria-hidden="true" /> {copied && <span className="text-green-400">Copied</span>}
      </button>

      <form onSubmit={(event) => void submit(event)} className="mt-6 border-t border-white/10 pt-5">
        <label htmlFor="utr" className="block text-sm font-medium text-white">After paying, enter the UTR number</label>
        <p className="mt-1 text-xs text-white/50">Your UPI app shows a 12-digit UTR or &quot;UPI Ref No.&quot; on the payment receipt.</p>
        <input
          id="utr"
          inputMode="numeric"
          autoComplete="off"
          maxLength={14}
          value={utr}
          onChange={(event) => setUtr(event.target.value.replace(/[^\d ]/g, ''))}
          placeholder="e.g. 412345678901"
          className="mt-3 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 font-mono text-white outline-none focus:border-gold"
        />
        {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={busy || utr.replace(/\s/g, '').length !== 12} className="royal-button mt-4 w-full disabled:opacity-50">
          {busy ? 'Sending…' : 'I have paid'}
        </button>
      </form>
      {payment.expiresAt && (
        <p className="mt-4 text-center text-xs text-white/45">
          Please pay by {new Date(payment.expiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. After that the order is cancelled and the items are released.
        </p>
      )}
    </div>
  )
}

function PaymentStatus() {
  const params = useSearchParams()
  const orderId = params.get('order_id') ?? ''
  const [view, setView] = useState<View>('checking')
  const [payment, setPayment] = useState<PaymentStart | null>(null)
  const [retry, setRetry] = useState(false)
  const [error, setError] = useState('')
  const [pollKey, setPollKey] = useState(0)

  const check = useCallback(async (): Promise<View> => {
    const result = await checkOrderPayment(orderId)
    if (!result) return 'missing'
    if (result.paymentStatus === 'paid' || ['pending', 'confirmed', 'packed', 'shipped', 'in_transit', 'dispatched', 'delivered'].includes(result.orderStatus)) return 'paid'
    if (result.orderStatus === 'cancelled' || result.paymentStatus === 'expired') return 'expired'
    if (result.paymentStatus === 'verifying') return 'verifying'
    setRetry(result.paymentStatus === 'failed')
    const start = await resumeOrderPayment(orderId)
    if (start.success === false) {
      setError(start.error)
      return 'expired'
    }
    setPayment(start.payment)
    return 'pay'
  }, [orderId])

  useEffect(() => {
    let cancelled = false
    let polls = 0
    let timer: number | undefined
    const run = async () => {
      const next = await check().catch(() => 'verifying' as View)
      if (cancelled) return
      setView(next)
      if (next === 'verifying' && polls < MAX_POLLS) {
        polls += 1
        timer = window.setTimeout(run, POLL_INTERVAL_MS)
      }
    }
    void run()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [check, pollKey])

  const shortId = payment?.orderLabel ?? orderId.slice(0, 8).toUpperCase()

  const content: Record<View, { icon: JSX.Element; title: string; text: string }> = {
    checking: { icon: <Loader2 className="animate-spin text-gold" size={44} />, title: 'Loading your order…', text: 'This only takes a moment.' },
    pay: { icon: <Smartphone className="text-gold" size={44} />, title: 'Pay by UPI', text: 'Your items are held for you. Pay the exact amount below, then enter the UTR number from your UPI app.' },
    verifying: { icon: <Clock className="text-gold" size={44} />, title: 'Checking your payment', text: 'Thank you! We are checking that the money has reached us. Your order will be confirmed soon, and we will email you. You can close this page.' },
    paid: { icon: <CheckCircle2 className="text-green-400" size={44} />, title: 'Payment received', text: 'Thank you! Your payment is confirmed. We have emailed your receipt.' },
    expired: { icon: <XCircle className="text-red-400" size={44} />, title: 'Payment window closed', text: error || 'This order was not paid in time, so it was cancelled and the items were released. If money was taken, contact us with your UTR and we will refund it.' },
    missing: { icon: <XCircle className="text-red-400" size={44} />, title: 'Order not found', text: 'Sign in with the account you ordered from to see this order.' },
  }
  const { icon, title, text } = content[view]

  return (
    <div className="royal-page royal-grain px-4 pb-20 pt-16 sm:pt-24">
      <div className="mx-auto max-w-lg text-center">
        <div className="mb-5 flex justify-center">{icon}</div>
        {shortId && <p className="mb-2 font-mono text-sm text-gold">Order {shortId.startsWith('#') ? shortId : `#${shortId}`}</p>}
        <h1 className="royal-title text-5xl sm:text-6xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-white/70 sm:text-base">{text}</p>

        {view === 'pay' && payment && (
          <UpiPayPanel payment={payment} retry={retry} onSubmitted={() => { setRetry(false); setView('verifying'); setPollKey((key) => key + 1) }} />
        )}

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {view === 'missing' ? (
            <Link href={`/login?next=${encodeURIComponent(`/payment/status?order_id=${orderId}`)}`} className="royal-button">Sign in</Link>
          ) : (
            <Link href="/account?tab=orders" className={view === 'paid' ? 'royal-button' : 'royal-button-secondary'}>View my orders</Link>
          )}
          {view === 'expired' && <Link href="/shop" className="royal-button">Shop again</Link>}
        </div>
      </div>
    </div>
  )
}

export default function PaymentStatusPage() {
  return (
    <Suspense fallback={<div className="royal-page min-h-[60vh]" />}>
      <PaymentStatus />
    </Suspense>
  )
}
