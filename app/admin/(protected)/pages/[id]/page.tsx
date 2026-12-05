'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Eye, GripVertical, History, Loader2, Plus, RotateCcw, Send, Trash2, Upload } from 'lucide-react'
import {
  adminDeletePage,
  adminDiscardPageDraft,
  adminGetPage,
  adminPublishPage,
  adminRestorePageVersion,
  adminSavePageDraft,
  adminUnpublishPage,
  type PageDetail,
} from '@/lib/page-actions'
import { adminSetPreview } from '@/lib/config-actions'
import { BLOCK_TYPES, MAX_BLOCKS, blankBlock, type BlockType, type PageBlock } from '@/lib/page-blocks'
import type { ScalarField } from '@/lib/config-registry'
import { ScalarInput, inputClass } from '@/components/admin/ConfigFields'

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50'

function blockSummary(block: PageBlock) {
  const label = BLOCK_TYPES[block.type]?.label ?? block.type
  const text = block.text || block.label || block.title || block.alt || ''
  return text ? `${label}: ${String(text).slice(0, 60)}` : label
}

export default function PageEditor({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [page, setPage] = useState<PageDetail | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [blocks, setBlocks] = useState<PageBlock[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<number | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [newType, setNewType] = useState<BlockType>('heading')
  const [showHistory, setShowHistory] = useState(false)

  const load = useCallback(async () => {
    const detail = await adminGetPage(params.id)
    setPage(detail)
    setTitle(detail.title)
    setDescription(detail.description)
    setBlocks(detail.blocks)
    setErrors({})
  }, [params.id])

  useEffect(() => {
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not open this page. Please try again.'))
  }, [load])

  const content = { title, description, blocks }
  const dirty = page ? JSON.stringify(content) !== JSON.stringify({ title: page.title, description: page.description, blocks: page.blocks }) : false

  async function act(key: string, action: () => Promise<{ ok: boolean; errors?: Record<string, string>; message?: string } | void>, success: string, reload = true) {
    setBusy(key)
    try {
      const result = await action()
      if (result && !result.ok) {
        setErrors(result.errors ?? {})
        toast.error(result.message ?? 'Could not save. Please check the red messages.')
        return false
      }
      toast.success(success)
      if (reload) await load()
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
      return false
    } finally {
      setBusy(null)
    }
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return
    const next = [...blocks]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setBlocks(next)
    if (open === from) setOpen(to)
  }

  async function previewDraft() {
    const saved = await act('preview', () => adminSavePageDraft(params.id, content), 'Draft saved. Opening the preview?')
    if (!saved || !page) return
    await adminSetPreview(true)
    window.open(`/p/${page.slug}`, '_blank', 'noopener')
  }

  if (!page) return <p className="py-16 text-center text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/admin/pages" className="inline-flex min-h-11 items-center gap-2 text-base text-white/65 hover:text-white"><ArrowLeft size={15} /> Back to all pages</Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="royal-title truncate text-4xl sm:text-5xl">{page.title}</h1>
          <p className="mt-1 text-base text-white/55">
            <a href={`/p/${page.slug}`} target="_blank" rel="noopener noreferrer" className="hover:text-gold">www.qmsfoods.in/p/{page.slug} ↗</a>
          </p>
        </div>
        <span className="flex shrink-0 gap-2 text-sm">
          <span className={`rounded-full px-2.5 py-1 ${page.is_published ? 'bg-green-500/15 text-green-300' : 'bg-white/5 text-white/45'}`}>{page.is_published ? 'Live on the website' : 'Not on the website'}</span>
          {page.draft_status && <span className={`rounded-full px-2.5 py-1 ${page.draft_status === 'review' ? 'bg-gold/15 text-gold' : 'bg-blue-500/15 text-blue-300'}`}>{page.draft_status === 'review' ? `Needs approval${page.updated_by_email ? ` (from ${page.updated_by_email})` : ''}` : 'Draft saved'}</span>}
        </span>
      </div>

      <section className="space-y-3 rounded-xl border border-white/10 bg-dark p-5">
        <div>
          <label htmlFor="page-title" className="mb-1.5 block text-base font-medium text-white/90">Google title (shown on the browser tab and in Google)</label>
          <input id="page-title" maxLength={120} className={inputClass} aria-invalid={Boolean(errors.title)} value={title} onChange={(event) => setTitle(event.target.value)} />
          {errors.title && <p role="alert" className="mt-1 text-sm text-red-300">{errors.title}</p>}
        </div>
        <div>
          <label htmlFor="page-description" className="mb-1.5 block text-base font-medium text-white/90">Google description (optional)</label>
          <textarea id="page-description" rows={2} maxLength={300} className={inputClass} value={description} onChange={(event) => setDescription(event.target.value)} />
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <h2 className="mb-1 text-lg font-semibold text-white">What is on this page</h2>
        <p className="mb-3 text-base text-white/60">The page is built from small parts, one under the other. Tap a part to change it. Use the arrows to move it.</p>
        {blocks.length === 0 && <p className="mb-3 text-base text-white/55">Nothing here yet. Choose a part below and tap ?Add this part?. A heading is a good start.</p>}
        <ol className="space-y-2">
          {blocks.map((block, index) => {
            const hasError = Object.keys(errors).some((key) => key.startsWith(`${index}.`))
            return (
              <li
                key={index}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => { if (dragIndex !== null) move(dragIndex, index); setDragIndex(null) }}
                onDragEnd={() => setDragIndex(null)}
                className={`rounded-xl border bg-[#fbf8f2] ${hasError ? 'border-red-400/50' : dragIndex === index ? 'border-gold' : 'border-white/10'}`}
              >
                <div className="flex items-center gap-1 px-2 py-1">
                  <GripVertical size={16} className="shrink-0 cursor-grab text-white/30" aria-hidden="true" />
                  <button type="button" onClick={() => setOpen(open === index ? null : index)} aria-expanded={open === index} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-base text-white/85">
                    <span className="truncate">{blockSummary(block)}</span>
                    <ChevronDown size={14} className={`ml-auto shrink-0 text-white/40 transition-transform ${open === index ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Move this part up" disabled={index === 0} onClick={() => move(index, index - 1)} className="flex h-11 w-11 items-center justify-center text-white/55 hover:text-white disabled:opacity-25"><ArrowUp size={15} /></button>
                  <button type="button" aria-label="Move this part down" disabled={index === blocks.length - 1} onClick={() => move(index, index + 1)} className="flex h-11 w-11 items-center justify-center text-white/55 hover:text-white disabled:opacity-25"><ArrowDown size={15} /></button>
                  <button type="button" aria-label="Remove this part from the page" onClick={() => { setBlocks(blocks.filter((_, i) => i !== index)); setOpen(null) }} className="flex h-11 w-11 items-center justify-center text-white/55 hover:text-red-300"><Trash2 size={15} /></button>
                </div>
                {open === index && (
                  <div className="border-t border-white/5 px-3 pb-3">
                    {(BLOCK_TYPES[block.type].fields as readonly ScalarField[]).map((field) => (
                      <ScalarInput
                        key={field.name}
                        idPrefix={`block-${index}`}
                        field={field}
                        value={block[field.name]}
                        error={errors[`${index}.${field.name}`]}
                        onChange={(value) => setBlocks(blocks.map((item, i) => (i === index ? { ...item, [field.name]: value } : item)))}
                      />
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
        {blocks.length < MAX_BLOCKS && (
          <div className="mt-3 flex flex-wrap gap-2">
            <label htmlFor="new-block" className="sr-only">Which part to add</label>
            <select id="new-block" value={newType} onChange={(event) => setNewType(event.target.value as BlockType)} className="min-h-11 rounded-xl border border-[#cfc4b4] bg-white px-3 text-base text-[#1f1a14]">
              {(Object.keys(BLOCK_TYPES) as BlockType[]).map((type) => <option key={type} value={type}>{BLOCK_TYPES[type].label}</option>)}
            </select>
            <button type="button" onClick={() => { setBlocks([...blocks, blankBlock(newType)]); setOpen(blocks.length) }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-[#b8ab97] px-5 text-sm font-semibold text-white/70 hover:border-gold/50 hover:text-white">
              <Plus size={14} /> Add this part
            </button>
          </div>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        {page.canPublish ? (
          <button type="button" disabled={busy !== null || (!dirty && !page.draft_status && page.is_published)} onClick={() => void act('publish', () => adminPublishPage(params.id, content), 'Published. Customers can see this page now.')} className={`${button} bg-[#c4431c] text-base text-white hover:bg-[#9e3313]`}>
            {busy === 'publish' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {page.draft_status === 'review' && !dirty ? 'Approve and publish' : 'Publish'}
          </button>
        ) : (
          <button type="button" disabled={busy !== null} onClick={() => void act('review', () => adminSavePageDraft(params.id, content, true), 'Sent. Someone will check it before customers see it.')} className={`${button} bg-[#c4431c] text-base text-white hover:bg-[#9e3313]`}>
            {busy === 'review' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Ask for approval
          </button>
        )}
        <button type="button" disabled={busy !== null || !dirty} onClick={() => void act('draft', () => adminSavePageDraft(params.id, content), 'Draft saved. Customers cannot see it yet.')} className={`${button} border border-[#cfc4b4] text-white/80 hover:border-gold/50`}>Save draft</button>
        <button type="button" disabled={busy !== null} onClick={() => void previewDraft()} className={`${button} border border-[#cfc4b4] text-white/80 hover:border-gold/50`}><Eye size={14} /> Preview</button>
        {page.draft_status && (
          <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Throw away the changes that are not published? You cannot get them back.')) void act('discard', () => adminDiscardPageDraft(params.id), 'Draft thrown away.') }} className={`${button} border border-[#cfc4b4] text-white/70 hover:text-red-300`}>Throw away draft</button>
        )}
        <button type="button" onClick={() => setShowHistory((value) => !value)} className={`${button} border border-[#cfc4b4] text-white/70 hover:text-white`}><History size={14} /> Older versions ({page.versions.length})</button>
        {page.canPublish && page.is_published && (
          <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Take this page offline? Its address will show “not found”.')) void act('unpublish', () => adminUnpublishPage(params.id), 'Page hidden from customers.') }} className={`${button} border border-[#cfc4b4] text-white/70 hover:text-white`}>Hide from customers</button>
        )}
        {page.canPublish && (
          <button type="button" disabled={busy !== null} onClick={async () => { if (!window.confirm('Delete this page for good? The page and its older versions will be gone. You cannot undo this.')) return; const ok = await act('delete', () => adminDeletePage(params.id), 'Page deleted for good.', false); if (ok) router.push('/admin/pages') }} className={`${button} border border-red-400/40 text-red-300 hover:bg-red-500/10`}>Delete this page for good</button>
        )}
      </div>

      <p className="text-sm text-white/55">Save draft = saved, but customers cannot see it yet. Preview = look at it on the website first. Publish = customers see it now.</p>
      {showHistory && (
        <div className="rounded-xl border border-[#e4dccf] bg-[#fbf8f2]">
          {page.versions.length === 0 ? (
            <p className="p-4 text-base text-white/55">No older versions yet. They appear here after you publish.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {page.versions.map((version, index) => (
                <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-base">
                  <span className="text-white/75">
                    {new Date(version.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {version.created_by_email ?? 'someone'}
                    {version.note ? <span className="text-white/40"> · {version.note}</span> : null}
                    {index === 0 && page.is_published && <span className="ml-2 rounded-full bg-green-500/15 px-2 py-0.5 text-xs text-green-300">on the website now</span>}
                  </span>
                  {page.canPublish && index > 0 && (
                    <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Bring back this version? Customers will see it right away.')) void act(`restore-${version.id}`, () => adminRestorePageVersion(params.id, version.id), 'Older version is back. Customers can see it now.') }} className={`${button} border border-[#cfc4b4] text-white/70 hover:border-gold/50`}>
                      <RotateCcw size={13} /> Bring back this version
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
