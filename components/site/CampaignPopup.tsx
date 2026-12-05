'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { X } from 'lucide-react'
import { useSiteConfig } from '@/lib/site-config-client'
import { isWithinSchedule } from '@/lib/config-registry'
import styles from './CampaignPopup.module.css'

const EXCLUDED_PREFIXES = ['/admin', '/order', '/payment', '/login', '/auth', '/invoice']

type Action = 'shown' | 'close' | 'later' | 'explore'

// localStorage first, sessionStorage if that is blocked (Safari private mode), else null.
function getStorage(): Storage | null {
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    try {
      const store = window[kind]
      const probe = '__qms_probe__'
      store.setItem(probe, '1')
      store.removeItem(probe)
      return store
    } catch {
      // Try the next storage.
    }
  }
  return null
}

function linkPath(link: string) {
  return link.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
}

// Admin-managed campaign popup (Admin → Storefront → Campaign popup). Shown once
// per visitor per `campaign_id`; the storage key is written as soon as it opens.
export default function CampaignPopup() {
  const { campaign_popup: campaign, popup } = useSiteConfig()
  const pathname = usePathname()
  const dialog = useRef<HTMLDialogElement>(null)
  const action = useRef<Action>('shown')
  const [show, setShow] = useState(false)

  const { enabled, campaign_id, delay_seconds, starts_at, ends_at, button_link } = campaign
  const storageKey = `qms-campaign-popup:${campaign_id}`
  const promoActive = popup.enabled

  useEffect(() => {
    if (!enabled || !campaign_id || promoActive) return
    if (!isWithinSchedule({ starts_at, ends_at })) return
    if (EXCLUDED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return
    if (button_link && linkPath(pathname) === linkPath(button_link)) return
    const store = getStorage()
    if (!store) return
    try {
      if (store.getItem(storageKey) !== null) return
    } catch {
      return
    }
    const timer = window.setTimeout(() => {
      const current = getStorage()
      if (!current) return
      try {
        if (current.getItem(storageKey) !== null) return
        current.setItem(storageKey, JSON.stringify({ shownAt: Date.now(), action: 'shown' }))
      } catch {
        return
      }
      action.current = 'shown'
      setShow(true)
    }, Math.max(0, delay_seconds) * 1000)
    return () => window.clearTimeout(timer)
  }, [enabled, campaign_id, promoActive, starts_at, ends_at, delay_seconds, button_link, pathname, storageKey])

  useEffect(() => {
    const el = dialog.current
    if (show && el && !el.open) el.showModal()
  }, [show])

  const record = useCallback((next: Action) => {
    action.current = next
    try {
      const store = getStorage()
      const prev = JSON.parse(store?.getItem(storageKey) ?? 'null') as { shownAt?: number } | null
      store?.setItem(storageKey, JSON.stringify({ shownAt: prev?.shownAt ?? Date.now(), action: next }))
    } catch {
      // Storage unavailable; the "shown" record already prevents repeats.
    }
  }, [storageKey])

  function close(next: Action) {
    record(next)
    dialog.current?.close()
  }

  if (!show) return null

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="campaign-popup-title"
      aria-describedby="campaign-popup-text"
      onCancel={() => record('close')}
      onClose={() => setShow(false)}
      onClick={(event) => { if (event.target === event.currentTarget) close('close') }}
    >
      <div className={styles.card}>
        <button type="button" className={styles.closeButton} aria-label="Close" onClick={() => close('close')}>
          <X size={22} aria-hidden="true" />
        </button>
        {campaign.image && (
          <div className={styles.media}>
            <Image
              src={campaign.image}
              alt=""
              width={600}
              height={600}
              sizes="(max-width: 640px) 90vw, 380px"
              className={styles.image}
              priority
            />
            {campaign.price_label && (
              <div className={styles.badge}>
                <span className={styles.badgeSmall}>Starting at</span>
                <span className={styles.badgePrice}>{campaign.price_label}</span>
              </div>
            )}
          </div>
        )}
        <div className={styles.body}>
          <h2 id="campaign-popup-title" className={styles.heading}>{campaign.heading}</h2>
          {campaign.subheading && <p className={styles.subheading}>{campaign.subheading}</p>}
          <p id="campaign-popup-text" className={styles.text}>{campaign.text}</p>
          <div className={styles.actions}>
            {campaign.button_label && campaign.button_link && (
              <Link href={campaign.button_link} className={styles.cta} onClick={() => close('explore')}>
                {campaign.button_label}
              </Link>
            )}
            <button type="button" className={styles.later} onClick={() => close('later')}>Maybe later</button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
