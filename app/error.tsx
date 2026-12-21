'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import styles from '@/components/site/StatusPage.module.css'

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('[page error]', error.digest ?? '', error.message) }, [error])
  return <div className={styles.page} role="alert">
    <div className={styles.inner}>
      <p className={styles.chip}>Something went wrong</p>
      <h1>We burnt the tadka.</h1>
      <p>This page didn&apos;t load properly. It&apos;s not you. Please try again, and if it keeps happening, message us on WhatsApp.</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => reset()}>Try again</button>
        <Link href="/shop">Shop masalas</Link>
        <Link href="/contact">Contact us</Link>
      </div>
    </div>
  </div>
}
