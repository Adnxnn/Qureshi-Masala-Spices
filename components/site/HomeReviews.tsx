import { ArrowUpRight, Star } from 'lucide-react'
import type { Review } from '@/types'
import type { GoogleReviewSummary } from '@/lib/google-reviews'
import storefront from './Storefront.module.css'
import styles from './HomeExtras.module.css'

type CardReview = {
  key: string
  rating: number
  text: string
  name: string
  nameUrl: string | null
  detail: string | null
  fromGoogle: boolean
}

function Stars({ rating, size = 16 }: { rating: number; size?: number }) {
  return (
    <div className={styles.stars} aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star key={index} size={size} fill={index < Math.round(rating) ? 'currentColor' : 'none'} aria-hidden="true" />
      ))}
    </div>
  )
}

function ReviewCard({ review, hidden }: { review: CardReview; hidden?: boolean }) {
  return (
    <figure className={styles.reviewCard} aria-hidden={hidden || undefined}>
      <Stars rating={review.rating} />
      <blockquote>“{review.text}”</blockquote>
      <figcaption>
        {review.nameUrl ? (
          <a href={review.nameUrl} target="_blank" rel="noopener noreferrer" tabIndex={hidden ? -1 : undefined}><strong>{review.name}</strong></a>
        ) : (
          <strong>{review.name}</strong>
        )}
        {review.detail ? ` · ${review.detail}` : ''}
        {review.fromGoogle ? ' · on Google' : ''}
      </figcaption>
    </figure>
  )
}

// Reviews scroll sideways in a loop. The list is drawn twice for a seamless
// loop; the copy is hidden from screen readers. Pauses on hover and is
// static for people who prefer reduced motion.
export default function HomeReviews({ reviews, google, reviewUrl }: { reviews: Review[]; google?: GoogleReviewSummary | null; reviewUrl: string }) {
  const cards: CardReview[] = [
    ...reviews.map((review) => ({
      key: review.id,
      rating: review.rating,
      text: review.review_text,
      name: review.customer_name,
      nameUrl: null,
      detail: review.location ?? null,
      fromGoogle: false,
    })),
    ...(google?.reviews ?? []).map((review, index) => ({
      key: `google-${index}`,
      rating: review.rating,
      text: review.text,
      name: review.author,
      nameUrl: review.authorUrl,
      detail: review.when || null,
      fromGoogle: true,
    })),
  ]
  if (cards.length === 0 && !google) return null
  const duration = `${Math.max(30, cards.length * 8)}s`

  return (
    <section className={styles.reviews} aria-labelledby="reviews-title">
      <div className={storefront.container}>
        <div className={storefront.sectionHeading}>
          <div>
            <p className={storefront.eyebrow}>From your kitchens</p>
            <h2 id="reviews-title">Word from<br /><em>the kitchen.</em></h2>
          </div>
          <div className={styles.googleSummary}>
            {google && google.count > 0 && (
              <a href={google.mapsUrl} target="_blank" rel="noopener noreferrer" className={styles.googleRating}>
                <span className={styles.googleScore}>{google.rating.toFixed(1)}</span>
                <span>
                  <Stars rating={google.rating} size={15} />
                  <span>{google.count.toLocaleString('en-IN')} Google reviews</span>
                </span>
              </a>
            )}
            <a href={reviewUrl} target="_blank" rel="noopener noreferrer" className={storefront.textLink}>
              Write a review on Google <ArrowUpRight size={18} />
            </a>
          </div>
        </div>
      </div>
      {cards.length > 0 && (
        <div className={styles.track} style={{ ['--duration' as string]: duration }}>
          {cards.map((review) => <ReviewCard key={review.key} review={review} />)}
          {cards.map((review) => <ReviewCard key={`${review.key}-copy`} review={review} hidden />)}
        </div>
      )}
      {google && google.reviews.length > 0 && (
        <p className={styles.googleCredit}>Google reviews shown are provided by Google.</p>
      )}
    </section>
  )
}
