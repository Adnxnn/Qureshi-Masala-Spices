'use client'
import { useEffect } from 'react'

// The Google reviews carousel (Elfsight) only moves when someone presses its arrows. This advances it
// by itself, the way a visitor would, so it keeps working if Elfsight changes its internals.
// It reads the widget's own accessible controls (aria-label "Next" / "Slide 1"), which live inside the
// widget's shadow root. It pauses while the pointer is over the carousel, after a touch or keyboard
// use, when the tab is hidden or the section is off screen, and does nothing for people who prefer
// reduced motion. At the last review it jumps back to the first.
const EVERY_MS = 5000
const PAUSE_AFTER_TOUCH_MS = 12000

export default function ReviewsAutoplay({ containerId }: { containerId: string }) {
  useEffect(() => {
    const box = document.getElementById(containerId)
    if (!box) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let hovering = false
    let focused = false
    let visible = false
    let pausedUntil = 0

    const controls = () => {
      const root = box.querySelector('.es-embed-root')?.shadowRoot
      if (!root) return null
      return {
        next: root.querySelector<HTMLElement>('[role="button"][aria-label="Next"]'),
        first: root.querySelector<HTMLElement>('[role="button"][aria-label="Slide 1"]'),
        previous: root.querySelector<HTMLElement>('[role="button"][aria-label="Previous"]'),
      }
    }
    const disabled = (element: HTMLElement | null | undefined) => !element || element.getAttribute('aria-disabled') === 'true'

    const tick = () => {
      if (document.hidden || !visible || hovering || focused || Date.now() < pausedUntil) return
      const found = controls()
      if (!found) return
      if (!disabled(found.next)) {
        found.next!.click()
      } else if (found.first) {
        found.first.click()
      } else {
        // No dots: walk back to the start.
        for (let steps = 0; steps < 40 && !disabled(found.previous); steps++) found.previous!.click()
      }
    }

    const touched = () => { pausedUntil = Date.now() + PAUSE_AFTER_TOUCH_MS }
    const enter = () => { hovering = true }
    const leave = () => { hovering = false; pausedUntil = Math.max(pausedUntil, Date.now() + 2000) }
    const focusIn = () => { focused = true }
    const focusOut = () => { focused = false; pausedUntil = Math.max(pausedUntil, Date.now() + 2000) }
    box.addEventListener('mouseenter', enter)
    box.addEventListener('mouseleave', leave)
    box.addEventListener('focusin', focusIn)
    box.addEventListener('focusout', focusOut)
    box.addEventListener('touchstart', touched, { passive: true })

    const observer = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting) }, { threshold: 0.3 })
    observer.observe(box)
    const timer = window.setInterval(tick, EVERY_MS)

    return () => {
      window.clearInterval(timer)
      observer.disconnect()
      box.removeEventListener('mouseenter', enter)
      box.removeEventListener('mouseleave', leave)
      box.removeEventListener('focusin', focusIn)
      box.removeEventListener('focusout', focusOut)
      box.removeEventListener('touchstart', touched)
    }
  }, [containerId])

  return null
}
