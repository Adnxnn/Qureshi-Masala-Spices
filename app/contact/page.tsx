import ContactPage from '@/components/site/ContactPage'
import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'
export const metadata: Metadata = pageMeta({ title: "Contact Us", description: "Talk to QMS about orders, delivery, bulk buying or our masalas. Reach us on WhatsApp, by email at qmsfoods@gmail.com, or by phone.", path: '/contact' })
export default function Contact() { return <ContactPage /> }
