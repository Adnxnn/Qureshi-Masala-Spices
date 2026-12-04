'use client'

import { Printer } from 'lucide-react'

export default function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#6b1a1a] px-5 text-sm font-semibold text-white hover:bg-[#7d2424]">
      <Printer size={16} aria-hidden="true" /> Print or save as PDF
    </button>
  )
}
