'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Tag,
  ChefHat,
  Settings,
  Sparkles,
  SlidersHorizontal,
  Users,
  History,
  Search,
  LayoutTemplate,
  FileText,
  Images,
  FolderTree,
  Undo2,
  BarChart3,
  ClipboardList,
  Contact,
  Boxes,
  MessageCircle,
  ExternalLink,
  Menu,
  X,
} from 'lucide-react'
import { ADMIN_GROUPS, type AdminIconName } from '@/lib/admin-nav'

interface AdminSidebarClientProps {
  navItems: {
    href: string
    label: string
    hint: string
    group: string
    icon: AdminIconName
  }[]
  roleLabel: string
  email: string
  canSearch: boolean
}

const iconMap = {
  dashboard: LayoutDashboard,
  products: Package,
  recipes: ChefHat,
  orders: ShoppingBag,
  promos: Tag,
  homepage: Sparkles,
  settings: Settings,
  site: SlidersHorizontal,
  team: Users,
  activity: History,
  storefront: LayoutTemplate,
  pages: FileText,
  media: Images,
  categories: FolderTree,
  returns: Undo2,
  reports: BarChart3,
  ordersettings: ClipboardList,
  customers: Contact,
  inventory: Boxes,
  whatsapp: MessageCircle,
}

export default function AdminSidebarClient({ navItems, roleLabel, email, canSearch }: AdminSidebarClientProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)
  const pathname = usePathname()

  // Close the mobile sidebar whenever the route changes.
  useEffect(() => {
    setSidebarOpen(false)
  }, [pathname])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 768px)')
    const syncViewport = () => setIsDesktop(mediaQuery.matches)
    syncViewport()
    mediaQuery.addEventListener('change', syncViewport)
    return () => mediaQuery.removeEventListener('change', syncViewport)
  }, [])

  useEffect(() => {
    if (!sidebarOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [sidebarOpen])

  // The most specific menu item that matches the current page.
  const activeItem =
    navItems
      .filter(({ href }) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href)))
      .sort((a, b) => b.href.length - a.href.length)[0] ?? navItems[0]
  const mobileNavigationHidden = !isDesktop && !sidebarOpen
  const hiddenTab = mobileNavigationHidden ? -1 : undefined

  return (
    <>
      {/* Mobile overlay */}
      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 cursor-default bg-[#1f1a14]/50 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close admin navigation"
        />
      )}

      {/* Sidebar */}
      <aside
        id="admin-mobile-navigation"
        aria-label="Admin navigation"
        aria-hidden={mobileNavigationHidden}
        className={`admin-mobile-drawer fixed inset-y-0 left-0 z-50 flex w-[calc(100vw-3rem)] max-w-xs flex-shrink-0 flex-col border-r border-[#e4dccf] bg-white shadow-2xl transition-transform duration-300 ease-out md:sticky md:top-0 md:h-screen md:w-72 md:translate-x-0 md:shadow-none ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex min-h-16 items-center justify-between border-b border-[#e4dccf] px-4 md:px-5 md:py-4">
          <Link href="/admin" className="flex items-center gap-3" tabIndex={hiddenTab}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/qms-logo-tradition.png" alt="QMS" className="h-10 w-auto" />
            <span className="text-sm font-bold text-[#4a3d30]">Shop admin</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            tabIndex={hiddenTab}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#4a3d30] hover:bg-[#f5f1ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4431c] md:hidden"
            aria-label="Close admin menu"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        {canSearch && (
          <form action="/admin/search" className="border-b border-[#e4dccf] p-3 md:px-4" role="search">
            <label htmlFor="admin-search" className="sr-only">Search orders, products, customers</label>
            <div className="flex items-center gap-2 rounded-xl border border-[#cfc4b4] bg-white px-3 focus-within:border-[#c4431c]">
              <Search size={18} className="text-[#8a7b6c]" aria-hidden="true" />
              <input id="admin-search" name="q" type="search" placeholder="Search anything" tabIndex={hiddenTab} className="min-h-11 w-full border-0 bg-transparent text-[15px] text-[#1f1a14] placeholder:text-[#9a8b7b] focus:shadow-none focus:outline-none" />
            </div>
          </form>
        )}

        <nav className="flex-1 overflow-y-auto px-3 pb-4 md:px-4">
          {ADMIN_GROUPS.map((group) => {
            const items = navItems.filter((item) => item.group === group)
            if (!items.length) return null
            return (
              <div key={group} className="pt-4">
                <p className="px-3 pb-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#8a7b6c]">{group}</p>
                <ul className="space-y-1">
                  {items.map(({ href, label, hint, icon }) => {
                    const Icon = iconMap[icon]
                    const isActive = activeItem?.href === href
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          onClick={() => setSidebarOpen(false)}
                          tabIndex={hiddenTab}
                          className={`flex min-h-[52px] items-center gap-3 rounded-xl px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4431c] ${
                            isActive ? 'bg-[#c4431c] text-white' : 'text-[#1f1a14] hover:bg-[#f5f1ea]'
                          }`}
                          aria-current={isActive ? 'page' : undefined}
                        >
                          <span className={`grid h-9 w-9 flex-none place-items-center rounded-lg ${isActive ? 'bg-[#ffffff33] text-white' : 'bg-[#f5f1ea] text-[#c4431c]'}`}>
                            <Icon size={18} aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[15px] font-semibold leading-5">{label}</span>
                            <span className={`block truncate text-xs leading-4 ${isActive ? 'text-[#ffe9df]' : 'text-[#7a6a5a]'}`}>{hint}</span>
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </nav>

        <div className="border-t border-[#e4dccf] p-3 md:p-4">
          <p className="mb-2 truncate px-3 text-xs text-[#7a6a5a]" title={email}>{email} · <span className="font-semibold text-[#c4431c]">{roleLabel}</span></p>
          <Link
            href="/"
            tabIndex={hiddenTab}
            className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-semibold text-[#1f1a14] hover:bg-[#f5f1ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4431c]"
          >
            <ExternalLink size={18} aria-hidden="true" />
            Open my website
          </Link>
        </div>
      </aside>

      {/* Mobile app bar */}
      <header className="admin-mobile-header fixed inset-x-0 top-0 z-30 flex min-h-16 items-center border-b border-[#e4dccf] bg-white/95 px-3 backdrop-blur-xl md:hidden">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="flex h-11 flex-shrink-0 items-center gap-2 rounded-xl border border-[#e4dccf] px-3 text-sm font-semibold text-[#1f1a14] hover:bg-[#f5f1ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4431c]"
          aria-label="Open admin menu"
          aria-expanded={sidebarOpen}
          aria-controls="admin-mobile-navigation"
        >
          <Menu size={20} aria-hidden="true" /> Menu
        </button>
        <div className="ml-3 min-w-0">
          <div className="truncate text-xs font-semibold text-[#8a7b6c]">QMS shop admin</div>
          <div className="truncate text-base font-bold text-[#1f1a14]">{activeItem?.label}</div>
        </div>
      </header>
    </>
  )
}
