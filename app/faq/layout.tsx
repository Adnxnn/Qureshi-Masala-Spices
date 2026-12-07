import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'
export const metadata: Metadata = pageMeta({ title: "FAQs: Orders, Delivery & Masalas", description: "Answers to common questions about QMS masalas, pack sizes, ordering online or on WhatsApp, payment and delivery.", path: '/faq' })
export default function FAQLayout({ children }: { children: React.ReactNode }) { return children }
