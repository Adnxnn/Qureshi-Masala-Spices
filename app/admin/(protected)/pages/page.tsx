'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Loader2, Plus } from 'lucide-react'
import { adminCreatePage, adminListPages, type PageSummary } from '@/lib/page-actions'
import { slugify } from '@/lib/page-blocks'
import { inputClass } from '@/components/admin/ConfigFields'

export default function AdminPagesPage() {
  const router = useRouter()
  const [pages, setPages] = useState<PageSummary[] | null>(null)
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    adminListPages().then(setPages).catch((error) => { toast.error(error instanceof Error ? error.message : 'Could not open your pages. Please try again.'); setPages([]) })
  }, [])

  async function create(event: React.FormEvent) {
    event.preventDefault()
    setCreating(true)
    try {
      const { id } = await adminCreatePage(title, slug)
      router.push(`/admin/pages/${id}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not make the page. Please try again.')
      setCreating(false)
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="royal-title">Extra pages</h1>
        <p className="mt-2 text-base text-white/60">Make extra pages for offers or information. Each page is built from small parts. A page shows at www.qmsfoods.in/p/ and then its web address.</p>
      </div>

      <form onSubmit={create} className="grid gap-3 rounded-xl border border-[#e4dccf] bg-[#fff8e8] p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="page-title" className="mb-1.5 block text-base font-medium text-white/90">Page name</label>
          <input id="page-title" required maxLength={120} className={inputClass} placeholder="For example: Diwali offers" value={title} onChange={(event) => { setTitle(event.target.value); if (!slugTouched) setSlug(slugify(event.target.value)) }} />
        </div>
        <div>
          <label htmlFor="page-slug" className="mb-1.5 block text-base font-medium text-white/90">Web address</label>
          <div className="flex items-center rounded-xl border border-[#cfc4b4] bg-white pl-3 text-base text-white/50">
            /p/<input id="page-slug" required maxLength={60} className="min-h-11 w-full bg-transparent px-1 text-[#1f1a14] focus:outline-none" value={slug} onChange={(event) => { setSlugTouched(true); setSlug(slugify(event.target.value)) }} />
          </div>
        </div>
        <button type="submit" disabled={creating || !title.trim() || !slug} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black hover:bg-white disabled:opacity-50">
          {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Make this page
        </button>
      </form>

      <section className="rounded-xl border border-white/10 bg-dark">
        {!pages ? (
          <p className="p-5 text-base text-white/55"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
        ) : pages.length === 0 ? (
          <p className="p-8 text-center text-base text-white/55">You have no pages yet. Type a name above and tap ?Make this page?.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {pages.map((page) => (
              <li key={page.id}>
                <Link href={`/admin/pages/${page.id}`} className="flex flex-col gap-1 p-4 hover:bg-white/5 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="block text-base font-medium text-white">{page.title}</span>
                    <span className="block text-sm text-white/55">/p/{page.slug}</span>
                  </span>
                  <span className="flex gap-2 text-sm">
                    <span className={`rounded-full px-2.5 py-1 ${page.is_published ? 'bg-green-500/15 text-green-300' : 'bg-white/5 text-white/45'}`}>{page.is_published ? 'Live on the website' : 'Not on the website'}</span>
                    {page.has_draft && <span className={`rounded-full px-2.5 py-1 ${page.draft_status === 'review' ? 'bg-gold/15 text-gold' : 'bg-blue-500/15 text-blue-300'}`}>{page.draft_status === 'review' ? 'Needs approval' : 'Draft saved'}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
