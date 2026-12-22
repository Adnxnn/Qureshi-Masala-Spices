import Script from 'next/script'
import ReviewsAutoplay from './ReviewsAutoplay'
import storefront from './Storefront.module.css'
import styles from './HomeExtras.module.css'

// Google reviews carousel provided by the Elfsight widget (QMS Review Us). It advances by itself (ReviewsAutoplay).
export default function HomeReviews() {
  return (
    <section className={styles.reviews} aria-labelledby="reviews-title">
      <div className={storefront.container}>
        <div className={storefront.sectionHeading}>
          <div>
            <p className={storefront.eyebrow}>From your kitchens</p>
            <h2 id="reviews-title">Word from<br /><em>the kitchen.</em></h2>
          </div>
        </div>
      </div>
      <div id="home-reviews-widget" className={styles.reviewWidget}>
        <div className="elfsight-app-790ce005-401a-4a12-81a4-d9cac43fa545" data-elfsight-app-lazy />
      </div>
      <Script src="https://elfsightcdn.com/platform.js" strategy="afterInteractive" />
      <ReviewsAutoplay containerId="home-reviews-widget" />
    </section>
  )
}
