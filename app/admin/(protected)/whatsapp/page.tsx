'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, MessageCircle, Wand2, XCircle } from 'lucide-react'
import { adminRunWhatsAppSetup, adminSendWhatsAppTest } from '@/lib/whatsapp-actions'
import type { SetupStep } from '@/lib/whatsapp-setup'

const COMMANDS: Array<[string, string]> = [
  ['confirm 1034', 'Confirm order QMS-1034'],
  ['packed 1034', 'Mark it packed'],
  ['shipped 1034', 'Mark it shipped'],
  ['delivered 1034', 'Mark it delivered'],
  ['cancel 1034 out of stock', 'Cancel it (words after the number are the reason)'],
  ['status 1034', 'See the order'],
  ['orders', 'List orders waiting for you'],
  ['help', 'Show all commands'],
]

export default function WhatsAppPage() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ steps: SetupStep[]; ready: boolean } | null>(null)
  const [error, setError] = useState('')
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState<{ ok: boolean; error?: string } | null>(null)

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
    try {
      setTest(await adminSendWhatsAppTest())
    } catch (caught) {
      setTest({ ok: false, error: caught instanceof Error ? caught.message : 'Test failed.' })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="royal-title">WhatsApp order alerts</h1>
        <p className="mt-2 text-[15px] leading-6 text-[#4a3d30]">
          Every new order comes to your WhatsApp with <strong>Confirm</strong> and <strong>Reject</strong> buttons. Pressing one changes the order on the website and emails the customer.
        </p>
      </div>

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
            {test.ok ? 'Sent! Check your WhatsApp and press Confirm. If no “Test worked!” reply comes within a minute, press “Set up WhatsApp for me” again.' : test.error}
          </p>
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
