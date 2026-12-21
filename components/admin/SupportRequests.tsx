'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2, MessageCircle, RotateCcw } from 'lucide-react'
import { adminListSupportRequests, adminSetSupportRequestStatus } from '@/lib/whatsapp-actions'
import type { SupportRequest } from '@/lib/support-requests'

const TOPICS: Record<string, string> = {
  order: '\u{1F6D2} Place an Order', track: '\u{1F4E6} Track My Order', confirm: '\u2705 Order Confirmation', payment: '\u{1F4B3} Payment Related Query',
  delivery: '\u{1F69A} Delivery & Shipping', product: '\u{1F336}\uFE0F Product Information', return: '\u21A9\uFE0F Return / Replacement', team: '\u{1F468}\u200D\u{1F4BC} Talk to Our Team',
}
const topicLabel = (topic: string) => TOPICS[topic] ?? topic
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const phoneLabel = (phone: string) => (phone.startsWith('91') && phone.length === 12 ? `+91 ${phone.slice(2, 7)} ${phone.slice(7)}` : `+${phone}`)

// Customer requests from the QMS WhatsApp menu, newest first.
export default function SupportRequests() {
  const [tab, setTab] = useState<'open' | 'resolved'>('open')
  const [state, setState] = useState<{ ready: boolean; requests: SupportRequest[] } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async (status: 'open' | 'resolved') => {
    setError('')
    try {
      setState(await adminListSupportRequests(status))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load requests.')
    }
  }, [])
  useEffect(() => { setState(null); void load(tab) }, [tab, load])

  async function change(id: string, status: 'open' | 'resolved') {
    setBusy(id)
    try {
      await adminSetSupportRequestStatus(id, status)
      await load(tab)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the request.')
    } finally {
      setBusy('')
    }
  }

  return (
    <section id="requests" className="rounded-2xl border border-[#e4dccf] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1f1a14]">Customer requests</h2>
          <p className="mt-1 text-[15px] text-[#4a3d30]">Questions customers sent through the WhatsApp menu. Each one is also emailed to you.</p>
        </div>
        <div role="tablist" aria-label="Request status" className="inline-flex rounded-xl border border-[#e4dccf] p-1">
          {(['open', 'resolved'] as const).map((value) => (
            <button key={value} role="tab" aria-selected={tab === value} type="button" onClick={() => setTab(value)} className={`min-h-10 rounded-lg px-4 text-[15px] font-bold ${tab === value ? 'bg-[#1f1a14] text-white' : 'text-[#4a3d30] hover:bg-[#f5f1ea]'}`}>
              {value === 'open' ? 'Open' : 'Done'}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-[#fde8e6] p-4 text-[15px] text-[#b42318]">{error}</p>}
      {!state && !error && <p className="mt-4 flex items-center gap-2 text-[15px] text-[#4a3d30]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading…</p>}
      {state && !state.ready && (
        <div role="status" className="mt-4 rounded-xl bg-[#fdf0d5] p-4 text-[15px] leading-6 text-[#93500a]">
          <p className="font-bold">One-time set-up needed</p>
          <p className="mt-1">Open Supabase → SQL Editor, paste the file <code>supabase/migrations/020_support_requests.sql</code> and press Run. Until then, requests are only emailed to you.</p>
        </div>
      )}
      {state?.ready && state.requests.length === 0 && <p className="mt-4 text-[15px] text-[#4a3d30]">{tab === 'open' ? 'No open requests. 🎉' : 'Nothing here yet.'}</p>}

      {state?.ready && state.requests.length > 0 && (
        <ul className="mt-4 space-y-3">
          {state.requests.map((request) => (
            <li key={request.id} className="rounded-xl border border-[#e4dccf] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-[#1f1a14]">{topicLabel(request.topic)}{request.order_number ? ` · #${request.order_number}` : ''}</p>
                  <p className="text-[15px] text-[#4a3d30]">{request.customer_name ? `${request.customer_name} · ` : ''}{phoneLabel(request.phone)} · {when(request.created_at)}</p>
                </div>
                {!request.team_notified && <span className="rounded-full bg-[#fdf0d5] px-2.5 py-1 text-xs font-bold text-[#93500a]">Not emailed</span>}
              </div>
              <ul className="mt-3 space-y-1.5">
                {(request.messages?.length ? request.messages : [{ at: request.created_at, text: request.details ?? '' }]).map((message, index) => (
                  <li key={index} className="rounded-lg bg-[#f5f1ea] px-3 py-2 text-[15px] leading-6 text-[#1f1a14]">
                    <span className="whitespace-pre-wrap">{message.text}</span>
                    <span className="ml-2 text-xs text-[#6b5d4f]">{when(message.at)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={`https://wa.me/${request.phone}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#16703a] px-4 text-[15px] font-bold text-white hover:bg-[#115a2e]">
                  <MessageCircle size={17} aria-hidden="true" /> Reply on WhatsApp
                </a>
                {request.status === 'open' ? (
                  <button type="button" disabled={busy === request.id} onClick={() => void change(request.id, 'resolved')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1f1a14] px-4 text-[15px] font-bold text-[#1f1a14] hover:bg-[#fff8e8] disabled:opacity-60">
                    {busy === request.id ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />} Mark done
                  </button>
                ) : (
                  <button type="button" disabled={busy === request.id} onClick={() => void change(request.id, 'open')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#e4dccf] px-4 text-[15px] font-bold text-[#4a3d30] hover:bg-[#f5f1ea] disabled:opacity-60">
                    <RotateCcw size={17} aria-hidden="true" /> Reopen
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
