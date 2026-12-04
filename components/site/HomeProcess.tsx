import type { ProcessStep } from '@/types'
import storefront from './Storefront.module.css'
import styles from './HomeExtras.module.css'

export default function HomeProcess({ steps }: { steps: ProcessStep[] }) {
  if (steps.length === 0) return null
  return (
    <section className={styles.process} aria-labelledby="process-title">
      <div className={storefront.container}>
        <div className={storefront.sectionHeading}>
          <div>
            <p className={storefront.eyebrow}>Inside QMS</p>
            <h2 id="process-title">How a spice earns<br /><em>its spot in your pack.</em></h2>
          </div>
        </div>
        <ol className={styles.processGrid}>
          {steps.map((step, index) => (
            <li key={`${step.title}-${index}`} className={styles.processStep}>
              <span>0{index + 1}</span>
              <h3>{step.title}</h3>
              {step.text && <p>{step.text}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
