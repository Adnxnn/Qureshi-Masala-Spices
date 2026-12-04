'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { X } from 'lucide-react'
import { useSiteConfig } from '@/lib/site-config-client'
import { isWithinSchedule } from '@/lib/config-registry'

const STORAGE_KEY = 'qms-popup-seen'

// Admin-managed promotional popup (Admin → Storefront → Popup). Shown after
// a delay, then not again for `frequency_days` on this device.
export default function PromoPopup() {
  const { popup } = useSiteConfig()
  const pathname = usePathname()
  const dialog = useRef<HTMLDialogElement>(null)
  const [show, setShow] = useState(false)
  // Different content means a new campaign: show it even if an older one was dismissed.
  const signature = `${popup.title}|${popup.text}|${popup.image}|${popup.button_link}`

  useEffect(() => {
    if (!popup.enabled || !isWithinSchedule(popup)) return
    if (popup.pages === 'home' && pathname !== '/') return
    if (pathname.startsWith('/order') || pathname.startsWith('/payment') || pathname.startsWith('/login')) return

    try {
      const seen = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as { at: number; signature: string } | null
      const waitMs = popup.frequency_days * 86_400_000
      if (seen && seen.signature === signature && Date.now() - seen.at < waitMs) return
    } catch {
      // Ignore unreadable storage and show the popup.
    }

    const timer = window.setTimeout(() => setShow(true), popup.delay_seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [popup, pathname, signature])

  useEffect(() => {
    if (show) dialog.current?.showModal()
  }, [show])

  function close() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), signature }))
    } catch {
      // Storage may be unavailable (private mode).
    }
    dialog.current?.close()
    setShow(false)
  }

  if (!show) return null

  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(event) => { if (event.target === event.currentTarget) close() }}
      aria-labelledby={popup.title ? 'promo-popup-title' : undefined}
      aria-label={popup.title ? undefined : 'Promotion'}
      className="m-auto w-[min(440px,calc(100%-32px))] overflow-hidden rounded-[20px] border border-white/10 bg-[#1b231b] p-0 text-[#f4ede0] shadow-2xl backdrop:bg-black/70"
    >
      <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70">
        <X size={18} />
      </button>
      {popup.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={popup.image} alt="" className="block max-h-72 w-full object-cover" />
      ) : null}
      <div className="p-6 text-center">
        {popup.title && <h2 id="promo-popup-title" className="font-display text-3xl leading-tight">{popup.title}</h2>}
        {popup.text && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#bdb3a4]">{popup.text}</p>}
        {popup.button_label && popup.button_link && (
          <Link href={popup.button_link} onClick={close} className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-[#d9ba79] px-6 text-sm font-bold text-[#17130d] hover:bg-[#e8cd92]">
            {popup.button_label}
          </Link>
        )}
      </div>
    </dialog>
  )
}
