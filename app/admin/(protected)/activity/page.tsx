'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2 } from 'lucide-react'
import { adminGetActivity, type ActivityRow } from '@/lib/team-actions'

const TYPES = [
  ['', 'Everything'],
  ['order', 'Orders'],
  ['product', 'Products'],
  ['recipe', 'Recipes'],
  ['promotion', 'Offers'],
  ['promo_code', 'Promo codes (old)'],
  ['category', 'Categories'],
  ['page', 'Pages'],
  ['return', 'Returns'],
  ['store_settings', 'Store settings'],
  ['site_config', 'Site settings'],
  ['deal', 'Deal of the day'],
  ['review', 'Reviews'],
  ['process_steps', 'How we make it'],
  ['team', 'Team'],
] as const

function Changes({ before, after }: { before: unknown; after: unknown }) {
  if (before === null && after === null) return null
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer text-white/45 hover:text-white/70">Show details</summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {before !== null && before !== undefined && <pre className="overflow-x-auto rounded bg-black/40 p-2 text-white/55">Before:{'\n'}{JSON.stringify(before, null, 2)}</pre>}
        {after !== null && after !== undefined && <pre className="overflow-x-auto rounded bg-black/40 p-2 text-white/75">After:{'\n'}{JSON.stringify(after, null, 2)}</pre>}
      </div>
    </details>
  )
}

export default function ActivityPage() {
  const [rows, setRows] = useState<ActivityRow[] | null>(null)
  const [type, setType] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const [done, setDone] = useState(false)

  const load = useCallback(async (entityType: string) => {
    setRows(null)
    const data = await adminGetActivity({ entityType: entityType || undefined })
    setRows(data)
    setDone(data.length < 50)
  }, [])

  useEffect(() => {
    load(type).catch((error) => toast.error(error instanceof Error ? error.message : 'Could not load activity.'))
  }, [load, type])

  async function loadMore() {
    if (!rows?.length) return
    setLoadingMore(true)
    try {
      const more = await adminGetActivity({ entityType: type || undefined, before: rows[rows.length - 1].id })
      setRows([...rows, ...more])
      setDone(more.length < 50)
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">Audit</p>
          <h1 className="royal-title text-5xl sm:text-6xl">Activity Log</h1>
          <p className="mt-2 text-sm text-white/50">Every change made in the admin panel: who, what and when.</p>
        </div>
        <label className="text-xs text-white/50">
          <span className="sr-only">Filter</span>
          <select value={type} onChange={(event) => setType(event.target.value)} className="min-h-11 rounded-[2px] border border-white/10 bg-black px-3 text-sm text-white">
            {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      <section className="rounded-[2px] border border-white/10 bg-dark">
        {!rows ? (
          <p className="p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-white/40">Nothing recorded yet. Changes appear here from now on.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {rows.map((row) => (
              <li key={row.id} className="p-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <p className="text-sm text-white/90">{row.summary}</p>
                  <time className="shrink-0 text-xs text-white/40" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                </div>
                <p className="mt-1 text-xs text-white/45">{row.actor_email ?? 'Unknown'}{row.actor_role ? ` · ${row.actor_role}` : ''}</p>
                <Changes before={row.before_value} after={row.after_value} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {rows && rows.length > 0 && !done && (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="mt-4 min-h-11 rounded-[2px] border border-white/15 px-4 text-xs font-semibold uppercase tracking-wider text-white/75 hover:border-gold/50 disabled:opacity-50">
          {loadingMore ? 'Loading…' : 'Load older'}
        </button>
      )}
    </div>
  )
}
