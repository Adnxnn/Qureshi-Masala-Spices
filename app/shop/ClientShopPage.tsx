'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Search, X, ArrowUpRight } from 'lucide-react'
import ProductGrid from '@/components/site/ProductGrid'
import type { Category, Product } from '@/types'
import { isSoldOut } from '@/lib/stock'
import { matchesShopFilter, shopFilters, type ShopFilter } from '@/lib/shop-discovery'
import styles from '@/components/site/Storefront.module.css'
import { COMBO_CATEGORY_SLUG, isCombo } from '@/lib/combos'

const sorts = ['featured', 'price-low', 'price-high', 'name']
const startingPrice = (product: Product) => product.variants.length ? Math.min(...product.variants.map(variant => variant.price)) : Infinity

export default function ClientShopPage({ initialProducts, categories = [] }: { initialProducts: Product[]; categories?: Category[] }) {
  // Admin-managed categories (Admin → Categories). Falls back to the built-in
  // filters if none are set up.
  const useDbCategories = categories.length > 0
  const topLevel = categories.filter(category => !category.parent_id || !categories.some(parent => parent.id === category.parent_id))
  const comboCategoryIds = categories.filter(category => category.slug === COMBO_CATEGORY_SLUG).map(category => category.id)
  const hasCombos = initialProducts.some(product => product.is_active && isCombo(product, comboCategoryIds))
  const basePills: Array<{ value: string; label: string }> = useDbCategories ? [{ value: 'all', label: 'All spices' }, ...topLevel.map(category => ({ value: category.slug, label: category.name }))] : [...shopFilters]
  // "Combo Mania" appears as soon as there is a combo product.
  const pills = hasCombos && !basePills.some(pill => pill.value === COMBO_CATEGORY_SLUG) ? [basePills[0], { value: COMBO_CATEGORY_SLUG, label: 'Combo Mania' }, ...basePills.slice(1)] : basePills
  const descendantIds = (slug: string) => {
    const root = categories.find(category => category.slug === slug)
    if (!root) return new Set<string>()
    const ids = new Set([root.id])
    let grew = true
    while (grew) { grew = false; for (const category of categories) if (category.parent_id && ids.has(category.parent_id) && !ids.has(category.id)) { ids.add(category.id); grew = true } }
    return ids
  }
  const matchesCategory = (product: Product, value: string) => {
    if (value === 'all') return true
    if (value === COMBO_CATEGORY_SLUG) return isCombo(product, comboCategoryIds)
    if (!useDbCategories) return matchesShopFilter(product, value as ShopFilter)
    const ids = descendantIds(value)
    return (product.category_ids ?? []).some(id => ids.has(id))
  }
  const routeQuery = useSearchParams().toString()
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [sortBy, setSortBy] = useState('featured')
  const [inStock, setInStock] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    function restore() {
      const params = new URLSearchParams(window.location.search)
      setSearchQuery(params.get('q') || '')
      const category = params.get('category') === 'spice' ? 'pantry' : params.get('category')
      setSelectedCategory(category && (category === COMBO_CATEGORY_SLUG || (useDbCategories ? categories.some(item => item.slug === category) : shopFilters.some(item => item.value === category))) ? category : 'all')
      setSortBy(sorts.includes(params.get('sort') || '') ? params.get('sort')! : 'featured')
      setInStock(params.get('stock') === 'available')
      setReady(true)
    }
    restore()
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [routeQuery])

  useEffect(() => {
    if (!ready) return
    const params = new URLSearchParams(window.location.search)
    for (const key of ['q', 'category', 'sort', 'stock']) params.delete(key)
    if (searchQuery) params.set('q', searchQuery)
    if (selectedCategory !== 'all') params.set('category', selectedCategory)
    if (sortBy !== 'featured') params.set('sort', sortBy)
    if (inStock) params.set('stock', 'available')
    const query = params.toString()
    window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash)
  }, [ready, searchQuery, selectedCategory, sortBy, inStock])

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const products = initialProducts.filter(product => product.is_active && matchesCategory(product, selectedCategory) && (!inStock || !isSoldOut(product)) && (!query || [product.name, product.description, ...(product.tags || [])].join(' ').toLowerCase().includes(query)))
    if (sortBy === 'price-low') products.sort((a, b) => startingPrice(a) - startingPrice(b))
    if (sortBy === 'price-high') products.sort((a, b) => (Number.isFinite(startingPrice(b)) ? startingPrice(b) : -1) - (Number.isFinite(startingPrice(a)) ? startingPrice(a) : -1))
    if (sortBy === 'name') products.sort((a, b) => a.name.localeCompare(b.name))
    return products
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProducts, selectedCategory, inStock, searchQuery, sortBy, categories])

  // Single packs first, combos in their own section below.
  const singles = filtered.filter(product => !isCombo(product, comboCategoryIds))
  const combos = filtered.filter(product => isCombo(product, comboCategoryIds))
  const hasFilters = !!searchQuery || selectedCategory !== 'all' || inStock || sortBy !== 'featured'
  function reset() { setSearchQuery(''); setSelectedCategory('all'); setInStock(false); setSortBy('featured') }

  return <div className={styles.storefront}>
    <div className={styles.shopIntro}>
      <div className={styles.container}>
        <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><span aria-current="page">The spice collection</span></nav>
        <p className={styles.eyebrow}>A little spice. A lot of possibility.</p>
        <h1 className={styles.title}>Your next great meal<br /><em>starts here.</em></h1>
        <div className={styles.introBottom}><p>From everyday favourites to the centrepiece of your next feast. Find a blend, choose your pack, and make it your own.</p><Link href="/recipes" className={styles.textLink}>Need inspiration? Explore recipes <ArrowUpRight size={18} /></Link></div>
      </div>
    </div>
    <section className={styles.section} aria-label="Shop spices">
      <div className={styles.container}>
        <div className={styles.quickSearch} role="group" aria-label="Popular spice searches"><span>In the mood for</span>{['Biryani', 'Kebab', 'Garam', 'Turmeric'].map(query => <button key={query} type="button" onClick={() => { setSearchQuery(query); setSelectedCategory('all') }}>{query}<ArrowUpRight size={14} /></button>)}</div>
        <div className={styles.toolbar}>
          <div className={styles.searchField}><Search size={20} aria-hidden="true" /><label htmlFor="spice-search" className={styles.srOnly}>Search spices</label><input id="spice-search" type="search" placeholder="Search a spice, dish or flavour…" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} /></div>
          <div className={styles.sortField}><label htmlFor="spice-sort">Sort by</label><select id="spice-sort" value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="featured">Collection order</option><option value="price-low">Starting price: low to high</option><option value="price-high">Starting price: high to low</option><option value="name">Name: A to Z</option></select></div>
        </div>
        <div className={styles.filterRow}><div className={styles.categoryPills} role="group" aria-label="Shop by dish">{pills.map(category => <button type="button" key={category.value} aria-pressed={selectedCategory === category.value || descendantIds(category.value).has(categories.find(item => item.slug === selectedCategory)?.id ?? '')} onClick={() => setSelectedCategory(category.value)}>{category.label}</button>)}</div><label className={styles.stockToggle}><input type="checkbox" checked={inStock} onChange={event => setInStock(event.target.checked)} /> In stock only</label></div>
        {useDbCategories && (() => { const parent = categories.find(item => item.slug === selectedCategory); const root = parent?.parent_id ? categories.find(item => item.id === parent.parent_id) : parent; const children = root ? categories.filter(item => item.parent_id === root.id) : []; return children.length ? <div className={styles.categoryPills} role="group" aria-label={`Types of ${root!.name}`} style={{ marginTop: 12 }}><button type="button" aria-pressed={selectedCategory === root!.slug} onClick={() => setSelectedCategory(root!.slug)}>All {root!.name.toLowerCase()}</button>{children.map(child => <button type="button" key={child.id} aria-pressed={selectedCategory === child.slug} onClick={() => setSelectedCategory(child.slug)}>{child.name}</button>)}</div> : null })()}
        <div className={styles.results}><p role="status">{singles.length} {singles.length === 1 ? 'blend' : 'blends'}{combos.length ? ` and ${combos.length} ${combos.length === 1 ? 'combo' : 'combos'}` : ''} to explore</p>{hasFilters && <button type="button" onClick={reset}>Clear filters <X size={14} aria-hidden="true" /></button>}</div>
        {singles.length > 0 && <ProductGrid products={singles} comboCategoryIds={comboCategoryIds} />}
        {combos.length > 0 && <div id="combos" className={styles.shopCombos}>
          <div className={styles.shopCombosHead}><div><p className={styles.eyebrow}>Combo Mania</p><h2>Four favourites. <em>One price.</em></h2><p>Each combo has 4 of our masalas in one box.</p></div><Link href="/combo-mania" className={styles.textLink}>See the Combo Mania page <ArrowUpRight size={18} /></Link></div>
          <ProductGrid products={combos} comboCategoryIds={comboCategoryIds} />
        </div>}
        {filtered.length ? null : <div className={styles.empty}><Search size={32} aria-hidden="true" /><h2>No blends found.</h2><p>Try another spice name or clear your filters to explore the collection.</p><button type="button" onClick={reset} className={styles.primaryButton}>View all spices</button></div>}
        <div className={styles.helpStrip}><div><p className={styles.eyebrow}>Good food starts with a conversation</p><h2>Need a hand choosing?</h2></div><Link href="/contact" className={styles.outlineButton}>Talk to our team <ArrowUpRight size={17} /></Link></div>
      </div>
    </section>
  </div>
}
