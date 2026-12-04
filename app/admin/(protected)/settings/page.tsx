'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2 } from 'lucide-react'
import {
  adminGetStoreSettings,
  adminUpdateStoreSettings,
} from '@/lib/admin-actions'
import { PACK_WEIGHTS, type StoreSettings } from '@/types'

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
      className={`relative inline-flex h-8 w-14 flex-shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'border-green-400/60 bg-green-500/30' : 'border-white/15 bg-white/10'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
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
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'))
  }, [])

  const save = async (key: string, updates: Partial<StoreSettings>, successText: string) => {
    try {
      setSaving(key)
      setError('')
      const saved = await adminUpdateStoreSettings(updates)
      setSettings((current) => (current ? { ...current, ...saved } : current))
      toast.success(successText)
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Unable to save settings.'
      setError(text)
      toast.error(text)
    } finally {
      setSaving(null)
    }
  }

  if (!settings) {
    return (
      <div>
        <h1 className="royal-title mb-6 text-5xl sm:text-6xl">Store Settings</h1>
        {error ? (
          <div className="rounded border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</div>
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
      toast.error('Keep at least one pack size switched on.')
      return
    }
    void save(`weight-${grams}`, { enabled_weights: next }, `${weightLabel(grams)} packs ${on ? 'switched on' : 'switched off'}.`)
  }

  return (
    <div className="max-w-3xl">
      <div className="mb-6 sm:mb-8">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">
          Shop controls
        </p>
        <h1 className="royal-title text-5xl sm:text-6xl">Store Settings</h1>
      </div>

      {error && (
        <div className="mb-6 rounded border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</div>
      )}

      <section className="mb-6 rounded-[2px] border border-white/10 bg-dark p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Taking orders</h2>
            <p className="mt-1 text-sm leading-6 text-white/50">
              {settings.accepting_orders
                ? 'Customers can place orders.'
                : 'Orders are paused. Customers see a "not taking orders" page at checkout.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {saving === 'orders' && <Loader2 size={18} className="animate-spin text-gold" aria-hidden="true" />}
            <Toggle
              label="Taking orders"
              checked={settings.accepting_orders}
              disabled={saving !== null}
              onChange={(next) =>
                void save('orders', { accepting_orders: next }, next ? 'Orders are open again.' : 'Orders are paused.')
              }
            />
          </div>
        </div>

        <div className="mt-5 border-t border-white/5 pt-5">
          <label htmlFor="closed-message" className="text-sm font-medium text-white/80">
            Message shown when orders are paused (optional)
          </label>
          <textarea
            id="closed-message"
            rows={3}
            maxLength={500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="We are not taking orders right now. Please check back soon."
            className="mt-2 w-full rounded-[2px] border border-white/10 bg-black px-3 py-2 text-sm text-white placeholder:text-white/25 focus:border-gold focus:outline-none"
          />
          <button
            type="button"
            disabled={saving !== null || message === (settings.closed_message ?? '')}
            onClick={() => void save('message', { closed_message: message }, 'Message saved.')}
            className="royal-button mt-3 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving === 'message' ? 'Saving…' : 'Save message'}
          </button>
        </div>
      </section>

      <section className="mb-6 rounded-[2px] border border-white/10 bg-dark p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Online payments (Cashfree)</h2>
            <p className="mt-1 text-sm leading-6 text-white/50">
              {settings.online_payments_enabled
                ? 'On: every order must be paid online before it reaches you.'
                : 'Off: orders are sent as requests and confirmed on WhatsApp.'}
            </p>
            <p className={`mt-2 text-xs ${settings.cashfree.configured ? 'text-green-400' : 'text-amber-300'}`}>
              {settings.cashfree.configured
                ? `Cashfree keys found · ${settings.cashfree.mode === 'production' ? 'LIVE mode' : 'TEST (sandbox) mode'}`
                : 'Cashfree keys not added yet. Add them in Vercel to enable this switch.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {saving === 'payments' && <Loader2 size={18} className="animate-spin text-gold" aria-hidden="true" />}
            <Toggle
              label="Online payments"
              checked={settings.online_payments_enabled}
              disabled={saving !== null || (!settings.cashfree.configured && !settings.online_payments_enabled)}
              onChange={(next) =>
                void save('payments', { online_payments_enabled: next }, next ? 'Online payments switched on.' : 'Online payments switched off.')
              }
            />
          </div>
        </div>
      </section>

      <section className="rounded-[2px] border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">Pack sizes</h2>
        <p className="mt-1 text-sm leading-6 text-white/50">
          Switched-off sizes are hidden from every product and can&apos;t be ordered.
        </p>
        <div className="mt-4 divide-y divide-white/5">
          {PACK_WEIGHTS.map((grams) => {
            const on = settings.enabled_weights.includes(grams)
            return (
              <div key={grams} className="flex items-center justify-between gap-4 py-4">
                <div>
                  <div className="font-medium text-white">{weightLabel(grams)}</div>
                  <div className={`text-xs ${on ? 'text-green-400' : 'text-white/40'}`}>
                    {on ? 'Available' : 'Hidden'}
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
    </div>
  )
}
