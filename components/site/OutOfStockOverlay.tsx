import styles from './OutOfStockOverlay.module.css'

const REPEATS = 10

// Two crossed "OUT OF STOCK" warning ribbons laid over a product picture.
// Put it inside a positioned (position: relative) picture box. It ignores
// pointer events, so links and buttons under or beside it keep working.
export default function OutOfStockOverlay() {
  const strip = (
    <span className={styles.track}>
      {Array.from({ length: REPEATS }, (_, index) => <span key={index} className={styles.word}>Out of stock</span>)}
    </span>
  )
  return (
    <span className={styles.root}>
      <span className={styles.srOnly}>Out of stock</span>
      <span className={styles.veil} aria-hidden="true" />
      <span className={`${styles.ribbon} ${styles.under}`} aria-hidden="true">{strip}</span>
      <span className={`${styles.ribbon} ${styles.over}`} aria-hidden="true">{strip}</span>
    </span>
  )
}
