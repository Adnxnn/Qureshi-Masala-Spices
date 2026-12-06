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
import AvailabilityToggle from '@/components/admin/AvailabilityToggle'
import { ScalarInput, inputClass } from '@/components/admin/ConfigFields'
import { adminGetProducts } from '@/lib/admin-actions'
import { COMBO_PACKS_LABEL, COMBO_SIZE, COMBO_TAG, COMBO_TYPE_LABEL, COMBO_WEIGHT, NAME_PICTURE_LABEL, isCombo } from '@/lib/combos'
import { AVAILABILITY_LABEL, OUT_OF_STOCK_VALUE } from '@/lib/stock'
import type { Category, Product, ProductAttribute, ProductVariant } from '@/types'

const BADGES = ['', 'Bestseller', 'New Arrival', 'Special Offer', 'Limited Edition', 'Popular', 'Chicken Special', 'Seafood Special', 'Value Combo']
const ATTRIBUTE_SUGGESTIONS = ['Ingredients', 'Net weight', 'Shelf life', 'Storage', 'Allergens', 'Nutrition (per 100 g)', 'Spice level', 'Country of origin', 'FSSAI licence no.']
const TYPES: Array<[Product['category'], string]> = [['chicken', 'Chicken'], ['seafood', 'Seafood'], ['vegetarian', 'Vegetarian'], ['spice', 'Spice mix / kitchen item']]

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
  const [allProducts, setAllProducts] = useState<Product[]>([])

  const load = useCallback(async () => {
    const [item, cats] = await Promise.all([adminGetProduct(params.id), adminListCategories()])
    setProduct(item)
    setSaved(JSON.stringify(item))
    setTagsText((item.tags ?? []).join(', '))
    setCategories(cats)
    setErrors({})
  }, [params.id])

  useEffect(() => {
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not open this product. Please try again.'))
  }, [load])

  useEffect(() => {
    adminGetProducts().then(setAllProducts).catch(() => setAllProducts([]))
  }, [])

  if (!product) return <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>

  const set = <K extends keyof Product>(key: K, value: Product[K]) => setProduct({ ...product, [key]: value })
  const perVariant = product.stock_mode === 'per_variant'
  const variants = product.variants ?? []
  const attributes = product.attributes ?? []
  const images = product.images ?? []
  const dirty = JSON.stringify({ ...product, tags: tagsText.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean) }) !== JSON.stringify({ ...JSON.parse(saved), tags: JSON.parse(saved).tags ?? [] })

  const setVariant = (index: number, patch: Partial<ProductVariant>) => set('variants', variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)))
  const setAttribute = (index: number, patch: Partial<ProductAttribute>) => set('attributes', attributes.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  // Combo Mania: the "combo" search word, and the optional name picture (stored as a hidden fact).
  const tagList = tagsText.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean)
  const isComboProduct = tagList.includes(COMBO_TAG)
  const setCombo = (on: boolean) => {
    setTagsText((on ? Array.from(new Set([...tagList, COMBO_TAG])) : tagList.filter((tag) => tag !== COMBO_TAG)).join(', '))
    if (on) setProduct({ ...product, stock_mode: 'shared', variants: variants.length ? variants : [{ weight_grams: COMBO_WEIGHT, label: '4 packs', price: 0, original_price: 0 }] })
  }
  const comboIndex = Math.max(0, variants.findIndex((variant) => variant.weight_grams === COMBO_WEIGHT))
  const comboVariant: ProductVariant | undefined = variants[comboIndex]
  const setComboPrice = (patch: Partial<ProductVariant>) => {
    if (comboVariant) setVariant(comboIndex, patch)
    else set('variants', [{ weight_grams: COMBO_WEIGHT, label: '4 packs', price: 0, original_price: 0, ...patch }])
  }
  const attrKey = (item: ProductAttribute, label: string) => item.label.trim().toLowerCase() === label.toLowerCase()
  const setHiddenFact = (label: string, value: string) => {
    const rest = attributes.filter((item) => !attrKey(item, label))
    set('attributes', value ? [...rest, { label, value }] : rest)
  }
  const comboPackSlugs = (attributes.find((item) => attrKey(item, COMBO_PACKS_LABEL))?.value ?? '').split(',').map((slug) => slug.trim()).filter(Boolean)
  const comboTypeValue = attributes.find((item) => attrKey(item, COMBO_TYPE_LABEL))?.value ?? ''
  const insideChoices = allProducts.filter((item) => !isCombo(item) && item.id !== product.id)
  const setPackSlot = (slot: number, slug: string) => {
    const next = Array.from({ length: COMBO_SIZE }, (_, i) => comboPackSlugs[i] ?? '')
    next[slot] = slug
    setHiddenFact(COMBO_PACKS_LABEL, next.filter(Boolean).join(', '))
  }
  const chosenProducts = comboPackSlugs.map((slug) => allProducts.find((item) => item.slug === slug))
  const hasAllChosen = comboPackSlugs.length > 0 && chosenProducts.every((item) => item && (item.variants ?? []).length > 0)
  const separateTotal = hasAllChosen ? chosenProducts.reduce((sum, item) => sum + Math.min(...(item!.variants ?? []).map((variant) => Number(variant.price) || 0)), 0) : 0
  const outOfStock = attributes.some((item) => attrKey(item, AVAILABILITY_LABEL) && item.value.trim().toLowerCase() === OUT_OF_STOCK_VALUE)
  const setOutOfStock = (value: boolean) => setHiddenFact(AVAILABILITY_LABEL, value ? OUT_OF_STOCK_VALUE : '')
  const isNamePicture = (item: ProductAttribute) => item.label.trim().toLowerCase() === NAME_PICTURE_LABEL.toLowerCase()
  const namePictureValue = attributes.find(isNamePicture)?.value ?? ''
  const setNamePicture = (url: string) => {
    const rest = attributes.filter((item) => !isNamePicture(item))
    set('attributes', url ? [...rest, { label: NAME_PICTURE_LABEL, value: url }] : rest)
  }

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
      toast.success(result.data.is_active ? 'Saved! Your website is updated.' : 'Saved!')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save. Please try again.')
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
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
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
      <Link href="/admin/products" className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={15} /> Back to all products</Link>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="royal-title truncate text-4xl sm:text-5xl">{product.name || 'New product (no name yet)'}</h1>
          {product.archived_at && <p className="mt-1 text-sm text-amber-300">This product is hidden forever. Old orders still show it.</p>}
        </div>
        {product.is_active && !product.archived_at && <a href={`/product/${product.slug}`} target="_blank" rel="noopener noreferrer" className="text-sm text-gold hover:underline">See it on the website ↗</a>}
      </div>

      <section className={section} aria-labelledby="basics">
        <h2 id="basics" className="mb-3 text-lg font-semibold text-white">Main details</h2>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="text-sm text-white/90">Availability</span>
          <AvailabilityToggle name={product.name || 'this product'} outOfStock={outOfStock} onChange={setOutOfStock} />
          <span className="text-xs text-white/45">Out of stock puts a banner on the pictures and stops buying. Stock numbers are kept.</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="p-name" className="mb-1.5 block text-sm text-white/90">Product name</label>
            <input id="p-name" className={inputClass} maxLength={120} value={product.name} aria-invalid={Boolean(errors.name)} onChange={(event) => set('name', event.target.value)} />
            <FieldError message={errors.name} />
          </div>
          <div>
            <label htmlFor="p-slug" className="mb-1.5 block text-sm text-white/90">Web address (leave as is if unsure)</label>
            <div className="flex items-center rounded-[2px] border border-white/10 bg-black pl-3 text-sm text-white/40">/product/<input id="p-slug" className="min-h-11 w-full bg-transparent px-1 text-white focus:outline-none" maxLength={80} value={product.slug} onChange={(event) => set('slug', event.target.value)} /></div>
            <FieldError message={errors.slug} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p-short" className="mb-1.5 block text-sm text-white/90">Short description (shown on the product card)</label>
            <input id="p-short" className={inputClass} maxLength={300} value={product.short_description ?? ''} onChange={(event) => set('short_description', event.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p-desc" className="mb-1.5 block text-sm text-white/90">Full description (shown on the product page)</label>
            <textarea id="p-desc" rows={4} className={inputClass} maxLength={4000} value={product.description ?? ''} onChange={(event) => set('description', event.target.value)} />
          </div>
          <div>
            <label htmlFor="p-type" className="mb-1.5 block text-sm text-white/90">What kind of product is it?</label>
            <select id="p-type" className={inputClass} value={product.category} onChange={(event) => set('category', event.target.value as Product['category'])}>
              {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="p-tags" className="mb-1.5 block text-sm text-white/90">Search words (put a comma between them)</label>
            <input id="p-tags" className={inputClass} value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="chicken, grill, smoky" />
          </div>
          <div>
            <label htmlFor="p-badge" className="mb-1.5 block text-sm text-white/90">Small label on the card (e.g. New)</label>
            <div className="flex gap-2">
              <select aria-label="Pick a small label" className={inputClass} value={BADGES.includes(product.badge ?? '') ? product.badge ?? '' : 'custom'} onChange={(event) => set('badge', event.target.value === 'custom' ? 'Custom' : event.target.value || null)}>
                {BADGES.map((badge) => <option key={badge} value={badge}>{badge || 'No label'}</option>)}
                <option value="custom">Write my own…</option>
              </select>
              {!BADGES.includes(product.badge ?? '') && <input id="p-badge" className={inputClass} maxLength={30} value={product.badge ?? ''} onChange={(event) => set('badge', event.target.value)} />}
            </div>
          </div>
          <label className="flex items-center gap-3 self-end py-2 text-sm text-white/85">
            <input type="checkbox" className="h-5 w-5 accent-[#c4431c]" checked={product.is_bestseller === true} onChange={(event) => set('is_bestseller', event.target.checked)} /> {isComboProduct ? 'Featured combo (shown first)' : 'Best seller (shows in the best seller list on the homepage)'}
          </label>
        </div>
      </section>

      <section className={section} aria-labelledby="cats">
        <h2 id="cats" className="mb-1 text-lg font-semibold text-white">Categories</h2>
        <p className="mb-3 text-xs text-white/45">Tick where this product should show in the shop. <Link href="/admin/categories" className="text-gold hover:underline">Edit categories</Link></p>
        {ordered.length === 0 ? <p className="text-sm text-white/40">You have no categories yet.</p> : (
          <div className="grid gap-1 sm:grid-cols-2">
            {ordered.map((category) => (
              <label key={category.id} className="flex items-center gap-3 py-1.5 text-sm text-white/85" style={{ paddingLeft: category.depth * 20 }}>
                <input type="checkbox" className="h-5 w-5 accent-[#c4431c]" checked={(product.category_ids ?? []).includes(category.id)} onChange={(event) => set('category_ids', event.target.checked ? [...(product.category_ids ?? []), category.id] : (product.category_ids ?? []).filter((id) => id !== category.id))} />
                {category.name}{!category.is_active && <span className="text-xs text-white/35">(hidden)</span>}
              </label>
            ))}
          </div>
        )}
      </section>

      <section className={section} aria-labelledby="media">
        <h2 id="media" className="mb-3 text-lg font-semibold text-white">Pictures and video</h2>
        <ScalarInput idPrefix="p" field={{ name: 'image_url', label: 'Main picture', type: 'image', folder: 'media' }} value={product.image_url} error={errors.image_url} onChange={(value) => set('image_url', String(value ?? ''))} />
        <div className="mt-4 rounded-xl border border-[#ecd29f] bg-[#fff8e8] p-4">
          <label className="flex items-start gap-3 text-[15px] font-semibold text-[#1f1a14]">
            <input type="checkbox" className="mt-1" checked={isComboProduct} onChange={(event) => setCombo(event.target.checked)} />
            <span>This is a combo (shows in “Combo Mania”)<span className="mt-0.5 block text-sm font-normal text-[#6b5c4d]">The main picture is shown whole, at its own shape, and the card is wider.</span></span>
          </label>
          {isComboProduct && (
            <div className="mt-3">
              <ScalarInput idPrefix="p-name-picture" field={{ name: 'name_picture', label: 'Name picture (optional): fancy title artwork shown instead of the plain name', type: 'image', folder: 'media' }} value={namePictureValue} onChange={(value) => setNamePicture(String(value ?? ''))} />
            </div>
          )}

          {isComboProduct && (
            <div className="mt-4 space-y-4 rounded-lg border border-[#ecd29f] bg-white p-4">
              <h3 className="text-base font-semibold text-[#1f1a14]">Combo price and packs</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="combo-price" className="mb-1 block text-sm font-semibold text-[#1f1a14]">Combo price ₹</label>
                  <input id="combo-price" type="number" min={1} className={inputClass} value={comboVariant?.price ?? ''} onChange={(event) => setComboPrice({ price: Number(event.target.value) })} />
                  {errors['variants.0.price'] && <p role="alert" className="mt-1 text-xs text-red-700">{errors['variants.0.price']}</p>}
                  {errors.variants && <p role="alert" className="mt-1 text-xs text-red-700">{errors.variants}</p>}
                </div>
                <div>
                  <label htmlFor="combo-mrp" className="mb-1 block text-sm font-semibold text-[#1f1a14]">MRP ₹ (optional, price before discount)</label>
                  <input id="combo-mrp" type="number" min={1} className={inputClass} value={comboVariant?.original_price ?? ''} onChange={(event) => setComboPrice({ original_price: Number(event.target.value) })} />
                  {errors['variants.0.original_price'] && <p role="alert" className="mt-1 text-xs text-red-700">{errors['variants.0.original_price']}</p>}
                </div>
              </div>
              <p className="mt-1 text-xs text-[#6b5c4d]">Customers pay this price for all 4 packs. Leave MRP the same as the price if you don't want to show a discount.</p>
              <div className="max-w-xs">
                <label htmlFor="combo-stock" className="mb-1 block text-sm font-semibold text-[#1f1a14]">How many combo boxes can you sell?</label>
                {perVariant ? (
                  <button type="button" className="text-sm font-semibold text-[#c4431c] underline" onClick={() => set('stock_mode', 'shared')}>Count one stock for the whole combo</button>
                ) : (
                  <input id="combo-stock" type="number" min={0} className={inputClass} value={product.stock_qty} onChange={(event) => set('stock_qty', Number(event.target.value))} />
                )}
                <p className="mt-1 text-xs text-[#6b5c4d]">It also stops automatically when any of the 4 packs runs out.</p>
                {errors.stock_qty && <p role="alert" className="mt-1 text-xs text-red-700">{errors.stock_qty}</p>}
              </div>
              <div>
                <p className="mb-1 text-sm font-semibold text-[#1f1a14]">Products inside (pick 4)</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Array.from({ length: COMBO_SIZE }, (_, slot) => {
                    const value = comboPackSlugs[slot] ?? ''
                    return (
                      <select key={slot} aria-label={`Product inside ${slot + 1}`} className={inputClass} value={value} onChange={(event) => setPackSlot(slot, event.target.value)}>
                        <option value="">Choose a product</option>
                        {value && !insideChoices.some((item) => item.slug === value) && <option value={value}>{value} (not found)</option>}
                        {insideChoices.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}
                      </select>
                    )
                  })}
                </div>
                {errors.combo_packs && <p role="alert" className="mt-1 text-xs text-red-700">{errors.combo_packs}</p>}
                {hasAllChosen && <p className="mt-1 text-xs text-[#6b5c4d]">Sold one by one, the smallest packs of these cost ₹{separateTotal} in total.</p>}
              </div>
              <div className="max-w-sm">
                <label htmlFor="combo-type" className="mb-1 block text-sm font-semibold text-[#1f1a14]">Combo type (small heading on the card)</label>
                <input id="combo-type" className={inputClass} maxLength={40} placeholder="Chicken Special" value={comboTypeValue} onChange={(event) => setHiddenFact(COMBO_TYPE_LABEL, event.target.value)} />
              </div>
            </div>
          )}
        </div>
        <p className="mb-1 mt-3 text-sm text-white/90">More pictures (optional)</p>
        <ol className="space-y-2">
          {images.map((src, index) => (
            <li key={`${src}-${index}`} className="flex items-center gap-2 rounded-[2px] border border-white/10 bg-black/30 px-2">
              <div className="flex-1"><ScalarInput idPrefix={`g-${index}`} field={{ name: 'img', label: `Picture ${index + 2}`, type: 'image', folder: 'media' }} value={src} onChange={(value) => set('images', value ? images.map((item, i) => (i === index ? String(value) : item)) : images.filter((_, i) => i !== index))} /></div>
              <button type="button" aria-label="Move picture up" className={smallButton} disabled={index === 0} onClick={() => set('images', move(images, index, index - 1))}><ArrowUp size={15} /></button>
              <button type="button" aria-label="Move picture down" className={smallButton} disabled={index === images.length - 1} onClick={() => set('images', move(images, index, index + 1))}><ArrowDown size={15} /></button>
            </li>
          ))}
        </ol>
        {images.length < 10 && <AddPhoto onAdd={(url) => set('images', [...images, url])} />}
        <div className="mt-4">
          <label htmlFor="p-video" className="mb-1.5 block text-sm text-white/90">Video link (optional, from YouTube)</label>
          <input id="p-video" className={inputClass} placeholder="Paste a YouTube link here" value={product.video_url ?? ''} onChange={(event) => set('video_url', event.target.value)} />
          <FieldError message={errors.video_url} />
        </div>
      </section>

      {!isComboProduct && (
      <section className={section} aria-labelledby="packs">
        <h2 id="packs" className="mb-3 text-lg font-semibold text-white">Sizes, prices and stock</h2>
        <fieldset className="mb-4">
          <legend className="mb-2 text-sm text-white/90">How do you want to count stock?</legend>
          <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
            <label className="flex items-center gap-2 text-sm text-white/80"><input type="radio" name="stock-mode" className="accent-[#c4431c]" checked={!perVariant} onChange={() => set('stock_mode', 'shared')} /> One stock for all sizes</label>
            <label className="flex items-center gap-2 text-sm text-white/80"><input type="radio" name="stock-mode" className="accent-[#c4431c]" checked={perVariant} onChange={() => set('stock_mode', 'per_variant')} /> Separate stock for each size</label>
          </div>
        </fieldset>
        {!perVariant && (
          <div className="mb-4 max-w-xs">
            <label htmlFor="p-stock" className="mb-1.5 block text-sm text-white/90">How many packs are in stock?</label>
            <input id="p-stock" type="number" min={0} className={inputClass} value={product.stock_qty} onChange={(event) => set('stock_qty', Number(event.target.value))} />
            <FieldError message={errors.stock_qty} />
          </div>
        )}
        <FieldError message={errors.variants} />
        <div className="space-y-2">
          {variants.map((variant, index) => (
            <div key={index} className="grid grid-cols-2 gap-2 rounded-[2px] border border-white/10 bg-black/30 p-3 sm:grid-cols-[90px_1fr_90px_90px_1fr_auto] sm:items-start">
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-w-${index}`}>Weight in grams</label><input id={`v-w-${index}`} type="number" min={1} className={inputClass} value={variant.weight_grams} onChange={(event) => setVariant(index, { weight_grams: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.weight_grams`]} /></div>
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-l-${index}`}>Name (optional)</label><input id={`v-l-${index}`} className={inputClass} maxLength={30} placeholder="e.g. Family pack" value={variant.label ?? ''} onChange={(event) => setVariant(index, { label: event.target.value })} /></div>
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-p-${index}`}>Selling price ₹</label><input id={`v-p-${index}`} type="number" min={1} className={inputClass} value={variant.price} onChange={(event) => setVariant(index, { price: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.price`]} /></div>
              <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-m-${index}`}>MRP (price before discount) ₹</label><input id={`v-m-${index}`} type="number" min={1} className={inputClass} value={variant.original_price} onChange={(event) => setVariant(index, { original_price: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.original_price`]} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-s-${index}`}>Product code (optional)</label><input id={`v-s-${index}`} className={inputClass} maxLength={40} value={variant.sku ?? ''} onChange={(event) => setVariant(index, { sku: event.target.value })} /></div>
                {perVariant && <div><label className="mb-1 block text-[11px] text-white/50" htmlFor={`v-q-${index}`}>How many in stock</label><input id={`v-q-${index}`} type="number" min={0} className={inputClass} value={variant.stock_qty ?? 0} onChange={(event) => setVariant(index, { stock_qty: Number(event.target.value) })} /><FieldError message={errors[`variants.${index}.stock_qty`]} /></div>}
              </div>
              <div className="col-span-2 flex justify-end sm:col-span-1 sm:pt-5">
                <button type="button" aria-label="Move size up" className={smallButton} disabled={index === 0} onClick={() => set('variants', move(variants, index, index - 1))}><ArrowUp size={15} /></button>
                <button type="button" aria-label="Move size down" className={smallButton} disabled={index === variants.length - 1} onClick={() => set('variants', move(variants, index, index + 1))}><ArrowDown size={15} /></button>
                <button type="button" aria-label="Remove this size" className={`${smallButton} hover:text-red-300`} onClick={() => set('variants', variants.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {variants.length < 12 && (
          <button type="button" onClick={() => set('variants', [...variants, { weight_grams: 0, price: 0, original_price: 0, ...(perVariant ? { stock_qty: 0 } : {}) }])} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-[2px] border border-dashed border-white/20 px-3 text-xs font-semibold text-white/70 hover:border-gold/50 hover:text-white">
            <Plus size={14} /> Add another size
          </button>
        )}
        <p className="mt-3 text-xs text-white/40">You can also turn off the 200 g, 500 g and 1 kg sizes for all products in Shop controls.</p>
      </section>
      )}

      <section className={section} aria-labelledby="details">
        <h2 id="details" className="mb-1 text-lg font-semibold text-white">More facts about this product</h2>
        <p className="mb-3 text-xs text-white/45">Shown on the product page. For example: what is inside, how long it lasts, and how to store it.</p>
        <datalist id="attribute-suggestions">{ATTRIBUTE_SUGGESTIONS.map((label) => <option key={label} value={label} />)}</datalist>
        <div className="space-y-2">
          {attributes.map((item, index) => [NAME_PICTURE_LABEL, COMBO_PACKS_LABEL, COMBO_TYPE_LABEL, AVAILABILITY_LABEL].some((label) => attrKey(item, label)) ? null : (
            <div key={index} className="grid gap-2 rounded-[2px] border border-white/10 bg-black/30 p-3 sm:grid-cols-[200px_1fr_auto]">
              <div><input aria-label={`Fact ${index + 1} title`} list="attribute-suggestions" className={inputClass} maxLength={40} placeholder="Ingredients" value={item.label} onChange={(event) => setAttribute(index, { label: event.target.value })} /><FieldError message={errors[`attributes.${index}.label`]} /></div>
              <div><textarea aria-label={`Fact ${index + 1} text`} rows={2} className={inputClass} maxLength={500} value={item.value} onChange={(event) => setAttribute(index, { value: event.target.value })} /><FieldError message={errors[`attributes.${index}.value`]} /></div>
              <div className="flex">
                <button type="button" aria-label="Move up" className={smallButton} disabled={index === 0} onClick={() => set('attributes', move(attributes, index, index - 1))}><ArrowUp size={15} /></button>
                <button type="button" aria-label="Remove this fact" className={`${smallButton} hover:text-red-300`} onClick={() => set('attributes', attributes.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {attributes.length < 20 && (
          <button type="button" onClick={() => set('attributes', [...attributes, { label: '', value: '' }])} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-[2px] border border-dashed border-white/20 px-3 text-xs font-semibold text-white/70 hover:border-gold/50 hover:text-white">
            <Plus size={14} /> Add another fact
          </button>
        )}
      </section>

      <section className={section} aria-labelledby="visibility">
        <h2 id="visibility" className="mb-3 text-lg font-semibold text-white">Show or hide on website</h2>
        <label className="flex items-center gap-3 py-1 text-sm text-white/85">
          <input type="checkbox" className="h-5 w-5 accent-[#c4431c]" checked={product.is_active} disabled={Boolean(product.archived_at)} onChange={(event) => set('is_active', event.target.checked)} /> Show this product on the website
        </label>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <ScalarInput idPrefix="p" field={{ name: 'publish_at', label: 'Start showing on this date (optional)', type: 'datetime' }} value={product.publish_at ?? ''} error={errors.publish_at} onChange={(value) => set('publish_at', (value as string) || null)} />
          <ScalarInput idPrefix="p" field={{ name: 'unpublish_at', label: 'Stop showing on this date (optional)', type: 'datetime' }} value={product.unpublish_at ?? ''} error={errors.unpublish_at} onChange={(value) => set('unpublish_at', (value as string) || null)} />
        </div>
        <p className="text-xs text-white/40">If you pick a start date, the product stays hidden until that day.</p>
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t border-white/10 bg-[#f5f1ea]/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-[2px] sm:border">
        <button type="button" onClick={() => void save()} disabled={busy !== null || !dirty} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gold px-6 text-base font-semibold text-black hover:bg-white disabled:opacity-50">
          {busy === 'save' && <Loader2 size={14} className="animate-spin" />} {dirty ? 'Save changes' : 'All saved'}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => void run('dup', async () => { const { id } = await adminDuplicateProduct(params.id); router.push(`/admin/products/${id}`) }, 'Copy made. It is hidden until you show it.', () => {})} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/75 hover:border-gold/50"><Copy size={14} /> Make a copy</button>
        <button type="button" disabled={busy !== null} onClick={() => { if (product.archived_at || window.confirm('Hide this product forever? It will disappear from the website, but old orders will still show it.')) void run('archive', () => adminArchiveProduct(params.id, !product.archived_at), product.archived_at ? 'Brought back. It stays hidden until you show it.' : 'Product hidden forever.') }} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/70 hover:text-white">{product.archived_at ? 'Bring this product back' : 'Hide forever (keeps old orders)'}</button>
        <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Delete this product for good? This only works if nobody has ordered it yet.')) void run('delete', () => adminDeleteProduct(params.id), 'Product deleted.', () => router.push('/admin/products')) }} className="min-h-11 rounded-xl border border-red-400/30 px-4 text-sm font-semibold text-red-300 hover:bg-red-500/10">Delete this product</button>
      </div>
    </div>
  )
}

function AddPhoto({ onAdd }: { onAdd: (url: string) => void }) {
  const [key, setKey] = useState(0)
  return (
    <div key={key} className="mt-2 rounded-[2px] border border-dashed border-white/15 px-2">
      <ScalarInput idPrefix="new-photo" field={{ name: 'new', label: 'Add another picture', type: 'image', folder: 'media' }} value="" onChange={(value) => { if (value) { onAdd(String(value)); setKey((current) => current + 1) } }} />
    </div>
  )
}
