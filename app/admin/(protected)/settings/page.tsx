'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2 } from 'lucide-react'
import {
  adminGetStoreSettings,
  adminUpdateStoreSettings,
} from '@/lib/admin-actions'
import { PACK_WEIGHTS, type StoreSettings } from '@/types'
import Link from 'next/link'

const weightLabel = (grams: number) => (grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`)

function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-11 w-16 flex-shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'border-green-600/60 bg-green-500/40' : 'border-[#b8ab97] bg-[#e4dccf]'
      }`}
    >
      <span
        className={`inline-block h-8 w-8 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-7' : 'translate-x-1'
        }`}
      />
    </button>
  )
}

type SettingsWithPayments = StoreSettings & { cashfree: { configured: boolean; mode: 'sandbox' | 'production' | null } }

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SettingsWithPayments | null>(null)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    adminGetStoreSettings()
      .then((loaded) => {
        setSettings(loaded)
        setMessage(loaded.closed_message ?? '')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open the settings. Please try again.'))
  }, [])

  const save = async (key: string, updates: Partial<StoreSettings>, successText: string) => {
    try {
      setSaving(key)
      setError('')
      const saved = await adminUpdateStoreSettings(updates)
      setSettings((current) => (current ? { ...current, ...saved } : current))
      toast.success(successText)
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Could not save. Please try again.'
      setError(text)
      toast.error(text)
    } finally {
      setSaving(null)
    }
  }

  if (!settings) {
    return (
      <div>
        <h1 className="royal-title mb-6">Shop controls</h1>
        {error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-base text-red-300">{error}</div>
        ) : (
          <div className="py-20 text-center text-white/30">Loading settings…</div>
        )}
      </div>
    )
  }

  const toggleWeight = (grams: number, on: boolean) => {
    const next = on
      ? [...settings.enabled_weights, grams]
      : settings.enabled_weights.filter((weight) => weight !== grams)
    if (next.length === 0) {
      toast.error('Keep at least one pack size turned on.')
      return
    }
    void save(`weight-${grams}`, { enabled_weights: next }, `${weightLabel(grams)} packs are now ${on ? 'on' : 'off'}.`)
  }

  return (
    <div className="max-w-3xl">
      <div className="mb-6 sm:mb-8">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">
          Shop controls
        </p>
        <h1 className="royal-title">Shop controls</h1>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-base text-red-300">{error}</div>
      )}

      <section className="mb-6 rounded-xl border border-white/10 bg-dark p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Take orders from customers</h2>
            <p className="mt-1 text-base leading-6 text-white/60">
              {settings.accepting_orders
                ? 'ON: customers can order now.'
                : 'OFF: customers cannot order. They see a ?not taking orders? message.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {saving === 'orders' && <Loader2 size={18} className="animate-spin text-gold" aria-hidden="true" />}
            <Toggle
              label="Take orders from customers"
              checked={settings.accepting_orders}
              disabled={saving !== null}
              onChange={(next) =>
                void save('orders', { accepting_orders: next }, next ? 'Orders are open. Customers can order now.' : 'Orders are paused. Customers cannot order.')
              }
            />
          </div>
        </div>

        <div className="mt-5 border-t border-white/5 pt-5">
          <label htmlFor="closed-message" className="text-base font-medium text-white/80">
            Message customers see when orders are off (optional)
          </label>
          <textarea
            id="closed-message"
            rows={3}
            maxLength={500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="We are not taking orders right now. Please check back soon."
            className="mt-2 w-full rounded-xl border border-[#cfc4b4] bg-white px-3 py-2 text-base text-[#1f1a14] placeholder:text-[#6b5c4d]/60 focus:border-[#c4431c] focus:outline-none"
          />
          <button
            type="button"
            disabled={saving !== null || message === (settings.closed_message ?? '')}
            onClick={() => void save('message', { closed_message: message }, 'Message saved. Customers can see it now.')}
            className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl bg-gold px-5 text-sm font-semibold text-black hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving === 'message' ? 'Saving…' : 'Save message'}
          </button>
        </div>
      </section>

      <section className="mb-6 rounded-xl border border-white/10 bg-dark p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Pay online (Cashfree)</h2>
            <p className="mt-1 text-base leading-6 text-white/60">
              {settings.online_payments_enabled
                ? 'ON: customers must pay online before you get the order.'
                : 'OFF: orders come to you as requests. You confirm them on WhatsApp.'}
            </p>
            <p className={`mt-2 text-sm ${settings.cashfree.configured ? 'text-green-600' : 'text-amber-700'}`}>
              {settings.cashfree.configured
                ? `Cashfree keys found · ${settings.cashfree.mode === 'production' ? 'LIVE mode' : 'TEST (sandbox) mode'}`
                : 'Payment keys are not added yet. Ask your website helper to add them in Vercel. Then you can turn this on.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {saving === 'payments' && <Loader2 size={18} className="animate-spin text-gold" aria-hidden="true" />}
            <Toggle
              label="Pay online"
              checked={settings.online_payments_enabled}
              disabled={saving !== null || (!settings.cashfree.configured && !settings.online_payments_enabled)}
              onChange={(next) =>
                void save('payments', { online_payments_enabled: next }, next ? 'Pay online is ON.' : 'Pay online is OFF.')
              }
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">Pack sizes you sell</h2>
        <p className="mt-1 text-base leading-6 text-white/60">
          A size that is OFF is hidden everywhere, and customers cannot order it.
        </p>
        <div className="mt-4 divide-y divide-white/5">
          {PACK_WEIGHTS.map((grams) => {
            const on = settings.enabled_weights.includes(grams)
            return (
              <div key={grams} className="flex items-center justify-between gap-4 py-4">
                <div>
                  <div className="text-base font-medium text-white">{weightLabel(grams)}</div>
                  <div className={`text-sm ${on ? 'text-green-600' : 'text-white/55'}`}>
                    {on ? 'Customers can buy this' : 'Hidden from customers'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {saving === `weight-${grams}` && (
                    <Loader2 size={18} className="animate-spin text-gold" aria-hidden="true" />
                  )}
                  <Toggle
                    label={`${weightLabel(grams)} packs`}
                    checked={on}
                    disabled={saving !== null}
                    onChange={(next) => toggleWeight(grams, next)}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </section>
      <Link href="/admin/whatsapp" className="mt-8 flex items-center justify-between gap-4 rounded-2xl border border-[#e4dccf] bg-white p-5 hover:border-[#c4431c]"><span><span className="block text-lg font-bold text-[#1f1a14]">WhatsApp order alerts</span><span className="block text-[15px] text-[#4a3d30]">Set up the Confirm and Reject buttons on your phone</span></span><span className="text-base font-bold text-[#c4431c]">Open →</span></Link>
    </div>
  )
}
