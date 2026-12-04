'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Loader2, Plus, Trash2 } from 'lucide-react'
import {
  adminArchiveProduct,
  adminDeleteProduct,
  adminDuplicateProduct,
  adminGetProduct,
  adminListCategories,
  adminSaveProduct,
} from '@/lib/product-actions'
import { ScalarInput, inputClass } from '@/components/admin/ConfigFields'
import type { Category, Product, ProductAttribute, ProductVariant } from '@/types'

const BADGES = ['', 'Bestseller', 'New Arrival', 'Special Offer', 'Limited Edition', 'Popular']
const ATTRIBUTE_SUGGESTIONS = ['Ingredients', 'Net weight', 'Shelf life', 'Storage', 'Allergens', 'Nutrition (per 100 g)', 'Spice level', 'Country of origin', 'FSSAI licence no.']
const TYPES: Array<[Product['category'], string]> = [['chicken', 'Chicken'], ['seafood', 'Seafood'], ['vegetarian', 'Vegetarian'], ['spice', 'Spice blend / pantry']]

const section = 'rounded-[2px] border border-white/10 bg-dark p-5'
const smallButton = 'flex h-9 w-9 items-center justify-center text-white/45 hover:text-white disabled:opacity-25'

function FieldError({ message }: { message?: string }) {
  return message ? <p role="alert" className="mt-1 text-xs text-red-300">{message}</p> : null
}

function move<T>(list: T[], from: number, to: number) {
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export default function ProductEditor({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [product, setProduct] = useState<Product | null>(null)
  const [saved, setSaved] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [tagsText, setTagsText] = useState('')

  const load = useCallback(async () => {
    const [item, cats] = await Promise.all([adminGetProduct(params.id), adminListCategories()])
    setProduct(item)
    setSaved(JSON.stringify(item))
    setTagsText((item.tags ?? []).join(', '))
    setCategories(cats)
    setErrors({})
  }, [params.id])

  useEffect(() => {
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not load the product.'))
  }, [load])

  if (!product) return <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>

  const set = <K extends keyof Product>(key: K, value: Product[K]) => setProduct({ ...product, [key]: value })
  const perVariant = product.stock_mode === 'per_variant'
  const variants = product.variants ?? []
  const attributes = product.attributes ?? []
  const images = product.images ?? []
  const dirty = JSON.stringify({ ...product, tags: tagsText.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean) }) !== JSON.stringify({ ...JSON.parse(saved), tags: JSON.parse(saved).tags ?? [] })

  const setVariant = (index: number, patch: Partial<ProductVariant>) => set('variants', variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)))
  const setAttribute = (index: number, patch: Partial<ProductAttribute>) => set('attributes', attributes.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  async function save() {
    setBusy('save')
    try {
      const result = await adminSaveProduct(params.id, { ...product!, tags: tagsText.split(',').map((tag) => tag.trim()).filter(Boolean) })
      if ('errors' in result) {
        setErrors(result.errors)
        toast.error(result.message)
        return
      }
      setProduct(result.data)
      setSaved(JSON.stringify(result.data))
      setTagsText((result.data.tags ?? []).join(', '))
      setErrors({})
      toast.success(result.data.is_active ? 'Saved. The website is updated.' : 'Saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save.')
    } finally {
      setBusy(null)
    }
  }

  async function run(key: string, action: () => Promise<unknown>, success: string, after?: () => void) {
    setBusy(key)
    try {
      await action()
      toast.success(success)
      if (after) after()
      else await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  // Indent subcategories under their parent.
  const ordered: Array<Category & { depth: number }> = []
  const addChildren = (parentId: string | null, depth: number) => {
    for (const category of categories.filter((item) => (item.parent_id ?? null) === parentId)) {
      ordered.push({ ...category, depth })
      if (depth < 5) addChildren(category.id, depth + 1)
    }
  }
  addChildren(null, 0)
  for (const category of categories) if (!ordered.some((item) => item.id === category.id)) ordered.push({ ...category, depth: 0 })

  return (
    <div className="max-w-4xl space-y-5 pb-24">
      <Link href="/admin/products" className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={15} /> All products</Link>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="royal-title truncate text-4xl sm:text-5xl">{product.name || 'Untitled product'}</h1>
          {product.archived_at && <p className="mt-1 text-sm text-amber-300">Archived. Hidden everywhere; past orders still show it.</p>}
        </div>
        {product.is_active && !product.archived_at && <a href={`/product/${product.slug}`} target="_blank" rel="noopener noreferrer" className="text-sm text-gold hover:underline">View on website ↗</a>}
      </div>

      <section className={section} aria-labelledby="basics">
        <h2 id="basics" className="mb-3 text-lg font-semibold text-white">Basics</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="p-name" className="mb-1.5 block text-sm text-white/90">Name</label>
            <input id="p-name" className={inputClass} maxLength={120} value={product.name} aria-invalid={Boolean(errors.name)} onChange={(event) => set('name', event.target.value)} />
            <FieldError message={errors.name} />
          </div>
          <div>
            <label htmlFor="p-slug" className="mb-1.5 block text-sm text-white/90">Web address</label>
            <div className="flex items-center rounded-[2px] border border-white/10 bg-black pl-3 text-sm text-white/40">/product/<input id="p-slug" className="min-h-11 w-full bg-transparent px-1 text-white focus:outline-none" maxLength={80} value={product.slug} onChange={(event) => set('slug', event.target.value)} /></div>
            <FieldError message={errors.slug} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p-short" className="mb-1.5 block text-sm text-white/90">Short description (cards and “made for”)</label>
            <input id="p-short" className={inputClass} maxLength={300} value={product.short_description ?? ''} onChange={(event) => set('short_description', event.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p-desc" className="mb-1.5 block text-sm text-white/90">Full description</label>
            <textarea id="p-desc" rows={4} className={inputClass} maxLength={4000} value={product.description ?? ''} onChange={(event) => set('description', event.target.value)} />
          </div>
          <div>
            <label htmlFor="p-type" className="mb-1.5 block text-sm text-white/90">Type</label>
            <select id="p-type" className={inputClass} value={product.category} onChange={(event) => set('category', event.target.value as Product['category'])}>
              {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="p-tags" className="mb-1.5 block text-sm text-white/90">Search tags (comma-separated)</label>
            <input id="p-tags" className={inputClass} value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="chicken, grill, smoky" />
          </div>
          <div>
            <label htmlFor="p-badge" className="mb-1.5 block text-sm text-white/90">Badge</label>
            <div className="flex gap-2">
              <select aria-label="Badge preset" className={inputClass} value={BADGES.includes(product.badge ?? '') ? product.badge ?? '' : 'custom'} onChange={(event) => set('badge', event.target.value === 'custom' ? 'Custom' : event.target.value || null)}>
                {BADGES.map((badge) => <option key={badge} value={badge}>{badge || 'No badge'}</option>)}
                <option value="custom">Custom…</option>
              </select>
              {!BADGES.includes(product.badge ?? '') && <input id="p-badge" className={inputClass} maxLength={30} value={product.badge ?? ''} onChange={(event) => set('badge', event.target.value)} />}
            </div>
          </div>
          <label className="flex items-center gap-3 self-end py-2 text-sm text-white/85">
            <input type="checkbox" className="h-5 w-5 accent-[#d9ba79]" checked={product.is_bestseller === true} onChange={(event) => set('is_bestseller', event.target.checked)} /> Bestseller (homepage strip and shop filter)
          </label>
        </div>
      </section>

      <section className={section} aria-labelledby="cats">
        <h2 id="cats" className="mb-1 text-lg font-semibold text-white">Categories</h2>
        <p className="mb-3 text-xs text-white/45">Where the product appears in the shop. <Link href="/admin/categories" className="text-gold hover:underline">Manage categories</Link></p>
        {ordered.length === 0 ? <p className="text-sm text-white/40">No categories yet.</p> : (
          <div className="grid gap-1 sm:grid-cols-2">
            {ordered.map((category) => (
              <label key={category.id} className="flex items-center gap-3 py-1.5 text-sm text-white/85" style={{ paddingLeft: category.depth * 20 }}>
                <input type="checkbox" className="h-4 w-4 accent-[#d9ba79]" checked={(product.category_ids ?? []).includes(category.id)} onChange={(event) => set('category_ids', event.target.checked ? [...(product.category_ids ?? []), category.id] : (product.category_ids ?? []).filter((id) => id !== category.id))} />
                {category.name}{!category.is_active && <span className="text-xs text-white/35">(hidden)</span>}
              </label>
            ))}
          </div>
        )}
      </section>

      <section className={section} aria-labelledby="media">
        <h2 id="media" className="mb-3 text-lg font-semibold text-white">Images & video</h2>
        <ScalarInput idPrefix="p" field={{ name: 'image_url', label: 'Main image', type: 'image', folder: 'media' }} value={product.image_url} error={errors.image_url} onChange={(value) => set('image_url', String(value ?? ''))} />
        <p className="mb-1 mt-3 text-sm text-white/90">More photos (gallery)</p>
        <ol className="space-y-2">
          {images.map((src, index) => (
            <li key={`${src}-${index}`} className="flex items-center gap-2 rounded-[2px] border border-white/10 bg-black/30 px-2">
              <div className="flex-1"><ScalarInput idPrefix={`g-${index}`} field={{ name: 'img', label: `Photo ${index + 2}`, type: 'image', folder: 'media' }} value={src} onChange={(value) => set('images', value ? images.map((item, i) => (i === index ? String(value) : item)) : images.filter((_, i) => i !== index))} /></div>
              <button type="button" aria-label="Move photo up" className={smallButton} disabled={index === 0} onClick={() => set('images', move(images, index, index - 1))}><ArrowUp size={15} /></button>
              <button type="button" aria-label="Move photo down" className={smallButton} disabled={index === images.length - 1} onClick={() => set('images', move(images, index, index + 1))}><ArrowDown size={15} /></button>
            </li>
          ))}
        </ol>
        {images.length < 10 && <AddPhoto onAdd={(url) => set('images', [...images, url])} />}
        <div className="mt-4">
          <label htmlFor="p-video" className="mb-1.5 block text-sm text-white/90">Video link (optional)</label>
          <input id="p-video" className={inputClass} placeholder="https://www.youtube.com/watch?v=… or a link to an .mp4 file" value={product.video_url ?? ''} onChange={(event) => set('video_url', event.target.value)} />
          <FieldError message={errors.video_url} />
        </div>
      </section>

      <section className={section} aria-labelledby="packs">
        <h2 id="packs" className="mb-3 text-lg font-semibold text-white">Pack sizes, prices & stock</h2>
        <fieldset className="mb-4">
          <legend className="mb-2 text-sm text-white/90">How is stock counted?</legend>
          <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
            <label className="flex items-center gap-2 text-sm text-white/80"><input type="radio" name="stock-mode" className="accent-[#d9ba79]" checked={!perVariant} onChange={() => set('stock_mode', 'shared')} /> One stock for all sizes</label>
            <label className="flex items-center gap-2 text-sm text-white/80"><input type="radio" name="stock-mode" className="accent-[#d9ba79]" checked={perVariant} onChange={() => set('stock_mode', 'per_variant')} /> Separate stock for each size</label>
          </div>
        </fieldset>
        {!perVariant && (
          <div className="mb-4 max-w-xs">
            <label htmlFor="p-stock" className="mb-1.5 block text-sm text-white/90">Packs in stock (any size)</label>
            <input id="p-stock" type="number" min={0} className={inputClass} value={product.stock_qty} onChange={(event) => set('stock_qty', Number(event.target.value))} />
            <FieldError message={errors.stock_qty} />
          </div>
        )}
        <FieldError message={errors.variants} />
        <div className="space-y-2">
          {variants.map((variant, index) => (
            <div key={index} className="grid grid-cols-2 gap-2 rounded-[2px] border border-white/10 bg-black/30 p-3 sm:grid-cols-[90px_1fr_90px_90px_1fr_auto] sm:items-start">
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-w-${index}`}>Weight (g)</label><input id={`v-w-${index}`} type="number" min={1} className={inputClass} value={variant.weight_grams} onChange={(event) => setVariant(index, { weight_grams: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.weight_grams`]} /></div>
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-l-${index}`}>Label (optional)</label><input id={`v-l-${index}`} className={inputClass} maxLength={30} placeholder="e.g. Family jar" value={variant.label ?? ''} onChange={(event) => setVariant(index, { label: event.target.value })} /></div>
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-p-${index}`}>Price ₹</label><input id={`v-p-${index}`} type="number" min={1} className={inputClass} value={variant.price} onChange={(event) => setVariant(index, { price: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.price`]} /></div>
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-m-${index}`}>MRP ₹</label><input id={`v-m-${index}`} type="number" min={1} className={inputClass} value={variant.original_price} onChange={(event) => setVariant(index, { original_price: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.original_price`]} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-s-${index}`}>SKU</label><input id={`v-s-${index}`} className={inputClass} maxLength={40} value={variant.sku ?? ''} onChange={(event) => setVariant(index, { sku: event.target.value })} /></div>
                {perVariant && <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-q-${index}`}>In stock</label><input id={`v-q-${index}`} type="number" min={0} className={inputClass} value={variant.stock_qty ?? 0} onChange={(event) => setVariant(index, { stock_qty: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.stock_qty`]} /></div>}
              </div>
              <div className="col-span-2 flex justify-end sm:col-span-1 sm:pt-5">
                <button type="button" aria-label="Move pack up" className={smallButton} disabled={index === 0} onClick={() => set('variants', move(variants, index, index - 1))}><ArrowUp size={15} /></button>
                <button type="button" aria-label="Move pack down" className={smallButton} disabled={index === variants.length - 1} onClick={() => set('variants', move(variants, index, index + 1))}><ArrowDown size={15} /></button>
                <button type="button" aria-label="Remove pack size" className={`${smallButton} hover:text-red-300`} onClick={() => set('variants', variants.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {variants.length < 12 && (
          <button type="button" onClick={() => set('variants', [...variants, { weight_grams: 0, price: 0, original_price: 0, ...(perVariant ? { stock_qty: 0 } : {}) }])} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-[2px] border border-dashed border-white/20 px-3 text-xs font-semibold text-white/70 hover:border-gold/50 hover:text-white">
            <Plus size={14} /> Add pack size
          </button>
        )}
        <p className="mt-3 text-xs text-white/40">The 200 g, 500 g and 1 kg sizes can also be switched off for every product in Store Settings.</p>
      </section>

      <section className={section} aria-labelledby="details">
        <h2 id="details" className="mb-1 text-lg font-semibold text-white">Product details</h2>
        <p className="mb-3 text-xs text-white/45">Shown on the product page: ingredients, shelf life, nutrition and other specifications.</p>
        <datalist id="attribute-suggestions">{ATTRIBUTE_SUGGESTIONS.map((label) => <option key={label} value={label} />)}</datalist>
        <div className="space-y-2">
          {attributes.map((item, index) => (
            <div key={index} className="grid gap-2 rounded-[2px] border border-white/10 bg-black/30 p-3 sm:grid-cols-[200px_1fr_auto]">
              <div><input aria-label={`Detail ${index + 1} label`} list="attribute-suggestions" className={inputClass} maxLength={40} placeholder="Ingredients" value={item.label} onChange={(event) => setAttribute(index, { label: event.target.value })} /><FieldError message={errors[`attributes.${index}.label`]} /></div>
              <div><textarea aria-label={`Detail ${index + 1} value`} rows={2} className={inputClass} maxLength={500} value={item.value} onChange={(event) => setAttribute(index, { value: event.target.value })} /><FieldError message={errors[`attributes.${index}.value`]} /></div>
              <div className="flex">
                <button type="button" aria-label="Move up" className={smallButton} disabled={index === 0} onClick={() => set('attributes', move(attributes, index, index - 1))}><ArrowUp size={15} /></button>
                <button type="button" aria-label="Remove detail" className={`${smallButton} hover:text-red-300`} onClick={() => set('attributes', attributes.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {attributes.length < 20 && (
          <button type="button" onClick={() => set('attributes', [...attributes, { label: '', value: '' }])} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-[2px] border border-dashed border-white/20 px-3 text-xs font-semibold text-white/70 hover:border-gold/50 hover:text-white">
            <Plus size={14} /> Add detail
          </button>
        )}
      </section>

      <section className={section} aria-labelledby="visibility">
        <h2 id="visibility" className="mb-3 text-lg font-semibold text-white">Visibility</h2>
        <label className="flex items-center gap-3 py-1 text-sm text-white/85">
          <input type="checkbox" className="h-5 w-5 accent-[#d9ba79]" checked={product.is_active} disabled={Boolean(product.archived_at)} onChange={(event) => set('is_active', event.target.checked)} /> Visible on the website
        </label>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <ScalarInput idPrefix="p" field={{ name: 'publish_at', label: 'Go live at (optional)', type: 'datetime' }} value={product.publish_at ?? ''} error={errors.publish_at} onChange={(value) => set('publish_at', (value as string) || null)} />
          <ScalarInput idPrefix="p" field={{ name: 'unpublish_at', label: 'Hide at (optional)', type: 'datetime' }} value={product.unpublish_at ?? ''} error={errors.unpublish_at} onChange={(value) => set('unpublish_at', (value as string) || null)} />
        </div>
        <p className="text-xs text-white/40">A visible product with a “go live” time stays hidden until then.</p>
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t border-white/10 bg-[#080705]/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-[2px] sm:border">
        <button type="button" onClick={() => void save()} disabled={busy !== null || !dirty} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] bg-gold px-5 text-xs font-bold uppercase tracking-wider text-black hover:bg-white disabled:opacity-50">
          {busy === 'save' && <Loader2 size={14} className="animate-spin" />} {dirty ? 'Save changes' : 'Saved'}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => void run('dup', async () => { const { id } = await adminDuplicateProduct(params.id); router.push(`/admin/products/${id}`) }, 'Copy created (hidden).', () => {})} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] border border-white/15 px-4 text-xs font-semibold uppercase tracking-wider text-white/75 hover:border-gold/50"><Copy size={14} /> Duplicate</button>
        <button type="button" disabled={busy !== null} onClick={() => { if (product.archived_at || window.confirm('Archive this product? It disappears from the website but stays in past orders.')) void run('archive', () => adminArchiveProduct(params.id, !product.archived_at), product.archived_at ? 'Restored (still hidden until you make it visible).' : 'Archived.') }} className="min-h-11 rounded-[2px] border border-white/15 px-4 text-xs font-semibold uppercase tracking-wider text-white/70 hover:text-white">{product.archived_at ? 'Unarchive' : 'Archive'}</button>
        <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Delete this product permanently? This only works if it was never ordered.')) void run('delete', () => adminDeleteProduct(params.id), 'Product deleted.', () => router.push('/admin/products')) }} className="min-h-11 rounded-[2px] border border-red-400/30 px-4 text-xs font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/10">Delete</button>
      </div>
    </div>
  )
}

function AddPhoto({ onAdd }: { onAdd: (url: string) => void }) {
  const [key, setKey] = useState(0)
  return (
    <div key={key} className="mt-2 rounded-[2px] border border-dashed border-white/15 px-2">
      <ScalarInput idPrefix="new-photo" field={{ name: 'new', label: 'Add a photo', type: 'image', folder: 'media' }} value="" onChange={(value) => { if (value) { onAdd(String(value)); setKey((current) => current + 1) } }} />
    </div>
  )
}
