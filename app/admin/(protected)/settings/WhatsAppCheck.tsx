'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { CheckCircle2, Copy, Loader2, MessageCircle, XCircle } from 'lucide-react'
import { adminGetWhatsAppSetup, adminSendWhatsAppTest, type WhatsAppSetup } from '@/lib/whatsapp-actions'

// Lets the owner check the WhatsApp (Meta) connection with one button.
export default function WhatsAppCheck() {
  const [setup, setSetup] = useState<WhatsAppSetup | null>(null)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null)

  useEffect(() => {
    adminGetWhatsAppSetup().then(setSetup).catch(() => setSetup(null))
  }, [])

  async function test() {
    setSending(true)
    setResult(null)
    try {
      setResult(await adminSendWhatsAppTest())
    } catch (error) {
      setResult({ ok: false, error: error instanceof Error ? error.message : 'Test failed.' })
    } finally {
      setSending(false)
    }
  }

  const allKeys = setup?.keys.every((key) => key.present)

  return (
    <section className="mt-8 rounded-2xl border border-[#e4dccf] bg-white p-5 sm:p-6" aria-labelledby="whatsapp-title">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[#e3f5e8] text-[#16703a]"><MessageCircle size={22} aria-hidden="true" /></span>
        <div>
          <h2 id="whatsapp-title" className="text-xl font-bold text-[#1f1a14]">WhatsApp order alerts</h2>
          <p className="mt-1 text-[15px] leading-6 text-[#4a3d30]">
            New orders come to your WhatsApp with <strong>Confirm</strong> and <strong>Reject</strong> buttons. Pressing one updates the website and emails the customer.
            You can also type messages like <strong>packed 1034</strong>, <strong>shipped 1034</strong>, <strong>delivered 1034</strong>, <strong>orders</strong> or <strong>help</strong>.
          </p>
        </div>
      </div>

      {setup && (
        <ul className="mt-5 space-y-2">
          {setup.keys.map((key) => (
            <li key={key.name} className="flex items-center gap-2 text-[15px] text-[#1f1a14]">
              {key.present ? <CheckCircle2 size={18} className="text-[#16703a]" aria-label="Saved" /> : <XCircle size={18} className="text-[#b42318]" aria-label="Missing" />}
              <span>{key.label}</span>
              {!key.present && <span className="text-sm text-[#b42318]">missing in Vercel ({key.name})</span>}
            </li>
          ))}
        </ul>
      )}

      {setup && (
        <div className="mt-5 rounded-xl bg-[#f5f1ea] p-4 text-sm leading-6 text-[#4a3d30]">
          <p className="font-semibold text-[#1f1a14]">Webhook address to paste in Meta (WhatsApp → Configuration):</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded-lg bg-white px-3 py-2 text-[#1f1a14]">{setup.webhookUrl}</code>
            <button type="button" onClick={() => { void navigator.clipboard.writeText(setup.webhookUrl); toast.success('Copied.') }} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#cfc4b4] bg-white px-3 font-semibold text-[#1f1a14] hover:border-[#c4431c]">
              <Copy size={15} aria-hidden="true" /> Copy
            </button>
          </div>
          <p className="mt-2">Then tick <strong>messages</strong> under Webhook fields.</p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void test()} disabled={sending || !allKeys} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#c4431c] px-5 text-base font-bold text-white hover:bg-[#9e3313] disabled:opacity-50">
          {sending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
          Send me a test alert
        </button>
        {!allKeys && setup && <span className="text-sm text-[#6b5c4d]">Add the missing keys first.</span>}
      </div>

      {result && (
        <p role="status" className={`mt-4 rounded-xl p-4 text-[15px] leading-6 ${result.ok ? 'bg-[#e3f5e8] text-[#16703a]' : 'bg-[#fde8e6] text-[#b42318]'}`}>
          {result.ok
            ? 'Sent! Check your WhatsApp. Press one of the buttons: you should get a reply "Test worked!" within a few seconds. If no reply comes, the webhook in Meta is not set up yet.'
            : result.error}
        </p>
      )}
    </section>
  )
}
