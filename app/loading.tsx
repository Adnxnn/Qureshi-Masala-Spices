import styles from '@/components/site/StatusPage.module.css'

// Shown only if a page takes longer than a moment (the dots fade in after ~0.45 s).
export default function Loading() {
  return <div className={styles.page} role="status" aria-label="Loading">
    <div className={styles.dots} aria-hidden="true"><span /><span /><span /></div>
  </div>
}
