import { Star } from 'lucide-react'
import type { Review } from '@/types'
import storefront from './Storefront.module.css'
import styles from './HomeExtras.module.css'

function ReviewCard({ review, hidden }: { review: Review; hidden?: boolean }) {
  return (
    <figure className={styles.reviewCard} aria-hidden={hidden || undefined}>
      <div className={styles.stars} aria-label={`${review.rating} out of 5 stars`}>
        {Array.from({ length: 5 }, (_, index) => (
          <Star key={index} size={16} fill={index < review.rating ? 'currentColor' : 'none'} aria-hidden="true" />
        ))}
      </div>
      <blockquote>“{review.review_text}”</blockquote>
      <figcaption>
        <strong>{review.customer_name}</strong>
        {review.location ? ` · ${review.location}` : ''}
      </figcaption>
    </figure>
  )
}

// Reviews scroll sideways in a loop. The list is drawn twice for a seamless
// loop; the copy is hidden from screen readers. Pauses on hover and is
// static for people who prefer reduced motion.
export default function HomeReviews({ reviews }: { reviews: Review[] }) {
  if (reviews.length === 0) return null
  const duration = `${Math.max(30, reviews.length * 8)}s`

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
      <div className={styles.track} style={{ ['--duration' as string]: duration }}>
        {reviews.map((review) => <ReviewCard key={review.id} review={review} />)}
        {reviews.map((review) => <ReviewCard key={`${review.id}-copy`} review={review} hidden />)}
      </div>
    </section>
  )
}
