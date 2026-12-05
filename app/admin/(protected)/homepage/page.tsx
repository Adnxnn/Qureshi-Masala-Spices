'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2, Plus, Star, Trash2 } from 'lucide-react'
import {
  adminDeleteReview,
  adminGetProducts,
  adminGetReviews,
  adminGetStoreSettings,
  adminSaveDeal,
  adminSaveProcessSteps,
  adminSaveReview,
  adminSetBestseller,
} from '@/lib/admin-actions'
import type { ProcessStep, Product, Review } from '@/types'

const field =
  'min-h-11 w-full rounded-xl border border-[#cfc4b4] bg-white px-3 py-2.5 text-base text-[#1f1a14] placeholder:text-[#6b5c4d]/60 focus:border-[#c4431c] focus:outline-none'
const label = 'mb-1.5 block text-sm font-semibold text-white/70'
const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50'
const secondaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#cfc4b4] px-5 text-sm font-semibold text-white/75 hover:border-gold/50 hover:text-white disabled:opacity-50'

// <input type="datetime-local"> works in the admin's local time.
function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function defaultDealEnd() {
  const end = new Date()
  end.setHours(23, 59, 0, 0)
  return toLocalInput(end.toISOString())
}

// A starting draft only. Nothing is shown on the website until saved.
const SUGGESTED_STEPS: ProcessStep[] = [
  { title: 'Sourcing', text: 'Where your whole spices come from.' },
  { title: 'Cleaning', text: 'How the spices are cleaned and sorted.' },
  { title: 'Grinding', text: 'How the blends are ground and mixed.' },
  { title: 'Quality check', text: 'How each batch is checked.' },
  { title: 'Packing', text: 'How the packs keep the flavour in.' },
]

const emptyReview: Partial<Review> = { customer_name: '', location: '', review_text: '', rating: 5, is_published: true }

export default function AdminHomepagePage() {
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [steps, setSteps] = useState<ProcessStep[]>([])
  const [stepsPublished, setStepsPublished] = useState(false)
  const [deal, setDeal] = useState({ productId: '', discountPercent: '20', endsAt: defaultDealEnd(), title: '' })
  const [dealLive, setDealLive] = useState(false)
  const [newReview, setNewReview] = useState<Partial<Review>>(emptyReview)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState<Partial<Review>>({})

  const load = useCallback(async () => {
    try {
      const [settings, productList, reviewList] = await Promise.all([adminGetStoreSettings(), adminGetProducts(), adminGetReviews()])
      setProducts(productList.filter((product) => product.is_active))
      setReviews(reviewList)
      setStepsPublished(settings.process_steps.length > 0)
      setSteps(settings.process_steps.length ? settings.process_steps : SUGGESTED_STEPS)
      const live = Boolean(settings.deal_product_id && settings.deal_ends_at && new Date(settings.deal_ends_at).getTime() > Date.now())
      setDealLive(live)
      if (settings.deal_product_id) {
        setDeal({
          productId: settings.deal_product_id,
          discountPercent: String(settings.deal_discount_percent ?? 20),
          endsAt: live ? toLocalInput(settings.deal_ends_at) : defaultDealEnd(),
          title: settings.deal_title ?? '',
        })
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open the homepage settings. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function run(key: string, action: () => Promise<unknown>, success: string) {
    try {
      setBusy(key)
      await action()
      toast.success(success)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
      throw error
    } finally {
      setBusy(null)
    }
  }

  const saveDeal = () =>
    run('deal', () => adminSaveDeal({
      productId: deal.productId || null,
      discountPercent: Number(deal.discountPercent),
      endsAt: deal.endsAt ? new Date(deal.endsAt).toISOString() : null,
      title: deal.title,
    }), 'Deal saved. Customers can see it now.').then(() => setDealLive(true)).catch(() => {})

  const removeDeal = () =>
    run('deal', () => adminSaveDeal({ productId: null, discountPercent: null, endsAt: null, title: null }), 'Deal stopped.')
      .then(() => { setDealLive(false); setDeal({ productId: '', discountPercent: '20', endsAt: defaultDealEnd(), title: '' }) })
      .catch(() => {})

  const toggleBestseller = (product: Product) =>
    run(`best-${product.id}`, () => adminSetBestseller(product.id, !product.is_bestseller), product.is_bestseller ? 'Taken off the bestsellers list.' : 'Added to the bestsellers list.')
      .then(() => setProducts((list) => list.map((item) => (item.id === product.id ? { ...item, is_bestseller: !product.is_bestseller } : item))))
      .catch(() => {})

  const saveSteps = () =>
    run('steps', () => adminSaveProcessSteps(steps), 'Saved. Customers can see these steps now.')
      .then(() => setStepsPublished(steps.some((step) => step.title.trim())))
      .catch(() => {})

  const addReview = () =>
    run('new-review', async () => {
      const saved = await adminSaveReview(newReview)
      setReviews((list) => [saved, ...list])
      setNewReview(emptyReview)
    }, 'Review added.').catch(() => {})

  const saveEdit = () =>
    run(`review-${editingId}`, async () => {
      const saved = await adminSaveReview({ ...editDraft, id: editingId! })
      setReviews((list) => list.map((item) => (item.id === saved.id ? saved : item)))
      setEditingId(null)
    }, 'Review saved.').catch(() => {})

  const togglePublished = (review: Review) =>
    run(`review-${review.id}`, async () => {
      const saved = await adminSaveReview({ ...review, is_published: !review.is_published })
      setReviews((list) => list.map((item) => (item.id === saved.id ? saved : item)))
    }, review.is_published ? 'Review hidden from customers.' : 'Review is on the website now.').catch(() => {})

  const deleteReview = (review: Review) => {
    if (!window.confirm(`Delete the review from ${review.customer_name} for good? You cannot undo this.`)) return
    run(`review-${review.id}`, async () => {
      await adminDeleteReview(review.id)
      setReviews((list) => list.filter((item) => item.id !== review.id))
    }, 'Review deleted.').catch(() => {})
  }

  if (loading) {
    return <div className="flex min-h-[40vh] items-center justify-center text-white/40"><Loader2 className="animate-spin text-gold" size={24} /><span className="ml-3 text-sm">Loading…</span></div>
  }

  const dealProduct = products.find((product) => product.id === deal.productId)
  const previewPrice = dealProduct?.variants[0] ? Math.max(1, Math.round(dealProduct.variants[0].price * (1 - Number(deal.discountPercent || 0) / 100))) : null

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">Storefront</p>
        <h1 className="royal-title">Deal of the day &amp; reviews</h1>
      </div>

      {/* Deal of the day */}
      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-white">Deal of the day</h2>
          <span className={`rounded-full px-3 py-1.5 text-sm font-semibold ${dealLive ? 'bg-green-500/15 text-green-300' : 'bg-white/5 text-white/55'}`}>{dealLive ? 'Showing on the homepage' : 'No deal right now'}</span>
        </div>
        <p className="mb-4 text-base leading-6 text-white/60">Pick one product and give it a cheaper price for a day. The lower price works for every pack size. It stops by itself at the end time. Tapping ?Start deal? shows it to customers right away.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={label} htmlFor="deal-product">Product</label>
            <select id="deal-product" className={field} value={deal.productId} onChange={(event) => setDeal({ ...deal, productId: event.target.value })}>
              <option value="">Choose a product…</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="deal-percent">How much cheaper (%)</label>
            <input id="deal-percent" type="number" min={1} max={90} className={field} value={deal.discountPercent} onChange={(event) => setDeal({ ...deal, discountPercent: event.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="deal-end">Stops at</label>
            <input id="deal-end" type="datetime-local" className={field} value={deal.endsAt} onChange={(event) => setDeal({ ...deal, endsAt: event.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="deal-title">One short line (optional)</label>
            <input id="deal-title" maxLength={80} className={field} value={deal.title} placeholder="Today’s pick from the QMS kitchen, at a price that won’t last." onChange={(event) => setDeal({ ...deal, title: event.target.value })} />
          </div>
        </div>
        {dealProduct?.variants[0] && previewPrice !== null && (
          <p className="mt-4 text-base text-white/70">
            How it will look: {dealProduct.name} {dealProduct.variants[0].weight_grams >= 1000 ? `${dealProduct.variants[0].weight_grams / 1000}kg` : `${dealProduct.variants[0].weight_grams}g`} — <span className="text-white/40 line-through">₹{dealProduct.variants[0].price}</span> <strong className="text-gold">₹{previewPrice}</strong>
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className={primaryButton} disabled={busy !== null || !deal.productId} onClick={() => void saveDeal()}>
            {busy === 'deal' && <Loader2 size={14} className="animate-spin" />} {dealLive ? 'Save deal changes' : 'Start deal'}
          </button>
          {dealLive && <button type="button" className={secondaryButton} disabled={busy !== null} onClick={() => void removeDeal()}>Stop this deal now</button>}
        </div>
      </section>

      {/* Bestsellers */}
      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">Bestsellers</h2>
        <p className="mb-4 mt-1 text-sm leading-6 text-white/50">Switched-on products appear in the homepage “Bestsellers” strip (up to 4) and the shop’s bestseller filter.</p>
        <div className="divide-y divide-white/5">
          {products.map((product) => (
            <label key={product.id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3">
              <span className="text-base text-white/85">{product.name}</span>
              <input type="checkbox" className="h-6 w-6 accent-[#c4431c]" checked={Boolean(product.is_bestseller)} disabled={busy === `best-${product.id}`} onChange={() => void toggleBestseller(product)} />
            </label>
          ))}
        </div>
      </section>

      {/* How we make it */}
      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">How we make our spices</h2>
        <p className="mb-4 mt-1 text-base leading-6 text-white/60">
          {stepsPublished
            ? 'Customers can see this on the homepage. Keep each step short and true.'
            : 'Customers cannot see this yet. Change the example words below to the real way you work, then tap ?Save and show steps?.'}
        </p>
        <div className="space-y-3">
          {steps.map((step, index) => (
            <div key={index} className="grid gap-2 rounded-xl border border-[#e4dccf] bg-[#fbf8f2] p-3 sm:grid-cols-[180px_1fr_auto]">
              <input aria-label={`Step ${index + 1} name`} className={field} maxLength={40} placeholder={`Step ${index + 1} name`} value={step.title} onChange={(event) => setSteps(steps.map((item, i) => (i === index ? { ...item, title: event.target.value } : item)))} />
              <input aria-label={`Step ${index + 1} description`} className={field} maxLength={240} placeholder="Write one or two short sentences" value={step.text} onChange={(event) => setSteps(steps.map((item, i) => (i === index ? { ...item, text: event.target.value } : item)))} />
              <button type="button" aria-label={`Remove step ${index + 1}`} className="flex min-h-11 items-center justify-center gap-2 px-3 text-sm font-semibold text-white/60 hover:text-red-300" onClick={() => setSteps(steps.filter((_, i) => i !== index))}><Trash2 size={16} /> Remove</button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {steps.length < 8 && <button type="button" className={secondaryButton} onClick={() => setSteps([...steps, { title: '', text: '' }])}><Plus size={14} /> Add a step</button>}
          <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => void saveSteps()}>{busy === 'steps' && <Loader2 size={14} className="animate-spin" />} Save and show steps</button>
        </div>
      </section>

      {/* Reviews */}
      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">Customer reviews</h2>
        <p className="mb-4 mt-1 text-base leading-6 text-white/60">Add real reviews from customers, for example from WhatsApp or Google. Customers only see reviews that are switched on.</p>

        <div className="mb-5 grid gap-3 rounded-xl border border-[#e4dccf] bg-[#fff8e8] p-4 sm:grid-cols-2">
          <div><label className={label} htmlFor="new-name">Customer name</label><input id="new-name" className={field} maxLength={80} placeholder="For example: Meera S." value={newReview.customer_name ?? ''} onChange={(event) => setNewReview({ ...newReview, customer_name: event.target.value })} /></div>
          <div><label className={label} htmlFor="new-location">City (optional)</label><input id="new-location" className={field} maxLength={80} placeholder="For example: Bengaluru" value={newReview.location ?? ''} onChange={(event) => setNewReview({ ...newReview, location: event.target.value })} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="new-text">What the customer said</label><textarea id="new-text" rows={3} maxLength={600} className={field} value={newReview.review_text ?? ''} onChange={(event) => setNewReview({ ...newReview, review_text: event.target.value })} /></div>
          <div><label className={label} htmlFor="new-rating">Rating</label><select id="new-rating" className={field} value={newReview.rating ?? 5} onChange={(event) => setNewReview({ ...newReview, rating: Number(event.target.value) })}>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} star{value > 1 ? 's' : ''}</option>)}</select></div>
          <div className="flex items-end"><button type="button" className={`${primaryButton} w-full`} disabled={busy !== null} onClick={() => void addReview()}>{busy === 'new-review' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add this review</button></div>
        </div>

        {reviews.length === 0 ? (
          <p className="py-6 text-center text-base text-white/55">No reviews yet. Customers will not see a reviews part until you add one.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {reviews.map((review) => (
              <div key={review.id} className="py-4">
                {editingId === review.id ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input className={field} aria-label="Customer name" value={editDraft.customer_name ?? ''} onChange={(event) => setEditDraft({ ...editDraft, customer_name: event.target.value })} />
                    <input className={field} aria-label="City" value={editDraft.location ?? ''} onChange={(event) => setEditDraft({ ...editDraft, location: event.target.value })} />
                    <textarea className={`${field} sm:col-span-2`} aria-label="What the customer said" rows={3} value={editDraft.review_text ?? ''} onChange={(event) => setEditDraft({ ...editDraft, review_text: event.target.value })} />
                    <select className={field} aria-label="Rating" value={editDraft.rating ?? 5} onChange={(event) => setEditDraft({ ...editDraft, rating: Number(event.target.value) })}>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}</select>
                    <div className="flex gap-2"><button type="button" className={primaryButton} disabled={busy !== null} onClick={() => void saveEdit()}>Save changes</button><button type="button" className={secondaryButton} onClick={() => setEditingId(null)}>Cancel</button></div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="mb-1 flex items-center gap-1 text-gold">{Array.from({ length: review.rating }, (_, i) => <Star key={i} size={13} fill="currentColor" />)}</div>
                      <p className="text-sm leading-6 text-white/80">“{review.review_text}”</p>
                      <p className="mt-1 text-sm text-white/55">{review.customer_name}{review.location ? ` · ${review.location}` : ''} {review.is_published ? '' : '· hidden'}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button type="button" className={secondaryButton} disabled={busy !== null} onClick={() => void togglePublished(review)}>{review.is_published ? 'Hide from customers' : 'Show to customers'}</button>
                      <button type="button" className={secondaryButton} onClick={() => { setEditingId(review.id); setEditDraft(review) }}>Edit</button>
                      <button type="button" aria-label={`Delete review from ${review.customer_name}`} className={secondaryButton} disabled={busy !== null} onClick={() => deleteReview(review)}><Trash2 size={14} /> Delete</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
