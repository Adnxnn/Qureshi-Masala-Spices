'use client'
import Link from 'next/link'
import BrandMark from './BrandMark'
import { useSiteConfig } from '@/lib/site-config-client'

// Text and link columns come from Admin → Storefront → Footer. The
// WhatsApp, email and Instagram links come from Site Settings → Business.
export default function Footer() {
  const { business, features, footer, header } = useSiteConfig()

  const columns = new Map<string, Array<{ label: string; href: string }>>()
  for (const link of footer.links) {
    if (!link.label) continue
    if (!features.show_recipes && link.href === '/recipes') continue
    if (!features.show_favorites && link.href === '/favorites') continue
    const column = link.column?.trim() || 'Links'
    columns.set(column, [...(columns.get(column) ?? []), link])
  }
  const columnNames = Array.from(columns.keys())
  const contactColumn = columnNames[columnNames.length - 1] ?? "Let's connect"
  if (!columns.has(contactColumn)) columns.set(contactColumn, [])

  const isExternal = (href: string) => /^https?:\/\//.test(href)

  return <footer className="site-footer"><div className="footer-inner">
    <div className="footer-signoff"><p>{footer.signoff_title}{footer.signoff_highlight && <><br /><em>{footer.signoff_highlight}</em></>}</p>{footer.signoff_sub && <span>{footer.signoff_sub}</span>}</div>
    <div className="footer-intro"><div><Link href="/" aria-label="QMS home"><BrandMark src={header.logo_url || undefined} /></Link>{footer.intro && <p className="whitespace-pre-line">{footer.intro}</p>}</div><Link href="/shop" className="royal-button">Find your next favourite ↗</Link></div>
    <nav aria-label="Footer navigation" className="footer-links">
      {Array.from(columns.entries()).map(([column, links]) => (
        <div key={column}>
          <h2>{column}</h2>
          {links.map((link) => isExternal(link.href)
            ? <a key={`${link.label}-${link.href}`} href={link.href} target="_blank" rel="noopener noreferrer">{link.label} ↗</a>
            : <Link key={`${link.label}-${link.href}`} href={link.href || '/'}>{link.label}</Link>)}
          {column === contactColumn && <>
            <a href={`https://wa.me/${business.whatsapp_number}`} target="_blank" rel="noopener noreferrer">Chat on WhatsApp ↗</a>
            <a href={`mailto:${business.contact_email}`}>Email our team</a>
            {business.instagram_url && <a href={business.instagram_url} target="_blank" rel="noopener noreferrer">Instagram ↗</a>}
          </>}
        </div>
      ))}
    </nav>
    <div className="footer-bottom"><p>QMS - QURESHI&apos;S MASALA SPICES · Proprietor: Noor Jahan Aslam · <a href="tel:+919591304747">+91 95913 04747</a> · <a href="mailto:qmsfoods@gmail.com">qmsfoods@gmail.com</a></p></div>
    <div className="footer-bottom"><p>© {new Date().getFullYear()} {footer.copyright || 'QMS'}</p><div className="flex gap-5"><Link href="/privacy-policy">Privacy</Link><Link href="/terms">Terms</Link></div></div>
  </div></footer>
}
