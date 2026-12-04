'use client'

import { useEffect, useState } from 'react'

function parts(endsAt: string) {
  const ms = Math.max(0, new Date(endsAt).getTime() - Date.now())
  return {
    done: ms === 0,
    days: Math.floor(ms / 86_400_000),
    hours: Math.floor((ms % 86_400_000) / 3_600_000),
    minutes: Math.floor((ms % 3_600_000) / 60_000),
    seconds: Math.floor((ms % 60_000) / 1000),
  }
}

// Compact "Ends in 2d 04h 10m 05s". Renders nothing until mounted (so
// server and browser HTML match) and nothing once the time has passed.
export default function Countdown({ endsAt, prefix = 'Ends in', className = '' }: { endsAt: string; prefix?: string; className?: string }) {
  const [time, setTime] = useState<ReturnType<typeof parts> | null>(null)

  useEffect(() => {
    const tick = () => setTime(parts(endsAt))
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [endsAt])

  if (!time || time.done) return null
  const pad = (value: number) => String(value).padStart(2, '0')
  return (
    <span className={`tabular-nums ${className}`} role="timer" aria-live="off">
      {prefix} {time.days > 0 ? `${time.days}d ` : ''}{pad(time.hours)}h {pad(time.minutes)}m {pad(time.seconds)}s
    </span>
  )
}
