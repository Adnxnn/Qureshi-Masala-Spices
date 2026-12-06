'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Copy, Download, Loader2, Package, Plus, Upload } from 'lucide-react'
import { adminGetProducts } from '@/lib/admin-actions'
import AvailabilityToggle from '@/components/admin/AvailabilityToggle'
import { adminApplyProductImport, adminCreateProduct, adminSetProductAvailability, adminDuplicateProduct, adminExportProductsCsv, adminListCategories, adminPreviewProductImport } from '@/lib/product-actions'
import { isMarkedOutOfStock, isPerVariant, variantLabel } from '@/lib/stock'
import type { Category, Product } from '@/types'

type Filter = 'all' | 'visible' | 'hidden' | 'scheduled' | 'low' | 'archived'
type ImportPlan = Awaited<ReturnType<typeof adminPreviewProductImport>>

const LOW_STOCK = 10

function status(product: Product, now: number) {
  if (product.archived_at) return { key: 'archived', label: 'Hidden forever', className: 'bg-white/5 text-white/40' }
  if (!product.is_active) return { key: 'hidden', label: 'Hidden', className: 'bg-white/10 text-white/55' }
  if (product.publish_at && new Date(product.publish_at).getTime() > now) return { key: 'scheduled', label: `Shows on ${new Date(product.publish_at).toLocaleDateString('en-IN')}`, className: 'bg-blue-500/15 text-blue-300' }
  if (product.unpublish_at && new Date(product.unpublish_at).getTime() <= now) return { key: 'hidden', label: 'Time is over', className: 'bg-white/10 text-white/55' }
  return { key: 'visible', label: 'Showing on website', className: 'bg-green-500/15 text-green-300' }
}

function lowestStock(product: Product) {
  return isPerVariant(product) ? Math.min(...product.variants.map((variant) => Number(variant.stock_qty ?? 0))) : product.stock_qty
}

export default function AdminProductsPage() {
  const router = useRouter()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [importCsv, setImportCsv] = useState<string | null>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const now = useMemo(() => Date.now(), [products])

  const load = useCallback(async () => {
    const [list, cats] = await Promise.all([adminGetProducts(), adminListCategories()])
    setProducts(list)
    setCategories(cats)
  }, [])

  useEffect(() => {
    load().catch((error) => { toast.error(error instanceof Error ? error.message : 'Could not load your products. Please try again.'); setProducts([]) })
  }, [load])

  const visible = (products ?? []).filter((product) => {
    const state = status(product, now).key
    if (filter === 'archived' ? state !== 'archived' : state === 'archived') return false
    if (filter === 'visible' && state !== 'visible') return false
    if (filter === 'hidden' && state !== 'hidden') return false
    if (filter === 'scheduled' && state !== 'scheduled') return false
    if (filter === 'low' && !(lowestStock(product) < LOW_STOCK)) return false
    const q = query.trim().toLowerCase()
    return !q || `${product.name} ${product.slug} ${(product.tags ?? []).join(' ')} ${product.variants.map((variant) => variant.sku ?? '').join(' ')}`.toLowerCase().includes(q)
  })
  const categoryName = new Map(categories.map((category) => [category.id, category.name]))

  async function create() {
    const name = window.prompt('What is the new product called?')
    if (!name?.trim()) return
    setBusy('create')
    try {
      const { id } = await adminCreateProduct(name)
      router.push(`/admin/products/${id}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add the product. Please try again.')
      setBusy(null)
    }
  }

  async function setAvailability(product: Product, outOfStock: boolean) {
    setBusy(`stock-${product.id}`)
    try {
      const result = await adminSetProductAvailability(product.id, outOfStock)
      setProducts((list) => (list ?? []).map((item) => (item.id === product.id ? { ...item, attributes: result.attributes } : item)))
      toast.success(outOfStock ? `"${product.name}" is now out of stock.` : `"${product.name}" is back in stock.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change this. Please try again.')
    } finally {
      setBusy(null)
    }
  }
  async function duplicate(product: Product) {
    setBusy(`dup-${product.id}`)
    try {
      const { id } = await adminDuplicateProduct(product.id)
      toast.success('Copy made. It is hidden until you show it.')
      router.push(`/admin/products/${id}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not make a copy. Please try again.')
      setBusy(null)
    }
  }

  async function exportCsv() {
    setBusy('export')
    try {
      const csv = await adminExportProductsCsv()
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `qms-products-${new Date().toISOString().slice(0, 10)}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not download the list. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  async function pickImport(file: File | undefined) {
    if (!file) return
    setBusy('preview')
    try {
      const text = await file.text()
      setImportCsv(text)
      setPlan(await adminPreviewProductImport(text))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read that file.')
    } finally {
      setBusy(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function applyImport() {
    if (!importCsv) return
    setBusy('apply')
    try {
      const result = await adminApplyProductImport(importCsv)
      toast.success(`Done! ${result.created} new, ${result.updated} changed.`)
      setPlan(null)
      setImportCsv(null)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not upload the list. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const filters: Array<[Filter, string]> = [['all', 'All'], ['visible', 'Showing'], ['hidden', 'Hidden'], ['scheduled', 'Coming soon'], ['low', `Running low (under ${LOW_STOCK})`], ['archived', 'Hidden forever']]

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title">Products</h1>
          <p className="mt-2 text-sm text-white/50">{products ? `${products.filter((product) => !product.archived_at).length} products` : 'Loading…'} · <Link href="/admin/categories" className="text-gold hover:underline">Edit categories</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportCsv()} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50 disabled:opacity-50">
            {busy === 'export' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download product list
          </button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => void pickImport(event.target.files?.[0])} />
          <button type="button" onClick={() => fileInput.current?.click()} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50 disabled:opacity-50">
            {busy === 'preview' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload product list
          </button>
          <button type="button" onClick={() => void create()} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-5 text-base font-semibold text-black hover:bg-white disabled:opacity-50">
            {busy === 'create' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={16} />} Add a new product
          </button>
        </div>
      </div>

      {plan && (
        <section className="mb-6 rounded-[2px] border border-gold/30 bg-gold/5 p-5" aria-labelledby="import-title">
          <h2 id="import-title" className="text-lg font-semibold text-white">Check before saving ({plan.rows} rows)</h2>
          {plan.errors.length > 0 ? (
            <div className="mt-3">
              <p className="text-sm text-red-300">Nothing was changed. Please fix these in your file and upload it again:</p>
              <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-red-200/90">{plan.errors.slice(0, 50).map((error, index) => <li key={index}>{error}</li>)}</ul>
            </div>
          ) : (
            <div className="mt-3 space-y-2 text-sm text-white/80">
              <p>{plan.creates.length} new products (hidden until you add a picture) · {plan.updates.length} changed · {plan.rows - 0} rows read</p>
              {plan.creates.length > 0 && <p className="text-xs text-white/55">New products: {plan.creates.map((item) => item.name).join(', ')}</p>}
              {plan.updates.length > 0 && <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-white/55">{plan.updates.map((item) => <li key={item.slug}><span className="text-white/80">{item.name}</span>: {item.changes.join(', ')}</li>)}</ul>}
              {plan.creates.length + plan.updates.length === 0 && <p className="text-xs text-white/55">Nothing is different in this file.</p>}
            </div>
          )}
          <div className="mt-4 flex gap-2">
            {plan.errors.length === 0 && plan.creates.length + plan.updates.length > 0 && (
              <button type="button" onClick={() => void applyImport()} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-5 text-base font-semibold text-black hover:bg-white disabled:opacity-50">
                {busy === 'apply' && <Loader2 size={14} className="animate-spin" />} Save these changes
              </button>
            )}
            <button type="button" onClick={() => { setPlan(null); setImportCsv(null) }} className="min-h-11 rounded-xl border border-white/15 px-5 text-sm font-semibold text-white/70">Cancel</button>
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label htmlFor="product-search" className="sr-only">Search products</label>
        <input id="product-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Type a product name to find it" className="min-h-11 w-full rounded-[2px] border border-white/10 bg-black px-3 text-sm text-white placeholder:text-white/30 focus:border-gold focus:outline-none sm:max-w-xs" />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show these products">
          {filters.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-11 rounded-full border px-4 text-sm ${filter === value ? 'border-gold bg-gold/15 text-gold' : 'border-white/10 text-white/60 hover:text-white'}`}>{label}</button>
          ))}
        </div>
      </div>

      {!products ? (
        <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading your products…</p>
      ) : visible.length === 0 ? (
        <p className="rounded-[2px] border border-dashed border-white/10 py-16 text-center text-sm text-white/40">No products found. Try a different word or filter.</p>
      ) : (
        <ul className="space-y-2">
          {visible.map((product) => {
            const state = status(product, now)
            const prices = product.variants.map((variant) => variant.price)
            const low = lowestStock(product) < LOW_STOCK
            return (
              <li key={product.id} className="flex flex-col gap-3 rounded-[2px] border border-white/10 bg-dark p-3 sm:flex-row sm:items-center">
                <Link href={`/admin/products/${product.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[2px] bg-black">
                    {product.image_url ? <Image src={product.image_url} alt="" fill sizes="56px" className="object-contain p-1" /> : <Package size={20} className="text-white/25" />}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-white">{product.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${state.className}`}>{state.label}</span>
                      {product.is_bestseller && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-semibold text-gold">Best seller</span>}
                      {product.badge && <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-white/55">{product.badge}</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-white/45">
                      {prices.length ? `₹${Math.min(...prices)}${prices.length > 1 ? `–₹${Math.max(...prices)}` : ''}` : 'No sizes yet'} · {(product.category_ids ?? []).map((id) => categoryName.get(id)).filter(Boolean).join(', ') || 'No category yet'}
                    </span>
                    <span className={`mt-0.5 block text-xs ${low ? 'text-red-300' : 'text-white/45'}`}>
                      {isPerVariant(product)
                        ? product.variants.map((variant) => `${variantLabel(variant)}: ${variant.stock_qty ?? 0}`).join(' · ')
                        : `${product.stock_qty} in stock (all sizes together)`}
                    </span>
                  </span>
                </Link>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <AvailabilityToggle name={product.name} outOfStock={isMarkedOutOfStock(product)} disabled={busy !== null} onChange={(value) => void setAvailability(product, value)} />
                  <Link href={`/admin/products/${product.id}`} className="flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:border-gold/50">Edit</Link>
                  <button type="button" aria-label={`Make a copy of ${product.name}`} disabled={busy !== null} onClick={() => void duplicate(product)} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-sm text-white/70 hover:border-gold/50 disabled:opacity-50">
                    {busy === `dup-${product.id}` ? <Loader2 size={13} className="animate-spin" /> : <Copy size={13} />} Make a copy
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
