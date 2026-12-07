import Link from 'next/link'
import { getSiteConfig } from '@/lib/site-config-server'
import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'
export const metadata: Metadata = pageMeta({ title: "Terms, Delivery & Returns", description: "QMS terms of sale, delivery, cancellations and returns for orders placed on qmsfoods.in.", path: '/terms' })

const LAST_UPDATED = 'September 29, 2026'

export default async function TermsAndConditionsPage() {
  const { contact_email } = await getSiteConfig('business')
  return (
    <div className="royal-page royal-grain min-h-screen pb-20 pt-8">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-12">
          <p className="royal-eyebrow mb-3">Legal</p>
          <h1 className="royal-title mb-4 text-5xl sm:text-6xl md:text-7xl">
            Terms and conditions.
          </h1>
          <p className="text-white/65 text-sm">Last Updated: {LAST_UPDATED}</p>
        </div>

        <div className="royal-prose space-y-8">
          <section>
            <p className="mb-4">
              Welcome to QMS. Please read these Terms and Conditions carefully before using our website or services.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Acceptance of Terms</h2>
            <p>
              By accessing and using our website, you agree to be bound by these Terms and Conditions. If you do not agree to these terms, please do not use our website.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Products and Services</h2>
            <p className="mb-4">
              We offer a range of spice blends and masalas for purchase. While we strive to provide accurate product information, we do not warrant that product descriptions or other content is complete, accurate, or error-free.
            </p>
            <p>
              We reserve the right to modify or discontinue products at any time without notice.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Orders and Payment</h2>
            <h3 className="font-display text-lg sm:text-xl uppercase mb-2 text-gold">Order Process</h3>
            <p className="mb-4">
              Submitting the delivery form records an order request on our website and opens a prepared WhatsApp message. Please review and send that message to speak with our team. No payment is collected by this website; delivery and payment arrangements are confirmed with you separately.
            </p>

            <h3 className="font-display text-lg sm:text-xl uppercase mb-2 text-gold">Pricing</h3>
            <p className="mb-4">
              Prices for our products are displayed on our website and are subject to change without notice. Prices do not include delivery charges, which will be confirmed during order processing.
            </p>

            <h3 className="font-display text-lg sm:text-xl uppercase mb-2 text-gold">Order Confirmation</h3>
            <p>
              Submission of an order request via our website or WhatsApp does not guarantee acceptance of your order. We reserve the right to accept or decline any order for any reason. Your order is confirmed only when we explicitly confirm it via WhatsApp.
            </p>
          </section>

          <section id="delivery" className="scroll-mt-28">
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Delivery</h2>
            <p className="mb-4">
              Delivery times and charges will be confirmed when we process your order via WhatsApp. We are not responsible for delays caused by third-party delivery services or factors beyond our control.
            </p>
            <p>
              You are responsible for providing an accurate and complete delivery address. We are not responsible for failed or delayed deliveries due to incorrect address information.
            </p>
          </section>

          <section id="returns" className="scroll-mt-28">
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Returns and Refunds</h2>
            <p className="mb-4">
              Please inspect your order upon delivery. If a pack is damaged or an item is incorrect, contact us through WhatsApp or the contact page with your order details and a photo of the issue so our team can review it.
            </p>
            <p>
              The available return, replacement or refund options will be confirmed with you after the review. Please contact us before sending any product back.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Intellectual Property</h2>
            <p>
              All content on our website, including text, images, logos, and product designs, is the property of QMS and is protected by copyright and other intellectual property laws. You may not use our content without our explicit written permission.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">User Conduct</h2>
            <p className="mb-4">When using our website, you agree not to:</p>
            <ul className="list-disc list-inside space-y-1 mb-4">
              <li>Use our website for any unlawful purpose</li>
              <li>Violate the rights of others</li>
              <li>Attempt to gain unauthorized access to our systems</li>
              <li>Interfere with or disrupt the functioning of our website</li>
              <li>Reproduce, distribute, or modify our content without permission</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Limitation of Liability</h2>
            <p>
              To the fullest extent permitted by law, QMS shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of our website or products.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Indemnification</h2>
            <p>
              You agree to indemnify and hold harmless QMS from any claims, damages, or expenses arising from your use of our website or violation of these Terms and Conditions.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Third-Party Links</h2>
            <p>
              Our website may contain links to third-party websites (including WhatsApp) that are not controlled by us. We are not responsible for the content or practices of these third-party websites.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Changes to Terms</h2>
            <p>
              We reserve the right to modify these Terms and Conditions at any time. When we make changes, we will update the &quot;Last Updated&quot; date at the top of this page. Your continued use of our website after changes are posted constitutes acceptance of the updated terms.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Governing Law</h2>
            <p>
              These Terms and Conditions shall be governed by the laws of India, without regard to its conflict of law provisions.
            </p>
          </section>

          <section>
            <h2 className="font-display text-2xl sm:text-3xl uppercase mb-4 text-white">Contact Us</h2>
            <p className="mb-4">If you have any questions about these Terms and Conditions, please contact us:</p>
            <div className="space-y-2">
              <p>
                Email: <Link href={`mailto:${contact_email}`} className="text-gold hover:underline">{contact_email}</Link>
              </p>
              <p>
                Phone: <Link href="tel:+918762117816" className="text-gold hover:underline">+91 87621 17816</Link>
              </p>
              <p>
                Or visit our <Link href="/contact" className="text-gold hover:underline">Contact page</Link>
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
