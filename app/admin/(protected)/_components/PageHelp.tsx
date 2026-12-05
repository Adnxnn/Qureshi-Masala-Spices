'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { HelpCircle, X } from 'lucide-react'
import { findAdminNavItem } from '@/lib/admin-nav'

// A small "how to use this page" box at the top of each admin page.
// It can be closed; it stays closed for that page on this device.
export default function PageHelp() {
  const pathname = usePathname()
  const item = findAdminNavItem(pathname)
  const key = item ? `qms-admin-help:${item.href}` : ''
  const [hidden, setHidden] = useState(true)

  useEffect(() => {
    setHidden(!key || window.localStorage.getItem(key) === 'hidden')
  }, [key])

  if (!item?.steps?.length) return null
  if (hidden) {
    return (
      <div className="mb-4 flex justify-end">
        <button type="button" onClick={() => { window.localStorage.removeItem(key); setHidden(false) }} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#e4dccf] bg-white px-4 text-sm font-semibold text-[#4a3d30] hover:border-[#c4431c] hover:text-[#c4431c]">
          <HelpCircle size={16} aria-hidden="true" /> How does this page work?
        </button>
      </div>
    )
  }
  return (
    <section className="mb-6 rounded-2xl border border-[#ecd29f] bg-[#fff8e8] p-4 sm:p-5" aria-label="How to use this page">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-[#f2b53a] text-[#1f1a14]"><HelpCircle size={20} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-[#1f1a14]">{item.label}: {item.hint.toLowerCase()}</p>
          <ol className="mt-2 space-y-1.5">
            {item.steps.map((step, index) => (
              <li key={step} className="flex gap-2 text-[15px] leading-6 text-[#4a3d30]">
                <span className="mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full bg-white text-xs font-bold text-[#c4431c] ring-1 ring-[#ecd29f]">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <button type="button" onClick={() => { window.localStorage.setItem(key, 'hidden'); setHidden(true) }} className="grid h-10 w-10 flex-none place-items-center rounded-full text-[#6b5c4d] hover:bg-white" aria-label="Hide these tips">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}
