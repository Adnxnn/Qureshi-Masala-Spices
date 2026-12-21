import Link from 'next/link'
import type { Metadata } from 'next'
import styles from '@/components/site/StatusPage.module.css'

export const metadata: Metadata = { title: 'Page not found', robots: { index: false, follow: true } }

export default function NotFound() {
  return <div className={styles.page}>
    <div className={styles.inner}>
      <p className={styles.chip}>Oops</p>
      <p className={styles.code} aria-hidden="true">404</p>
      <h1>This page isn&apos;t on our shelf.</h1>
      <p>The link may be old, or the masala you wanted has moved. Let&apos;s get you back to something delicious.</p>
      <div className={styles.actions}>
        <Link href="/shop" className={styles.primary}>Shop masalas</Link>
        <Link href="/combo-mania">Combo Mania</Link>
        <Link href="/">Home</Link>
        <Link href="/contact">Contact us</Link>
      </div>
    </div>
  </div>
}
