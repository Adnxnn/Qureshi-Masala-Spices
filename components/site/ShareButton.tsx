'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react'

// Share a product: the phone's share sheet when available, otherwise a small
// menu with WhatsApp and "Copy link".
export default function ShareButton({ path, title, text, className = '', label = 'Share', showLabel = false }: { path: string; title: string; text?: string; className?: string; label?: string; showLabel?: boolean }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])

  const url = () => new URL(path, window.location.origin).toString()
  const message = () => `${text ?? title} ${url()}`

  async function share() {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, text: text ?? title, url: url() })
        return
      } catch (error) {
        if ((error as Error)?.name === 'AbortError') return
      }
    }
    setOpen((value) => !value)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url())
    } catch {
      window.prompt('Copy this link:', url())
    }
    setCopied(true)
    window.setTimeout(() => { setCopied(false); setOpen(false) }, 1400)
  }

  return (
    <div ref={box} className="qms-share">
      <button type="button" onClick={() => void share()} className={className} aria-label={`${label} ${title}`} aria-expanded={open} title={label}>
        <Share2 size={18} aria-hidden="true" />{showLabel && <span>{label}</span>}
      </button>
      {open && (
        <div className="qms-share-menu" role="menu">
          <a role="menuitem" href={`https://wa.me/?text=${encodeURIComponent(message())}`} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><MessageCircle size={17} aria-hidden="true" /> WhatsApp</a>
          <button role="menuitem" type="button" onClick={() => void copy()}>{copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />} {copied ? 'Link copied' : 'Copy link'}</button>
        </div>
      )}
    </div>
  )
}
