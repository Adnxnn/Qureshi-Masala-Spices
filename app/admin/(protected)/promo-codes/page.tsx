import { redirect } from 'next/navigation'

// Promo codes are now part of Offers (coupons and automatic offers).
export default function PromoCodesRedirect() {
  redirect('/admin/promotions')
}
