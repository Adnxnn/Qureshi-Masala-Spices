'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { ArrowLeft, Loader2, Plus } from 'lucide-react'
import { adminDeleteCategory, adminListCategories, adminSaveCategory } from '@/lib/product-actions'
import { slugify } from '@/lib/page-blocks'
import { ScalarInput, inputClass } from '@/components/admin/ConfigFields'
import type { Category } from '@/types'

type Row = Category & { product_count: number }
const blank: Partial<Category> = { name: '', slug: '', parent_id: null, description: '', image_url: '', sort_order: 0, is_active: true }

export default function CategoriesPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [editing, setEditing] = useState<Partial<Category> | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => setRows(await adminListCategories()), [])
  useEffect(() => {
    load().catch((error) => { toast.error(error instanceof Error ? error.message : 'Could not load categories.'); setRows([]) })
  }, [load])

  async function save() {
    if (!editing) return
    setBusy(true)
    try {
      const result = await adminSaveCategory(editing)
      if ('errors' in result) { setErrors(result.errors); toast.error(result.message); return }
      toast.success('Category saved.')
      setEditing(null)
      setErrors({})
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(row: Row) {
    if (!window.confirm(`Delete "${row.name}"? It will be removed from ${row.product_count} product${row.product_count === 1 ? '' : 's'}. Subcategories move to the top level.`)) return
    try {
      await adminDeleteCategory(row.id)
      toast.success('Category deleted.')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete.')
    }
  }

  const ordered: Array<Row & { depth: number }> = []
  const walk = (parentId: string | null, depth: number) => {
    for (const row of (rows ?? []).filter((item) => (item.parent_id ?? null) === parentId)) {
      ordered.push({ ...row, depth })
      if (depth < 5) walk(row.id, depth + 1)
    }
  }
  walk(null, 0)

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/admin/products" className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={15} /> Products</Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title text-5xl sm:text-6xl">Categories</h1>
          <p className="mt-2 text-sm text-white/50">The filters on the shop page. Add subcategories by choosing a parent.</p>
        </div>
        <button type="button" onClick={() => { setEditing({ ...blank }); setErrors({}) }} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black hover:bg-white"><Plus size={14} /> Add category</button>
      </div>

      {editing && (
        <section className="space-y-3 rounded-[2px] border border-gold/30 bg-gold/5 p-5">
          <h2 className="text-lg font-semibold text-white">{editing.id ? 'Edit category' : 'New category'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="c-name" className="mb-1.5 block text-sm text-white/90">Name</label>
              <input id="c-name" className={inputClass} maxLength={60} value={editing.name ?? ''} onChange={(event) => setEditing({ ...editing, name: event.target.value, slug: editing.id ? editing.slug : slugify(event.target.value) })} />
              {errors.name && <p role="alert" className="mt-1 text-xs text-red-300">{errors.name}</p>}
            </div>
            <div>
              <label htmlFor="c-slug" className="mb-1.5 block text-sm text-white/90">Address (/shop?category=…)</label>
              <input id="c-slug" className={inputClass} maxLength={60} value={editing.slug ?? ''} onChange={(event) => setEditing({ ...editing, slug: slugify(event.target.value) })} />
              {errors.slug && <p role="alert" className="mt-1 text-xs text-red-300">{errors.slug}</p>}
            </div>
            <div>
              <label htmlFor="c-parent" className="mb-1.5 block text-sm text-white/90">Inside (parent)</label>
              <select id="c-parent" className={inputClass} value={editing.parent_id ?? ''} onChange={(event) => setEditing({ ...editing, parent_id: event.target.value || null })}>
                <option value="">Top level</option>
                {(rows ?? []).filter((row) => row.id !== editing.id).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
              {errors.parent_id && <p role="alert" className="mt-1 text-xs text-red-300">{errors.parent_id}</p>}
            </div>
            <div>
              <label htmlFor="c-order" className="mb-1.5 block text-sm text-white/90">Order (lower shows first)</label>
              <input id="c-order" type="number" className={inputClass} value={editing.sort_order ?? 0} onChange={(event) => setEditing({ ...editing, sort_order: Number(event.target.value) })} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="c-desc" className="mb-1.5 block text-sm text-white/90">Description (optional)</label>
              <input id="c-desc" className={inputClass} maxLength={300} value={editing.description ?? ''} onChange={(event) => setEditing({ ...editing, description: event.target.value })} />
            </div>
          </div>
          <ScalarInput idPrefix="c" field={{ name: 'image_url', label: 'Image (optional)', type: 'image', folder: 'media' }} value={editing.image_url ?? ''} error={errors.image_url} onChange={(value) => setEditing({ ...editing, image_url: String(value ?? '') })} />
          <label className="flex items-center gap-3 text-sm text-white/85"><input type="checkbox" className="h-5 w-5 accent-[#d9ba79]" checked={editing.is_active !== false} onChange={(event) => setEditing({ ...editing, is_active: event.target.checked })} /> Show in the shop</label>
          <div className="flex gap-2">
            <button type="button" onClick={() => void save()} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-[2px] bg-gold px-5 text-xs font-bold uppercase tracking-wider text-black hover:bg-white disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin" />} Save</button>
            <button type="button" onClick={() => setEditing(null)} className="min-h-11 rounded-[2px] border border-white/15 px-4 text-xs font-semibold uppercase tracking-wider text-white/70">Cancel</button>
          </div>
        </section>
      )}

      <section className="rounded-[2px] border border-white/10 bg-dark">
        {!rows ? <p className="p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p> : ordered.length === 0 ? <p className="p-8 text-center text-sm text-white/40">No categories yet.</p> : (
          <ul className="divide-y divide-white/5">
            {ordered.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-3" style={{ paddingLeft: 12 + row.depth * 24 }}>
                <span className="min-w-0">
                  <span className="text-sm text-white">{row.depth > 0 && '↳ '}{row.name}</span>
                  <span className="ml-2 text-xs text-white/40">/{row.slug} · {row.product_count} product{row.product_count === 1 ? '' : 's'}{!row.is_active && ' · hidden'}</span>
                </span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => { setEditing(row); setErrors({}) }} className="min-h-9 rounded-[2px] border border-white/15 px-3 text-xs text-white/80 hover:border-gold/50">Edit</button>
                  <button type="button" onClick={() => void remove(row)} className="min-h-9 rounded-[2px] border border-red-400/30 px-3 text-xs text-red-300 hover:bg-red-500/10">Delete</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
