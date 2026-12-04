'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useSiteConfig } from '@/lib/site-config-client'
import { isWithinSchedule } from '@/lib/config-registry'
import Countdown from './Countdown'

const ROTATE_MS = 5000

// Admin-managed bar above the header (Admin → Storefront → Announcement bar).
export default function AnnouncementBar() {
  const { announcement } = useSiteConfig()
  const messages = announcement.messages.filter((message) => message.text?.trim())
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [scheduled, setScheduled] = useState(true)

  // Check the schedule in the browser too, so a cached page still respects it.
  useEffect(() => {
    setScheduled(isWithinSchedule(announcement))
  }, [announcement])

  useEffect(() => {
    if (paused || messages.length < 2) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % messages.length), ROTATE_MS)
    return () => window.clearInterval(timer)
  }, [paused, messages.length])

  if (!announcement.enabled || !scheduled || messages.length === 0) return null

  const current = messages[index % messages.length]
  const style = { background: announcement.background, color: announcement.text_color }
  const content = (
    <>
      {current.text}
      {announcement.countdown_ends_at && <Countdown endsAt={announcement.countdown_ends_at} prefix=" · Ends in" className="font-semibold" />}
    </>
  )

  return (
    <div
      role="region"
      aria-label="Announcements"
      style={style}
      className="relative z-[55] flex min-h-9 items-center justify-center gap-2 px-10 py-2 text-center text-[13px] font-medium"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {messages.length > 1 && (
        <button type="button" aria-label="Previous announcement" onClick={() => setIndex((value) => (value - 1 + messages.length) % messages.length)} className="absolute left-2 flex h-8 w-8 items-center justify-center opacity-70 hover:opacity-100">
          <ChevronLeft size={16} />
        </button>
      )}
      <p aria-live="polite">
        {current.link ? (
          <Link href={current.link} className="underline-offset-4 hover:underline">{content}</Link>
        ) : (
          content
        )}
      </p>
      {messages.length > 1 && (
        <button type="button" aria-label="Next announcement" onClick={() => setIndex((value) => (value + 1) % messages.length)} className="absolute right-2 flex h-8 w-8 items-center justify-center opacity-70 hover:opacity-100">
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  )
}
