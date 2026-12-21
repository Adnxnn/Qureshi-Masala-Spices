'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, MessageCircle, Wand2, XCircle } from 'lucide-react'
import { adminGetWhatsAppDelivery, adminRunWhatsAppSetup, adminSendWhatsAppTest } from '@/lib/whatsapp-actions'
import type { DeliveryStatus } from '@/lib/whatsapp-delivery'
import type { TestAlertResult } from '@/lib/whatsapp-server'
import type { SetupStep } from '@/lib/whatsapp-setup'
import SupportRequests from '@/components/admin/SupportRequests'

const COMMANDS: Array<[string, string]> = [
  ['confirm 1034', 'Confirm order QMS-1034'],
  ['packed 1034', 'Mark it packed'],
  ['shipped 1034', 'Mark it shipped'],
  ['delivered 1034', 'Mark it delivered'],
  ['cancel 1034 out of stock', 'Cancel it (words after the number are the reason)'],
  ['status 1034', 'See the order'],
  ['orders', 'List orders waiting for you'],
  ['commands', 'Show all commands'],
]

export default function WhatsAppPage() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ steps: SetupStep[]; ready: boolean } | null>(null)
  const [error, setError] = useState('')
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState<TestAlertResult | null>(null)
  const [delivery, setDelivery] = useState<DeliveryStatus | null | 'waiting' | 'none'>(null)

  async function setUp() {
    setRunning(true)
    setError('')
    setTest(null)
    try {
      setResult(await adminRunWhatsAppSetup())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Set-up failed. Please try again.')
    } finally {
      setRunning(false)
    }
  }

  async function sendTest() {
    setTesting(true)
    setDelivery(null)
    try {
      const sent = await adminSendWhatsAppTest()
      setTest(sent)
      if (sent.ok && sent.messageId) void watchDelivery(sent.messageId)
    } catch (caught) {
      setTest({ ok: false, error: caught instanceof Error ? caught.message : 'Test failed.' })
    } finally {
      setTesting(false)
    }
  }

  // Meta reports delivery a few seconds after sending; check for ~45 seconds.
  async function watchDelivery(messageId: string) {
    setDelivery('waiting')
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 3000))
      const status = await adminGetWhatsAppDelivery(messageId).catch(() => null)
      if (status && (status.status === 'failed' || status.status === 'delivered' || status.status === 'read')) {
        setDelivery(status)
        return
      }
    }
    setDelivery('none')
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="royal-title">WhatsApp</h1>
        <p className="mt-2 text-[15px] leading-6 text-[#4a3d30]">
          Every new order comes to your WhatsApp with <strong>Confirm</strong> and <strong>Reject</strong> buttons. Pressing one changes the order on the website and emails the customer.
        </p>
      </div>

      <SupportRequests />

      <section className="rounded-2xl border border-[#e4dccf] bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold text-[#1f1a14]">Step 1: Press this button</h2>
        <p className="mt-1 text-[15px] leading-6 text-[#4a3d30]">The website connects itself to Meta with the keys already saved. It makes the order message with buttons and connects the buttons back to the website. It is safe to press again.</p>
        <button type="button" onClick={() => void setUp()} disabled={running} className="mt-4 inline-flex min-h-14 items-center gap-2 rounded-xl bg-[#c4431c] px-6 text-lg font-bold text-white hover:bg-[#9e3313] disabled:opacity-60">
          {running ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <Wand2 size={20} aria-hidden="true" />}
          {running ? 'Setting up…' : 'Set up WhatsApp for me'}
        </button>
        {error && <p role="alert" className="mt-4 rounded-xl bg-[#fde8e6] p-4 text-[15px] text-[#b42318]">{error}</p>}
        {result && (
          <ol className="mt-5 space-y-3" aria-live="polite">
            {result.steps.map((step) => (
              <li key={step.id} className={`flex gap-3 rounded-xl p-3 ${step.ok ? 'bg-[#e3f5e8]' : step.warning ? 'bg-[#fdf0d5]' : 'bg-[#fde8e6]'}`}>
                {step.ok ? <CheckCircle2 size={22} className="mt-0.5 flex-none text-[#16703a]" aria-label="Done" /> : step.warning ? <AlertTriangle size={22} className="mt-0.5 flex-none text-[#93500a]" aria-label="Waiting" /> : <XCircle size={22} className="mt-0.5 flex-none text-[#b42318]" aria-label="Problem" />}
                <div>
                  <p className="font-bold text-[#1f1a14]">{step.label}</p>
                  <p className="text-[15px] leading-6 text-[#4a3d30]">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {result?.ready && <p className="mt-4 rounded-xl bg-[#e3f5e8] p-4 text-base font-bold text-[#16703a]">🎉 All done! Now do Step 2.</p>}
      </section>

      <section className="rounded-2xl border border-[#e4dccf] bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold text-[#1f1a14]">Step 2: Send yourself a test</h2>
        <p className="mt-1 text-[15px] leading-6 text-[#4a3d30]">A sample order arrives on your WhatsApp. Press Confirm on it. You should get the reply “Test worked!”.</p>
        <button type="button" onClick={() => void sendTest()} disabled={testing} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#1f1a14] bg-white px-5 text-base font-bold text-[#1f1a14] hover:bg-[#fff8e8] disabled:opacity-60">
          {testing ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
          Send me a test order
        </button>
        {test && (
          <p role="status" className={`mt-4 rounded-xl p-4 text-[15px] leading-6 ${test.ok ? 'bg-[#e3f5e8] text-[#16703a]' : 'bg-[#fde8e6] text-[#b42318]'}`}>
            {test.ok ? `Meta accepted the message for the number ending ${test.to?.slice(-4) ?? ''} (message “${test.template ?? ''}”). Now checking if it reached your phone…` : test.error}
          </p>
        )}
        {delivery === 'waiting' && <p className="mt-3 flex items-center gap-2 text-[15px] text-[#4a3d30]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Waiting for WhatsApp to report delivery…</p>}
        {delivery && typeof delivery === 'object' && (
          delivery.status === 'failed'
            ? <div role="alert" className="mt-3 rounded-xl bg-[#fde8e6] p-4 text-[15px] leading-6 text-[#b42318]"><p className="font-bold">❌ WhatsApp could not deliver it.</p><p className="mt-1">{delivery.error?.reason ?? 'Unknown reason.'}</p></div>
            : <p role="status" className="mt-3 rounded-xl bg-[#e3f5e8] p-4 text-[15px] font-semibold leading-6 text-[#16703a]">✅ Delivered to your phone{delivery.status === 'read' ? ' and read' : ''}. Open WhatsApp and press Confirm on the test order.</p>
        )}
        {delivery === 'none' && (
          <div role="status" className="mt-3 rounded-xl bg-[#fdf0d5] p-4 text-[15px] leading-6 text-[#93500a]">
            <p className="font-bold">No delivery report came back from WhatsApp.</p>
            <p className="mt-1">Usually this means one of these:</p>
            <ul className="mt-1 list-disc pl-5">
              <li>Your Meta app is in <strong>Development</strong> mode. Open developers.facebook.com → your app → switch <strong>App mode</strong> to <strong>Live</strong>.</li>
              <li>No payment method on your WhatsApp account. Meta Business Suite → Billing &amp; payments → add a card.</li>
              <li>The alert number is wrong or is the same as the business number. Press “Set up WhatsApp for me” to check.</li>
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#e4dccf] bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold text-[#1f1a14]">Messages you can send from your WhatsApp</h2>
        <p className="mt-1 text-[15px] text-[#4a3d30]">Send these to your business number. Use the order number (for example 1034 for QMS-1034).</p>
        <ul className="mt-3 divide-y divide-[#e4dccf]">
          {COMMANDS.map(([command, meaning]) => (
            <li key={command} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <code className="rounded-lg bg-[#f5f1ea] px-2.5 py-1 text-[15px] font-semibold text-[#1f1a14]">{command}</code>
              <span className="text-[15px] text-[#4a3d30]">{meaning}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
