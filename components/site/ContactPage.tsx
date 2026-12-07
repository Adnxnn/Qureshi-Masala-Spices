'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CheckCircle2, ChefHat, Flame, Gift, Mail, MessageCircle, Package, Phone, Store } from 'lucide-react'
import { useSiteConfig } from '@/lib/site-config-client'
import styles from './Contact.module.css'

const TRUST = ['A real person replies', 'Blended in Coorg', 'Small-batch masalas', 'Order help on WhatsApp', 'Combo packs for gifting']

const DESKS = [
  { id: 'orders', Icon: Package, tone: styles.toneChilli, tag: 'Customers', title: 'Orders & delivery', text: 'Where is my order, delivery charge, a damaged pack, or a change to your order.', ask: 'I need help with an order. My order number is: ' },
  { id: 'gifting', Icon: Gift, tone: styles.toneTurmeric, tag: 'Gifting & bulk', title: 'Combos & big orders', text: 'Festival boxes, wedding favours, office gifts, or masala for a large gathering.', ask: 'I would like to place a bulk or gifting order. Quantity and city: ' },
  { id: 'stores', Icon: Store, tone: styles.toneLeaf, tag: 'Stores', title: 'Retail & distribution', text: 'Stock QMS on your shelves or distribute it in your town or city.', ask: 'I would like to stock QMS. My store name and city: ', link: { href: '/stock-our-products', label: 'Retail enquiry form' } },
  { id: 'kitchen', Icon: ChefHat, tone: styles.toneMaroon, tag: 'Your kitchen', title: 'Masala & recipe advice', text: 'Not sure which masala suits your dish, or how much to use? Ask us.', ask: 'I have a question about a masala or recipe: ' },
]

const FAQS = [
  { q: 'Where is my order?', a: 'Send us your order number on WhatsApp. We check it and reply with the latest update. We also message you on WhatsApp as your order moves along.' },
  { q: 'How much is delivery, and how long does it take?', a: 'The delivery charge depends on your location and order size. Our team confirms it with you on WhatsApp. Most orders arrive within 2 to 7 business days after confirmation.' },
  { q: 'My pack arrived damaged. What should I do?', a: 'Send a photo of the pack and the box, with your order number, on WhatsApp. Our team will look into it and help you sort it out.' },
  { q: 'Can I order in bulk or for gifting?', a: 'Yes. Our Combo Mania boxes are made for gifting. For larger quantities, message the gifting desk with the quantity and your city, and we reply with a quote.' },
  { q: 'How do I stock QMS in my store?', a: 'Fill in the retail enquiry form with your store name and city, or message the stores desk on WhatsApp. Our team gets back to you with the next steps.' },
]

export default function ContactPage() {
  const { business } = useSiteConfig()
  const [readyMessage, setReadyMessage] = useState('')
  const number = business.whatsapp_number
  const phone = '+91 ' + number.slice(2)
  const wa = (text: string) => 'https://wa.me/' + number + '?text=' + encodeURIComponent('Hello QMS, ' + text)

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const message = 'Hello QMS,\n\n' + Array.from(data.entries()).filter(([, value]) => String(value).trim()).map(([key, value]) => key + ': ' + value).join('\n')
    const url = 'https://wa.me/' + number + '?text=' + encodeURIComponent(message)
    setReadyMessage(url)
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  return <div className={styles.page}>
    <section className={styles.hero}>
      <div className={styles.container}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}><Link href="/">Home</Link><span aria-hidden="true">/</span><span>Contact</span></nav>
        <div className={styles.heroGrid}>
          <header className={styles.intro}>
            <p className={styles.chip}>Contact · Coorg, Karnataka</p>
            <h1>Talk to the<br /><em>kitchen.</em></h1>
            <p>An order that hasn&apos;t arrived, a gift box for 50 guests, or which masala goes in your fish curry. Ask us anything. A real person on the QMS team reads every message.</p>
          </header>
          <div className={styles.lines}>
            <p className={styles.linesNote}>Pick a line. <span>Quickest first.</span></p>
            <a className={styles.line} href={wa('I have a question.')} target="_blank" rel="noopener noreferrer">
              <span className={styles.lineIcon}><MessageCircle /></span>
              <span className={styles.lineBody}><strong>WhatsApp us</strong><small>Quickest. Orders, delivery & anything else</small></span>
              <span className={styles.heat} aria-hidden="true"><Flame /><Flame /><Flame /></span>
            </a>
            <a className={styles.line} href={'tel:+' + number}>
              <span className={styles.lineIcon}><Phone /></span>
              <span className={styles.lineBody}><strong>Call us</strong><small>{phone}. Talk it through</small></span>
              <span className={styles.heat} aria-hidden="true"><Flame /><Flame /><Flame className={styles.off} /></span>
            </a>
            <a className={styles.line} href={'mailto:' + business.contact_email}>
              <span className={styles.lineIcon}><Mail /></span>
              <span className={styles.lineBody}><strong>Email us</strong><small>{business.contact_email}. Longer questions</small></span>
              <span className={styles.heat} aria-hidden="true"><Flame /><Flame className={styles.off} /><Flame className={styles.off} /></span>
            </a>
          </div>
        </div>
      </div>
    </section>

    <div className={styles.marquee} aria-label={TRUST.join(', ')}>
      <div className={styles.track} aria-hidden="true">{[...TRUST, ...TRUST].map((item, i) => <span key={i}>{item}<i>✦</i></span>)}</div>
    </div>

    <section className={styles.section} aria-labelledby="desks-title">
      <div className={styles.container}>
        <div className={styles.heading}><p className={styles.chip}>Direct desks</p><h2 id="desks-title">The right desk, <em>first time.</em></h2><p>Choose what your question is about. WhatsApp opens with the first line already written for you.</p></div>
        <div className={styles.desks}>
          {DESKS.map(({ id, Icon, tone, tag, title, text, ask, link }) => <article key={id} className={`${styles.desk} ${tone}`}>
            <span className={styles.deskTag}>{tag}</span>
            <Icon className={styles.deskIcon} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{text}</p>
            <div className={styles.deskActions}>
              <a href={wa(ask)} target="_blank" rel="noopener noreferrer" className={styles.deskPrimary}>WhatsApp this desk <ArrowUpRight size={16} /></a>
              {link ? <Link href={link.href}>{link.label}</Link> : <a href={'mailto:' + business.contact_email + '?subject=' + encodeURIComponent(title)}>Email instead</a>}
            </div>
          </article>)}
        </div>
      </div>
    </section>

    <section className={`${styles.section} ${styles.writeSection}`} aria-labelledby="write-title">
      <div className={`${styles.container} ${styles.writeGrid}`}>
        <div className={styles.trail}>
          <p className={styles.chip}>Write to us</p>
          <h2 id="write-title">Tell us <em>everything.</em></h2>
          <p className={styles.lead}>The more detail, the faster we can help. For an order, your order number and a photo help most.</p>
          <ol className={styles.steps}>
            <li><span>1</span><div><strong>You fill this in</strong><p>We turn it into a WhatsApp message. You check it and press send.</p></div></li>
            <li><span>2</span><div><strong>Our team in Coorg reads it</strong><p>We look up your order or question before we reply.</p></div></li>
            <li><span>3</span><div><strong>You hear back on WhatsApp</strong><p>Same chat, so the whole conversation stays in one place.</p></div></li>
          </ol>
        </div>
        <form className={styles.form} onSubmit={submit} onChange={() => setReadyMessage('')}>
          <div className={styles.fields}>
            <label>Your name<input name="Name" autoComplete="name" required minLength={2} placeholder="Full name" /></label>
            <label>Phone number<input name="Phone" type="tel" autoComplete="tel" required minLength={10} maxLength={16} placeholder="+91" /></label>
          </div>
          <label>What is it about?<select name="Topic" required defaultValue=""><option value="" disabled>Choose an option</option>{['An order I placed', 'Delivery or payment', 'Bulk or gifting order', 'Stocking QMS in my store', 'Choosing a masala or recipe', 'Something else'].map(option => <option key={option}>{option}</option>)}</select></label>
          <label><span>Order number <small>(if you have one)</small></span><input name="Order number" inputMode="numeric" placeholder="For example, 1034" /></label>
          <label>Your message<textarea name="Message" rows={4} required minLength={10} placeholder="Tell us a little more." /></label>
          <button type="submit" className={styles.submit}>Continue on WhatsApp <ArrowUpRight size={18} /></button>
          {readyMessage && <div role="status" className={styles.status}><CheckCircle2 size={20} /><p>Your message is ready, not sent yet. <a href={readyMessage} target="_blank" rel="noopener noreferrer">Open WhatsApp</a> to check it and send.</p></div>}
          <p className={styles.privacy}>Nothing is sent until you press send in WhatsApp. <Link href="/privacy-policy">Privacy policy</Link></p>
        </form>
      </div>
    </section>

    <section className={styles.section} aria-labelledby="origin-title">
      <div className={`${styles.container} ${styles.origin}`}>
        <div className={styles.postcard} aria-hidden="true">
          <svg viewBox="0 0 400 240" className={styles.hills}>
            <circle cx="300" cy="70" r="30" fill="#f2b53a" />
            <path d="M0 170 C60 110 110 120 160 150 S260 90 320 130 S380 150 400 140 V240 H0Z" fill="#4c6b3f" />
            <path d="M0 200 C70 160 130 175 190 190 S300 150 400 185 V240 H0Z" fill="#2e4a2e" />
            <path d="M30 214 q10 -8 20 0 M70 222 q10 -8 20 0 M250 210 q10 -8 20 0 M300 220 q10 -8 20 0" stroke="#dde6cf" strokeWidth="3" fill="none" strokeLinecap="round" />
          </svg>
          <span className={styles.stamp}><b>QMS</b><small>Coorg · Karnataka</small></span>
          <p className={styles.postmark}>Greetings from Coorg</p>
        </div>
        <div>
          <p className={styles.chip}>Where it&apos;s made</p>
          <h2 id="origin-title">From the hills of <em>Coorg.</em></h2>
          <p className={styles.lead}>Every QMS masala is blended in small batches in Kodagu (Coorg), Karnataka, and packed here before it travels to your kitchen.</p>
          <div className={styles.originLinks}>
            <Link href="/our-story">Read our story <ArrowUpRight size={16} /></Link>
            <Link href="/shop">Shop the masalas <ArrowUpRight size={16} /></Link>
          </div>
        </div>
      </div>
    </section>

    <section className={`${styles.section} ${styles.faqSection}`} aria-labelledby="faq-title">
      <div className={styles.container}>
        <div className={styles.heading}><p className={styles.chip}>Asked before you</p><h2 id="faq-title">The usual <em>questions.</em></h2><p>Quick answers to what most people write to us about.</p></div>
        <div className={styles.faqs}>
          {FAQS.map(({ q, a }) => <details key={q} className={styles.faq}><summary>{q}<span aria-hidden="true">+</span></summary><p>{a}</p></details>)}
        </div>
        <Link href="/faq" className={styles.allFaqs}>See all questions <ArrowUpRight size={18} /></Link>
      </div>
    </section>
  </div>
}
