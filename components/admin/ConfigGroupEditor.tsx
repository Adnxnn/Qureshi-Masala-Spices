'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { History, Loader2, RotateCcw, Send, Upload } from 'lucide-react'
import {
  adminDiscardConfigDraft,
  adminGetConfigState,
  adminPublishConfig,
  adminRollbackConfig,
  adminSaveConfigDraft,
  type ConfigState,
} from '@/lib/config-actions'
import type { ConfigGroup } from '@/lib/config-registry'
import { FieldInput } from './ConfigFields'

const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50'
const publishButton = 'bg-[#c4431c] text-white hover:bg-[#9e3313]'

function formatTime(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

// Draft → preview → publish editor for one setting group, generated from
// the registry. Includes approval for non-publishers and version restore.
export default function ConfigGroupEditor({ group }: { group: ConfigGroup }) {
  const [state, setState] = useState<ConfigState | null>(null)
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)

  const load = useCallback(async () => {
    const next = await adminGetConfigState(group.key)
    setState(next)
    setValues(next.draft ?? next.published)
    setErrors({})
  }, [group.key])

  useEffect(() => {
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not open these settings. Please try again.'))
  }, [load])

  async function act(key: string, action: () => Promise<{ ok: boolean; errors?: Record<string, string>; message?: string } | void>, success: string) {
    setBusy(key)
    try {
      const result = await action()
      if (result && !result.ok) {
        setErrors(result.errors ?? {})
        toast.error(result.message ?? 'Could not save. Please check the red messages.')
        return
      }
      toast.success(success)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  if (!state) {
    return <section className="rounded-xl border border-white/10 bg-dark p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading {group.label}…</section>
  }

  const dirty = JSON.stringify(values) !== JSON.stringify(state.draft ?? state.published)
  const hasDraft = Boolean(state.draft)

  return (
    <section id={group.key} className="scroll-mt-6 rounded-xl border border-white/10 bg-dark p-5">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">{group.label}</h2>
          <p className="mt-1 text-base text-white/60">{group.description}</p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-sm font-semibold ${hasDraft ? (state.draftStatus === 'review' ? 'bg-gold/15 text-gold' : 'bg-blue-500/15 text-blue-300') : 'bg-green-500/15 text-green-300'}`}>
          {hasDraft ? (state.draftStatus === 'review' ? 'Needs approval' : 'Draft (customers cannot see it yet)') : 'Live on the website'}
        </span>
      </div>
      <p className="mb-3 text-sm text-white/55">
        On the website since {formatTime(state.publishedAt)}
        {hasDraft && ` · draft by ${state.draftUpdatedBy ?? 'unknown'} at ${formatTime(state.draftUpdatedAt)}`}
      </p>

      <div className="divide-y divide-white/5">
        {group.fields.map((field) => (
          <FieldInput key={field.name} field={field} value={values[field.name]} errors={errors} onChange={(value) => setValues({ ...values, [field.name]: value })} />
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {state.canPublish ? (
          <button type="button" disabled={busy !== null || (!dirty && !hasDraft)} onClick={() => void act('publish', () => adminPublishConfig(group.key, values), hasDraft && !dirty ? 'Approved. Customers can see it now.' : 'Published. Customers can see it now.')} className={`${button} ${publishButton} text-base`}>
            {busy === 'publish' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {hasDraft && !dirty && state.draftStatus === 'review' ? 'Approve and publish' : 'Publish'}
          </button>
        ) : (
          <button type="button" disabled={busy !== null || (!dirty && state.draftStatus === 'review')} onClick={() => void act('review', () => adminSaveConfigDraft(group.key, values, true), 'Sent. Someone will check it before customers see it.')} className={`${button} ${publishButton} text-base`}>
            {busy === 'review' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Ask for approval
          </button>
        )}
        <button type="button" disabled={busy !== null || !dirty} onClick={() => void act('draft', () => adminSaveConfigDraft(group.key, values, false), 'Draft saved. Customers cannot see it yet. Use Preview to look at it.')} className={`${button} border border-[#cfc4b4] text-white/80 hover:border-gold/50`}>
          Save draft
        </button>
        {hasDraft && (
          <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Throw away this draft? The changes you made will be lost.')) void act('discard', () => adminDiscardConfigDraft(group.key), 'Draft thrown away.') }} className={`${button} border border-[#cfc4b4] text-white/70 hover:text-red-300`}>
            Throw away draft
          </button>
        )}
        <button type="button" onClick={() => setShowHistory((value) => !value)} className={`${button} border border-[#cfc4b4] text-white/70 hover:text-white`}>
          <History size={14} /> Older versions ({state.versions.length})
        </button>
      </div>

      <p className="mt-3 text-sm text-white/55">Save draft = saved, but customers cannot see it yet. Publish = customers see it now.</p>
      {showHistory && (
        <div className="mt-4 rounded-xl border border-[#e4dccf] bg-[#fbf8f2]">
          {state.versions.length === 0 ? (
            <p className="p-4 text-base text-white/55">No older versions yet. The website is using the starting settings.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {state.versions.map((version, index) => (
                <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-base">
                  <span className="text-white/75">
                    {formatTime(version.created_at)} · {version.created_by_email ?? 'someone'}
                    {version.note ? <span className="text-white/40"> · {version.note}</span> : null}
                    {index === 0 && <span className="ml-2 rounded-full bg-green-500/15 px-2 py-0.5 text-xs text-green-300">on the website now</span>}
                  </span>
                  {state.canPublish && index > 0 && (
                    <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Bring back this version? Customers will see it right away.')) void act(`rollback-${version.id}`, () => adminRollbackConfig(version.id), 'Older version is back. Customers can see it now.') }} className={`${button} border border-[#cfc4b4] text-white/70 hover:border-gold/50`}>
                      <RotateCcw size={13} /> Bring back this version
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
