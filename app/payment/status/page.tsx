'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react'
import { checkOrderPayment, resumeOrderPayment } from '@/lib/actions'
import { openCashfreeCheckout } from '@/lib/cashfree-client'

type View = 'checking' | 'paid' | 'pending' | 'failed' | 'expired' | 'missing'

const POLL_INTERVAL_MS = 3000
const MAX_POLLS = 10

function PaymentStatus() {
  const params = useSearchParams()
  const orderId = params.get('order_id') ?? ''
  const [view, setView] = useState<View>('checking')
  const [retrying, setRetrying] = useState(false)
  const [error, setError] = useState('')

  const check = useCallback(async () => {
    const result = await checkOrderPayment(orderId)
    if (!result) return 'missing' as View
    if (result.paymentStatus === 'paid') return 'paid' as View
    if (result.paymentStatus === 'expired' || result.orderStatus === 'cancelled') return 'expired' as View
    if (result.paymentStatus === 'failed') return 'failed' as View
    return 'pending' as View
  }, [orderId])

  useEffect(() => {
    let cancelled = false
    let polls = 0
    let timer: number | undefined

    const run = async () => {
      const next = await check().catch(() => 'pending' as View)
      if (cancelled) return
      setView(next)
      // Payment confirmations can take a few seconds to arrive.
      if (next === 'pending' && polls < MAX_POLLS) {
        polls += 1
        timer = window.setTimeout(run, POLL_INTERVAL_MS)
      }
    }

    void run()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [check])

  async function retry() {
    setRetrying(true)
    setError('')
    const result = await resumeOrderPayment(orderId)
    if ('error' in result) {
      setError(result.error)
      setRetrying(false)
      return
    }
    try {
      await openCashfreeCheckout(result.payment)
    } catch {
      setError('The payment window could not open. Please try again.')
      setRetrying(false)
    }
  }

  const shortId = orderId.slice(0, 8).toUpperCase()

  const content: Record<View, { icon: JSX.Element; title: string; text: string }> = {
    checking: { icon: <Loader2 className="animate-spin text-gold" size={44} />, title: 'Checking your payment…', text: 'This only takes a moment.' },
    pending: { icon: <Clock className="text-gold" size={44} />, title: 'Waiting for confirmation', text: 'Your bank has not confirmed the payment yet. If money was taken, your order will update automatically within a few minutes.' },
    paid: { icon: <CheckCircle2 className="text-green-400" size={44} />, title: 'Payment successful', text: `Thank you! Order #${shortId} is paid. We have emailed your receipt and will confirm your order shortly.` },
    failed: { icon: <XCircle className="text-red-400" size={44} />, title: 'Payment not completed', text: 'Nothing was charged, or any amount taken will be returned by your bank. Your items are held for a short time, so you can try again.' },
    expired: { icon: <XCircle className="text-red-400" size={44} />, title: 'Payment window closed', text: 'This order was not paid in time, so it was cancelled and the items were released. If money was taken, contact us and we will refund it.' },
    missing: { icon: <XCircle className="text-red-400" size={44} />, title: 'Order not found', text: 'Sign in with the account you ordered from to see this order.' },
  }
  const { icon, title, text } = content[view]

  return (
    <div className="royal-page royal-grain px-4 pb-20 pt-16 sm:pt-24">
      <div className="mx-auto max-w-lg text-center">
        <div className="mb-5 flex justify-center">{icon}</div>
        {shortId && <p className="mb-2 font-mono text-sm text-gold">Order #{shortId}</p>}
        <h1 className="royal-title text-5xl sm:text-6xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-white/70 sm:text-base">{text}</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {(view === 'failed' || view === 'pending') && (
            <button type="button" onClick={() => void retry()} disabled={retrying} className="royal-button disabled:opacity-60">
              {retrying ? 'Opening payment…' : 'Try payment again'}
            </button>
          )}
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
