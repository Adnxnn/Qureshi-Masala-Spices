import 'server-only'
import { unstable_cache } from 'next/cache'

// QMS on Google (Business Profile).
export const GOOGLE_PLACE_ID = process.env.GOOGLE_PLACE_ID?.trim() || 'ChIJvx5Hy8yjQCIRbnfoFIWJnH4'
// Opens Google's "write a review" box for QMS.
export const GOOGLE_REVIEW_URL = 'https://g.page/r/CW536BSFiZx-EAE/review'

export type GoogleReview = {
  author: string
  authorUrl: string | null
  rating: number
  text: string
  when: string
}

export type GoogleReviewSummary = {
  rating: number
  count: number
  mapsUrl: string
  reviews: GoogleReview[]
}

// Places API (New), Place Details. Google returns up to 5 reviews it picks.
// https://developers.google.com/maps/documentation/places/web-service/place-details
async function fetchGoogleReviews(placeId: string, apiKey: string): Promise<GoogleReviewSummary | null> {
  const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=en`, {
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    console.error('[google-reviews] Places API failed:', response.status, (await response.text()).slice(0, 300))
    return null
  }
  const data: any = await response.json()
  if (typeof data?.rating !== 'number') return null
  const reviews: GoogleReview[] = (Array.isArray(data.reviews) ? data.reviews : [])
    .map((review: any) => ({
      author: String(review?.authorAttribution?.displayName ?? 'Google user'),
      authorUrl: typeof review?.authorAttribution?.uri === 'string' ? review.authorAttribution.uri : null,
      rating: Number(review?.rating ?? 0),
      text: String(review?.text?.text ?? review?.originalText?.text ?? '').trim(),
      when: String(review?.relativePublishTimeDescription ?? ''),
    }))
    .filter((review: GoogleReview) => review.text.length > 0)
  return {
    rating: data.rating,
    count: Number(data.userRatingCount ?? 0),
    mapsUrl: typeof data.googleMapsUri === 'string' ? data.googleMapsUri : GOOGLE_REVIEW_URL,
    reviews,
  }
}

// Cached for 6 hours so the homepage stays fast and inside Google's free
// monthly usage. Returns null when no API key is set or Google fails.
const cachedGoogleReviews = unstable_cache(
  async (placeId: string, apiKey: string) => {
    const result = await fetchGoogleReviews(placeId, apiKey)
    // Throwing keeps a failed call out of the cache, so it is retried.
    if (!result) throw new Error('Google reviews unavailable')
    return result
  },
  ['google-reviews-v1'],
  { revalidate: 6 * 60 * 60 },
)

export async function getGoogleReviews(): Promise<GoogleReviewSummary | null> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim()
  if (!apiKey) return null
  try {
    return await cachedGoogleReviews(GOOGLE_PLACE_ID, apiKey)
  } catch {
    return null
  }
}
