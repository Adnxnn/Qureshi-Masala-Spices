'use client'

import { useState } from 'react'
import { Eye } from 'lucide-react'
import { adminSetPreview } from '@/lib/config-actions'

// Shown to admins while preview mode is on, so drafts are never mistaken
// for the live website.
export default function PreviewBar() {
  const [leaving, setLeaving] = useState(false)
  return (
    <div role="status" className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 bg-[#d9ba79] px-4 py-2 text-center text-sm font-semibold text-[#17130d]">
      <Eye size={16} aria-hidden="true" />
      Preview mode: you are seeing unpublished drafts. Customers still see the live version.
      <button
        type="button"
        disabled={leaving}
        onClick={async () => {
          setLeaving(true)
          await adminSetPreview(false)
          window.location.reload()
        }}
        className="rounded-full bg-[#17130d] px-3 py-1 text-xs text-[#f4ede0] disabled:opacity-60"
      >
        {leaving ? 'Leaving…' : 'Exit preview'}
      </button>
    </div>
  )
}
