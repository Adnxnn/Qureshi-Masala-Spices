import EnquiryPage from '@/components/site/EnquiryPage'
import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'
export const metadata: Metadata = pageMeta({ title: "Stock QMS Masalas in Your Store", description: "Retailers, distributors and food businesses: stock QMS masalas. Tell us about your business and our team will get in touch.", path: '/stock-our-products' })
export default function RetailPage() { return <EnquiryPage retail /> }
