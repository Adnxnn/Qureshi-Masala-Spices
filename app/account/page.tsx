'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { Check, LogOut, MapPin, PackageCheck, UserRound, XCircle } from 'lucide-react'
import { getCurrentUser, getReorderItems, getUserOrders, resumeOrderPayment, updateUserProfile } from '@/lib/actions'
import { useCart } from '@/lib/cart'
import { openCashfreeCheckout } from '@/lib/cashfree-client'
import { getMyReturns, getReturnSettings, requestReturn, type OrderReturn } from '@/lib/return-actions'
import { formatOrderNumber } from '@/lib/order-number'
import { signOutEverywhere } from '@/components/site/AccountMenu'
import type { OrderStatus, OrderWithItems, User } from '@/types'

type AccountTab = 'orders' | 'address' | 'details'

type ProfileFormValues = {
  full_name: string
  phone: string
  address: string
  city: string
  pincode: string
}

const TABS: Array<{ id: AccountTab; label: string; icon: typeof UserRound }> = [
  { id: 'orders', label: 'My orders', icon: PackageCheck },
  { id: 'address', label: 'Saved address', icon: MapPin },
  { id: 'details', label: 'Account details', icon: UserRound },
]

const TRACK_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'pending', label: 'Placed' },
  { status: 'confirmed', label: 'Confirmed' },
  { status: 'packed', label: 'Packed' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'in_transit', label: 'In transit' },
  { status: 'delivered', label: 'Delivered' },
]

const STATUS_TEXT: Record<OrderStatus, string> = {
  awaiting_payment: 'Waiting for payment. Your items are held for 30 minutes.',
  pending: 'Order placed — we will confirm it soon.',
  confirmed: 'Confirmed — we are preparing your order.',
  packed: 'Packed and ready to leave our kitchen.',
  shipped: 'Shipped — handed over for delivery.',
  in_transit: 'On its way to you.',
  dispatched: 'Shipped — handed over for delivery.',
  delivered: 'Delivered. Enjoy your spices!',
  cancelled: 'This order was cancelled.',
}

function tabFromHash(hash: string): AccountTab {
  if (hash === '#address') return 'address'
  if (hash === '#details' || hash === '#profile') return 'details'
  return 'orders'
}

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
}

function formatWeight(grams: number) {
  return grams === 1 ? 'combo of 4' : grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`
}

function CompletePayment({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false)
  async function pay() {
    setBusy(true)
    const result = await resumeOrderPayment(orderId)
    if ('error' in result) {
      toast.error(result.error)
      setBusy(false)
      return
    }
    try {
      await openCashfreeCheckout(result.payment)
    } catch {
      toast.error('The payment window could not open. Please try again.')
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-white/85">{STATUS_TEXT.awaiting_payment}</p>
      <button type="button" onClick={() => void pay()} disabled={busy} className="royal-button shrink-0 disabled:opacity-60">
        {busy ? 'Opening…' : 'Complete payment'}
      </button>
    </div>
  )
}

type ReturnSettings = Awaited<ReturnType<typeof getReturnSettings>>

const RETURN_STATUS_TEXT: Record<OrderReturn['status'], string> = {
  requested: 'Request received. We will reply within 2 working days.',
  approved: 'Approved. We will contact you about sending the packs back.',
  rejected: 'We could not accept this request. Please contact us if you have questions.',
  received: 'We have received the packs back.',
  refunded: 'Refunded.',
  completed: 'Completed.',
}

// Invoice link, return/exchange status and the request form for one order.
function OrderExtras({ order, returnSettings, returns, onRequested }: { order: OrderWithItems; returnSettings: ReturnSettings | null; returns: OrderReturn[]; onRequested: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<'return' | 'exchange'>('return')
  const [reason, setReason] = useState('')
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)

  const deliveredAt = order.delivered_at ? new Date(order.delivered_at).getTime() : null
  const withinWindow = returnSettings && deliveredAt !== null && Date.now() - deliveredAt <= returnSettings.windowDays * 86_400_000
  const openRequest = returns.find((item) => ['requested', 'approved', 'received'].includes(item.status))
  const canRequest = returnSettings?.enabled && order.status === 'delivered' && withinWindow && !openRequest

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const items = Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([order_item_id, quantity]) => ({ order_item_id, quantity }))
    setBusy(true)
    const result = await requestReturn({ orderId: order.id, type, reason, items })
    setBusy(false)
    if ('error' in result) { toast.error(result.error); return }
    toast.success('Request sent. We will get back to you soon.')
    setOpen(false)
    await onRequested()
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-3 text-sm">
        {order.status !== 'awaiting_payment' && <a href={`/invoice/${order.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-gold underline-offset-4 hover:underline">View invoice</a>}
        {canRequest && !open && <button type="button" onClick={() => setOpen(true)} className="font-semibold text-gold underline-offset-4 hover:underline">Request a return{returnSettings?.allowExchange ? ' or exchange' : ''}</button>}
      </div>
      {returns.map((item) => (
        <p key={item.id} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">
          <strong className="capitalize">{item.type}</strong>: {RETURN_STATUS_TEXT[item.status]}{item.refund_amount ? ` ${formatCurrency(Number(item.refund_amount))} refunded.` : ''}
        </p>
      ))}
      {open && (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-gold/25 bg-gold/5 p-4">
          {returnSettings?.policy && <p className="text-xs leading-5 text-white/65">{returnSettings.policy}</p>}
          {returnSettings?.allowExchange && (
            <fieldset className="flex gap-4 text-sm text-white/85">
              <legend className="sr-only">Return or exchange</legend>
              <label className="flex items-center gap-2"><input type="radio" name={`type-${order.id}`} checked={type === 'return'} onChange={() => setType('return')} /> Return (refund)</label>
              <label className="flex items-center gap-2"><input type="radio" name={`type-${order.id}`} checked={type === 'exchange'} onChange={() => setType('exchange')} /> Exchange</label>
            </fieldset>
          )}
          <div className="space-y-2">
            <p className="text-xs text-white/60">Which packs?</p>
            {(order.order_items ?? []).map((item) => (
              <label key={item.id} className="flex items-center justify-between gap-3 text-sm text-white/85">
                <span>{item.product_name} ({formatWeight(item.variant_weight_grams)})</span>
                <select aria-label={`How many ${item.product_name}`} className="royal-field w-20 px-2" value={quantities[item.id] ?? 0} onChange={(event) => setQuantities({ ...quantities, [item.id]: Number(event.target.value) })}>
                  {Array.from({ length: item.quantity + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div>
            <label htmlFor={`reason-${order.id}`} className="mb-1 block text-xs text-white/60">What went wrong?</label>
            <textarea id={`reason-${order.id}`} rows={3} maxLength={1000} required className="royal-field px-3 py-2 text-sm" value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="royal-button disabled:opacity-60">{busy ? 'Sending…' : 'Send request'}</button>
            <button type="button" onClick={() => setOpen(false)} className="royal-button-secondary">Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}

function OrderTracker({ status, paymentStatus, orderId }: { status: OrderStatus; paymentStatus?: string; orderId: string }) {
  if (status === 'awaiting_payment') return <CompletePayment orderId={orderId} />
  if (status === 'cancelled') {
    const note =
      paymentStatus === 'expired'
        ? 'Payment was not completed in time, so this order was cancelled.'
        : paymentStatus === 'refunded'
          ? 'This order was cancelled and your payment has been refunded.'
          : paymentStatus === 'refund_pending' || paymentStatus === 'paid'
            ? 'This order was cancelled. Your refund is being processed.'
            : STATUS_TEXT.cancelled
    return (
      <p className="flex items-center gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
        <XCircle size={17} aria-hidden="true" /> {note}
      </p>
    )
  }
  const normalised = status === 'dispatched' ? 'shipped' : status
  const current = Math.max(0, TRACK_STEPS.findIndex((step) => step.status === normalised))

  return (
    <div>
      <ol className="grid grid-cols-6 gap-1.5" aria-label="Order progress">
        {TRACK_STEPS.map((step, index) => {
          const done = index <= current
          return (
            <li key={step.status} aria-current={index === current ? 'step' : undefined} className="min-w-0">
              <div className={`h-1.5 rounded-full ${done ? 'bg-gold' : 'bg-white/10'}`} />
              <p className={`mt-2 truncate text-[10px] font-semibold uppercase tracking-wide sm:text-[11px] ${index === current ? 'text-gold' : done ? 'text-white/70' : 'text-white/35'}`}>
                {done && index < current ? <Check size={11} className="mr-0.5 inline" aria-hidden="true" /> : null}
                {step.label}
              </p>
            </li>
          )
        })}
      </ol>
      <p className="mt-3 text-sm text-white/75">{STATUS_TEXT[status]}</p>
    </div>
  )
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="royal-page min-h-[60vh]" />}>
      <AccountContent />
    </Suspense>
  )
}

function AccountContent() {
  const [user, setUser] = useState<User | null>(null)
  const [orders, setOrders] = useState<OrderWithItems[]>([])
  const router = useRouter()
  const [reorderingId, setReorderingId] = useState('')

  // Puts the items of an earlier order back in the bag, as they are sold today.
  async function orderAgain(orderId: string) {
    setReorderingId(orderId)
    try {
      const { items, skipped } = await getReorderItems(orderId)
      if (items.length === 0) {
        toast.error('Sorry, the items from this order are not available right now.')
        return
      }
      const current = useCart.getState().items
      const merged = [...current]
      for (const item of items) {
        const index = merged.findIndex((line) => line.product.id === item.product.id && line.variant.weight_grams === item.variant.weight_grams)
        if (index >= 0) merged[index] = { ...merged[index], product: item.product, variant: item.variant, quantity: Math.max(merged[index].quantity, item.quantity) }
        else merged.push({ product: item.product, variant: item.variant, quantity: item.quantity })
      }
      useCart.setState({ items: merged })
      toast.success(skipped.length ? `Added to your bag. Not available now: ${skipped.join(', ')}.` : 'Added to your bag.')
      router.push('/order')
    } catch {
      toast.error('Could not add these items. Please try again.')
    } finally {
      setReorderingId('')
    }
  }
  const [returnSettings, setReturnSettings] = useState<ReturnSettings | null>(null)
  const [returns, setReturns] = useState<OrderReturn[]>([])
  const [loading, setLoading] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [activeTab, setActiveTab] = useState<AccountTab>('orders')
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues>()

  const searchParams = useSearchParams()
  const tabParam = searchParams.get('tab')

  useEffect(() => {
    setActiveTab(tabParam ? tabFromHash(`#${tabParam}`) : tabFromHash(window.location.hash))
  }, [tabParam])

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      try {
        const userData = await getCurrentUser()
        if (cancelled) return
        setUser(userData)
        if (!userData) return

        reset({
          full_name: userData.full_name ?? '',
          phone: userData.phone ?? '',
          address: userData.address ?? '',
          city: userData.city ?? '',
          pincode: userData.pincode ?? '',
        })

        const [userOrders, settings, myReturns] = await Promise.all([getUserOrders(), getReturnSettings(), getMyReturns()])
        if (!cancelled) { setReturnSettings(settings); setReturns(myReturns) }
        if (!cancelled) setOrders(userOrders)
      } catch (error) {
        console.error('[AccountPage] load failed', error)
        if (!cancelled) toast.error('We could not load all account details.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadData()
    return () => {
      cancelled = true
    }
  }, [reset])

  function selectTab(tab: AccountTab) {
    setActiveTab(tab)
    window.history.replaceState(null, '', `/account?tab=${tab}`)
  }

  async function onSubmitProfile(data: ProfileFormValues) {
    if (data.pincode && !/^\d{6}$/.test(data.pincode.trim())) {
      toast.error('Enter a valid 6-digit pincode.')
      return
    }
    const result = await updateUserProfile(data)
    if ('error' in result && result.error) {
      toast.error(result.error)
      return
    }
    const userData = await getCurrentUser()
    setUser(userData)
    if (userData) {
      reset({
        full_name: userData.full_name ?? '',
        phone: userData.phone ?? '',
        address: userData.address ?? '',
        city: userData.city ?? '',
        pincode: userData.pincode ?? '',
      })
    }
    toast.success('Saved.')
  }

  function handleSignOut() {
    setSigningOut(true)
    void signOutEverywhere()
  }

  if (loading) {
    return (
      <div className="royal-page px-4 pb-20 pt-16 sm:pt-24">
        <div className="mx-auto max-w-4xl animate-pulse" aria-label="Loading account">
          <div className="h-10 w-52 rounded bg-white/10" />
          <div className="mt-3 h-5 w-72 max-w-full rounded bg-white/5" />
          <div className="mt-8 h-14 rounded-xl bg-white/5" />
          <div className="mt-6 h-80 rounded-2xl bg-white/5" />
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="royal-page royal-grain px-4 pb-20 pt-16 sm:pt-24">
        <div className="mx-auto max-w-lg text-center">
          <UserRound className="mx-auto mb-5 text-gold" size={40} aria-hidden="true" />
          <h1 className="royal-title text-5xl sm:text-6xl">Your spice cabinet, remembered.</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/65 sm:text-base">
            Track your orders and keep your delivery address ready for next time.
          </p>
          <Link href="/login?next=/account" className="royal-button mt-8">
            Sign in or create account
          </Link>
        </div>
      </div>
    )
  }

  const missingDetails = !user.phone?.trim() || !user.address?.trim()
  const firstName = user.full_name?.trim().split(/\s+/)[0] || 'there'

  return (
    <div className="royal-page royal-grain px-4 pb-20 pt-14 sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-4xl">
        <div className="mb-7 flex flex-col gap-4 sm:mb-9 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="royal-eyebrow mb-2">Your QMS account</p>
            <h1 className="royal-title text-5xl sm:text-6xl">Hi, {firstName}.</h1>
            <p className="mt-2 break-all text-sm text-white/65">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="royal-button-secondary flex w-full gap-2 hover:border-red-400/35 hover:text-red-300 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
          >
            <LogOut size={18} aria-hidden="true" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>

        {missingDetails && (
          <div className="mb-6 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm leading-6 text-white/85">
            Add your {!user.phone?.trim() ? 'mobile number' : ''}{!user.phone?.trim() && !user.address?.trim() ? ' and ' : ''}{!user.address?.trim() ? 'delivery address' : ''} so checkout is quicker.{' '}
            <button type="button" className="font-semibold text-gold underline-offset-4 hover:underline" onClick={() => selectTab(!user.phone?.trim() ? 'details' : 'address')}>
              Add now
            </button>
          </div>
        )}

        <div role="tablist" aria-label="Account sections" className="mb-6 grid grid-cols-3 gap-1 rounded-2xl border border-gold/15 bg-black/30 p-1 sm:mb-8">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={activeTab === id}
              aria-controls={`panel-${id}`}
              onClick={() => selectTab(id)}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:flex-row sm:gap-2 sm:text-sm ${
                activeTab === id ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white'
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'orders' && (
          <section id="panel-orders" role="tabpanel" aria-labelledby="tab-orders">
            {orders.length === 0 ? (
              <div className="royal-panel p-8 text-center sm:p-12">
                <PackageCheck className="mx-auto mb-4 text-gold" size={36} aria-hidden="true" />
                <h2 className="royal-title text-4xl">No orders yet.</h2>
                <p className="mt-2 text-sm text-white/65">Orders you place while signed in appear here.</p>
                <Link href="/shop" className="royal-button mt-7">Start shopping</Link>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => (
                  <article key={order.id} className="royal-panel p-5 sm:p-6">
                    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-sm text-gold">{formatOrderNumber(order)}</p>
                        <p className="mt-1 text-xs text-white/55">{formatDate(order.created_at)}</p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <p className="font-display text-2xl text-cream">{formatCurrency(Number(order.total_amount))}</p>
                        {order.status !== 'awaiting_payment' && order.status !== 'cancelled' && <button type="button" onClick={() => void orderAgain(order.id)} disabled={reorderingId === order.id} className="inline-flex min-h-11 items-center rounded-full border border-gold/60 px-4 text-sm font-semibold text-gold hover:bg-gold/10 disabled:opacity-60">{reorderingId === order.id ? 'Adding…' : 'Order again'}</button>}
                      </div>
                    </div>

                    <OrderTracker status={order.status} paymentStatus={order.payment_status} orderId={order.id} />

                    <OrderExtras order={order} returnSettings={returnSettings} returns={returns.filter((item) => item.order_id === order.id)} onRequested={async () => setReturns(await getMyReturns())} />

                    <div className="mt-5 divide-y divide-white/10 border-t border-white/10">
                      {order.order_items?.map((item) => (
                        <div key={item.id} className="flex gap-4 py-3 text-sm">
                          <span className="min-w-0 flex-1 text-white/75">
                            {item.product_name} ({formatWeight(item.variant_weight_grams)}) × {item.quantity}
                          </span>
                          <span className="shrink-0 font-medium text-white">
                            {formatCurrency(Number(item.subtotal ?? Number(item.unit_price) * item.quantity))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab !== 'orders' && (
          <section
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            className="royal-panel p-5 sm:p-8"
          >
            <form onSubmit={handleSubmit(onSubmitProfile)} className="space-y-5" noValidate>
              {activeTab === 'address' ? (
                <>
                  <div>
                    <h2 className="font-display text-3xl text-cream">Saved address</h2>
                    <p className="mt-1 text-sm text-white/65">We fill this in for you at checkout.</p>
                  </div>
                  <div>
                    <label htmlFor="account_address" className="mb-2 block text-sm font-medium text-white">Complete delivery address</label>
                    <textarea id="account_address" rows={3} autoComplete="street-address" {...register('address')} className="royal-field px-4 py-3 text-base" placeholder="House number, street, landmark and area" />
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                      <label htmlFor="account_city" className="mb-2 block text-sm font-medium text-white">City</label>
                      <input id="account_city" type="text" autoComplete="address-level2" {...register('city')} className="royal-field px-4 text-base" />
                    </div>
                    <div>
                      <label htmlFor="account_pincode" className="mb-2 block text-sm font-medium text-white">Pincode</label>
                      <input id="account_pincode" type="text" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...register('pincode')} className="royal-field px-4 text-base" />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h2 className="font-display text-3xl text-cream">Account details</h2>
                    <p className="mt-1 text-sm text-white/65">Used for order updates and delivery.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                      <label htmlFor="account_name" className="mb-2 block text-sm font-medium text-white">Full name</label>
                      <input id="account_name" type="text" autoComplete="name" aria-invalid={errors.full_name ? 'true' : 'false'} {...register('full_name', { required: 'Name is required.' })} className="royal-field px-4 text-base" />
                      {errors.full_name && <p role="alert" className="mt-2 text-sm text-red-300">{errors.full_name.message}</p>}
                    </div>
                    <div>
                      <label htmlFor="account_phone" className="mb-2 block text-sm font-medium text-white">Mobile / WhatsApp number</label>
                      <input
                        id="account_phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        aria-invalid={errors.phone ? 'true' : 'false'}
                        {...register('phone', {
                          required: 'Mobile number is required.',
                          validate: (value) => value.replace(/\D/g, '').length >= 10 || 'Enter a valid mobile number.',
                        })}
                        className="royal-field px-4 text-base"
                        placeholder="+91 98765 43210"
                      />
                      {errors.phone && <p role="alert" className="mt-2 text-sm text-red-300">{errors.phone.message}</p>}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="account_email" className="mb-2 block text-sm font-medium text-white">Email address</label>
                    <input id="account_email" type="email" value={user.email ?? ''} disabled className="royal-field cursor-not-allowed px-4 text-base text-white/45" />
                    <p className="mt-2 text-xs text-white/50">You sign in with this email. Contact us if you need to change it.</p>
                  </div>
                </>
              )}
              <button type="submit" disabled={isSubmitting || !isDirty} className="royal-button disabled:cursor-not-allowed disabled:opacity-50">
                {isSubmitting ? 'Saving…' : 'Save changes'}
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  )
}
