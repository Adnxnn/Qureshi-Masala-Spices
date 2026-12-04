'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { LogOut, MapPin, PackageCheck, User, UserRound } from 'lucide-react'
import { logoutUser } from '@/lib/actions'
import type { User as UserType } from '@/types'

export async function signOutEverywhere() {
  try {
    await logoutUser()
  } finally {
    // Full reload so nothing on screen still shows the old account.
    window.location.assign('/')
  }
}

export default function AccountMenu({ user, className }: { user: UserType | null; className?: string }) {
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) {
    return (
      <Link className={className} href="/login" aria-label="Sign in">
        <User size={21} />
      </Link>
    )
  }

  const firstName = user.full_name?.trim().split(/\s+/)[0] || 'there'

  return (
    <div ref={wrapper} className={`relative ${className ?? ''}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.full_name || 'your account'}`}
        onClick={() => setOpen((value) => !value)}
      >
        <UserRound size={21} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 overflow-hidden rounded-xl border border-black/10 bg-[#f7f0e4] text-[#292b20] shadow-2xl"
        >
          <div className="border-b border-black/10 px-4 py-3">
            <p className="text-sm font-semibold">Hi, {firstName}</p>
            {user.email && <p className="truncate text-xs text-black/55">{user.email}</p>}
          </div>
          <Link role="menuitem" href="/account?tab=orders" onClick={() => setOpen(false)} className="!flex !h-auto !w-full !place-items-start items-center gap-3 !rounded-none px-4 py-3 text-sm hover:bg-black/5">
            <PackageCheck size={17} aria-hidden="true" /> My orders
          </Link>
          <Link role="menuitem" href="/account?tab=address" onClick={() => setOpen(false)} className="!flex !h-auto !w-full !place-items-start items-center gap-3 !rounded-none px-4 py-3 text-sm hover:bg-black/5">
            <MapPin size={17} aria-hidden="true" /> Saved address
          </Link>
          <Link role="menuitem" href="/account?tab=details" onClick={() => setOpen(false)} className="!flex !h-auto !w-full !place-items-start items-center gap-3 !rounded-none px-4 py-3 text-sm hover:bg-black/5">
            <UserRound size={17} aria-hidden="true" /> Account details
          </Link>
          <button
            role="menuitem"
            type="button"
            disabled={signingOut}
            onClick={() => {
              setSigningOut(true)
              void signOutEverywhere()
            }}
            className="!flex !h-auto !w-full !place-items-start items-center gap-3 !rounded-none border-t border-black/10 px-4 py-3 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            <LogOut size={17} aria-hidden="true" /> {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  )
}
