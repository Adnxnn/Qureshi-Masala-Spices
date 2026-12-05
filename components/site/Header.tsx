'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import BrandMark from './BrandMark'
import { usePathname } from 'next/navigation'
import { ArrowUpRight, Heart, LogOut, Menu, Search, ShoppingBag, User, X } from 'lucide-react'
import AccountMenu, { signOutEverywhere } from './AccountMenu'
import { useSiteConfig } from '@/lib/site-config-client'
import { useCart } from '@/lib/cart'
import { useFavorites } from '@/lib/favorites'
import { useCartDrawer } from '@/lib/cart-drawer'
import CartDrawer from './CartDrawer'
import type { User as UserType } from '@/types'
import styles from './Navigation.module.css'

const links = [['/shop', 'Shop spices'], ['/combo-mania', 'Combo Mania'], ['/recipes', 'Recipes'], ['/our-story', 'Our story'], ['/our-heritage', 'Our heritage'], ['/stock-our-products', 'For retailers'], ['/contact', 'Contact']]
// The header takes on the colour of whatever is just below it, so it blends
// with each page section while scrolling. Text flips between ink and cream
// for contrast. Photos and videos count as dark.
const DARK_FALLBACK = 'rgb(34, 23, 15)'
function parseRgb(value: string) {
  const match = value.match(/rgba?\(([^)]+)\)/)
  if (!match) return null
  const [r, g, b, a = '1'] = match[1].split(/[\s,/]+/).filter(Boolean)
  return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) }
}
function colourBelow(x: number, y: number): string {
  let element = document.elementFromPoint(x, y) as HTMLElement | null
  while (element && element !== document.documentElement) {
    if (element.tagName === 'IMG' || element.tagName === 'VIDEO' || element.tagName === 'CANVAS') return DARK_FALLBACK
    const style = getComputedStyle(element)
    const colour = parseRgb(style.backgroundColor)
    if (colour && colour.a >= 0.6) return `rgb(${colour.r}, ${colour.g}, ${colour.b})`
    if (style.backgroundImage && style.backgroundImage !== 'none' && style.backgroundImage.includes('url(')) return DARK_FALLBACK
    element = element.parentElement
  }
  return getComputedStyle(document.body).backgroundColor || DARK_FALLBACK
}
function useAdaptiveHeader(ref: React.RefObject<HTMLElement>, pathname: string) {
  useEffect(() => {
    const header = ref.current
    if (!header) return
    let frame = 0
    const update = () => {
      frame = 0
      const rect = header.getBoundingClientRect()
      const background = colourBelow(window.innerWidth / 2, Math.min(window.innerHeight - 1, rect.bottom + 6))
      const rgb = parseRgb(background) ?? { r: 34, g: 23, b: 15, a: 1 }
      const luminance = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255
      header.style.setProperty('--hdr-bg', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.96)`)
      header.dataset.tone = luminance > 0.55 ? 'light' : 'dark'
    }
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    update()
    const late = window.setTimeout(update, 600)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.clearTimeout(late)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [ref, pathname])
}

export default function Header({ user }: { user: UserType | null }) {
  const pathname = usePathname()
  const { features, header } = useSiteConfig()
  const menu = header.menu.length ? header.menu.map((item) => [item.href || '/', item.label] as [string, string]) : links
  const visibleLinks = menu.filter(([href]) => href !== '/recipes' || features.show_recipes)
  const dialog = useRef<HTMLDialogElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const [panel, setPanel] = useState<'menu' | 'search'>('menu')
  const [mounted, setMounted] = useState(false)
  const { items } = useCart()
  const favoritesCount = useFavorites(state => state.productIds.length)
  const openBag = useCartDrawer(state => state.show)
  const count = mounted ? items.reduce((sum, item) => sum + item.quantity, 0) : 0
  useEffect(() => { setMounted(true) }, [])
  useAdaptiveHeader(headerRef, pathname)
  useEffect(() => { dialog.current?.close() }, [pathname])
  useEffect(() => {
    const element = dialog.current
    const restore = () => { document.body.style.overflow = ''; trigger.current?.focus() }
    element?.addEventListener('close', restore)
    return () => { element?.removeEventListener('close', restore); document.body.style.overflow = '' }
  }, [])
  function openPanel(next: typeof panel, button: HTMLButtonElement) {
    trigger.current = button
    setPanel(next)
    dialog.current?.showModal()
    document.body.style.overflow = 'hidden'
  }
  function close() { dialog.current?.close() }
  return <>
    <a className={styles.skip} href="#main-content">Skip to content</a>
    <header ref={headerRef} className={styles.header}><div className={styles.bar}>
      <Link href="/" aria-label="QMS home" className={styles.logo}><BrandMark className={styles.logoMark} src={header.logo_url || undefined} /></Link>
      <nav aria-label="Main navigation" className={styles.desktop}>{visibleLinks.map(([href, label]) => <Link key={href} href={href} aria-current={pathname.startsWith(href) ? 'page' : undefined}>{label}</Link>)}</nav>
      <div className={styles.actions}>
        <button aria-label="Search spices" onClick={e => openPanel('search', e.currentTarget)}><Search size={21} /></button>
        <AccountMenu user={user} className={styles.account} />
        {features.show_favorites && <Link href="/favorites" aria-label={'View favorites, ' + (mounted ? favoritesCount : 0) + ' items'} aria-current={pathname === '/favorites' ? 'page' : undefined}><Heart size={21} fill={pathname === '/favorites' ? 'currentColor' : 'none'} />{mounted && favoritesCount > 0 && <span className={styles.count}>{favoritesCount}</span>}</Link>}
        <button type="button" onClick={openBag} aria-label={'Open your bag, ' + count + ' items'} aria-haspopup="dialog"><ShoppingBag size={21} />{count > 0 && <span className={styles.count}>{count}</span>}</button>
        <button className={styles.menuButton} aria-label="Open menu" onClick={e => openPanel('menu', e.currentTarget)}><Menu size={23} /></button>
      </div>
    </div></header>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="navigation-panel-title" onClick={e => { if (e.target === e.currentTarget) close() }}>
      <div className={styles.panel}>
        <div className={styles.panelHeader}><BrandMark className={styles.panelLogo} src={header.logo_url || undefined} /><h2 id="navigation-panel-title">{panel === 'search' ? 'Find your flavour' : 'Explore QMS'}</h2><button onClick={close} aria-label="Close panel"><X /></button></div>
        {panel === 'menu' && <><nav className={styles.mobile} aria-label="Mobile navigation">{visibleLinks.map(([href, label], i) => <Link onClick={close} href={href} key={href} aria-current={pathname.startsWith(href) ? 'page' : undefined}><span>0{i + 1}</span>{label}<ArrowUpRight size={20} /></Link>)}</nav><div className={styles.menuFoot}>{features.show_favorites && <Link onClick={close} href="/favorites"><Heart size={19} />Your favorites{mounted && favoritesCount > 0 ? ` (${favoritesCount})` : ''}</Link>}<Link onClick={close} href={user ? '/account?tab=orders' : '/login'}><User size={19} />{user ? `Hi ${user.full_name?.split(' ')[0] || 'there'} · My orders` : 'Sign in / create account'}</Link>{user && <button type="button" onClick={() => { close(); void signOutEverywhere() }} className={styles.signOut}><LogOut size={19} />Sign out</button>}<Link onClick={close} href="/faq">Questions? Visit our help centre</Link></div></>}
        {panel === 'search' && <div className={styles.search}><p>Search for a spice or the dish you want to cook.</p><form action="/shop" onSubmit={close}><label htmlFor="global-search">Spice or dish name</label><div><input id="global-search" name="q" type="search" placeholder="Try biryani, kebab or turmeric" required /><button type="submit" aria-label="Search"><Search size={20} /></button></div></form><h3>A good place to start</h3><div className={styles.suggestions}>{['Biryani', 'Kebab', 'Chicken', 'Garam'].map(q => <Link onClick={close} key={q} href={'/shop?q=' + q}>{q}<ArrowUpRight size={16} /></Link>)}</div><Link onClick={close} href="/shop" className={styles.primary}>Explore all spices <ArrowUpRight size={18} /></Link></div>}
      </div>
    </dialog>
    <CartDrawer />
  </>
}
