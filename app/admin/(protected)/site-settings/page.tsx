'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Eye, EyeOff, History, Loader2, RotateCcw, Send, Upload } from 'lucide-react'
import {
  adminDiscardConfigDraft,
  adminGetConfigState,
  adminPublishConfig,
  adminRollbackConfig,
  adminSaveConfigDraft,
  adminSetPreview,
  type ConfigState,
} from '@/lib/config-actions'
import { CONFIG_GROUPS, type ConfigField, type ConfigGroup } from '@/lib/config-registry'

const input =
  'w-full rounded-[2px] border border-white/10 bg-black px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-gold focus:outline-none aria-[invalid=true]:border-red-400/60'
const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[2px] px-4 text-xs font-bold uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-50'

function formatTime(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

function FieldInput({ field, value, error, onChange }: { field: ConfigField; value: unknown; error?: string; onChange: (value: unknown) => void }) {
  const id = `field-${field.name}`
  if (field.type === 'boolean') {
    return (
      <label htmlFor={id} className="flex cursor-pointer items-start justify-between gap-4 py-3">
        <span>
          <span className="text-sm text-white/90">{field.label}</span>
          {field.help && <span className="mt-0.5 block text-xs text-white/45">{field.help}</span>}
        </span>
        <input id={id} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#d9ba79]" checked={value === true} onChange={(event) => onChange(event.target.checked)} />
      </label>
    )
  }

  return (
    <div className="py-3">
      <label htmlFor={id} className="mb-1.5 block text-sm text-white/90">{field.label}</label>
      {field.type === 'textarea' ? (
        <textarea id={id} rows={3} maxLength={field.maxLength} className={input} aria-invalid={Boolean(error)} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input
          id={id}
          type={field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : field.type === 'phone' ? 'tel' : 'text'}
          inputMode={field.type === 'phone' || field.type === 'number' ? 'numeric' : undefined}
          min={field.type === 'number' ? field.min : undefined}
          max={field.type === 'number' ? field.max : undefined}
          step={field.type === 'number' ? field.step : undefined}
          maxLength={field.type !== 'number' ? field.maxLength : undefined}
          placeholder={'placeholder' in field ? field.placeholder : undefined}
          className={input}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : field.help ? `${id}-help` : undefined}
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(event) => onChange(field.type === 'number' ? event.target.value : event.target.value)}
        />
      )}
      {field.help && !error && <p id={`${id}-help`} className="mt-1 text-xs text-white/45">{field.help}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-300">{error}</p>}
    </div>
  )
}

function GroupEditor({ group }: { group: ConfigGroup }) {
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
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not load settings.'))
  }, [load])

  async function act(key: string, action: () => Promise<{ ok: boolean; errors?: Record<string, string>; message?: string } | void>, success: string) {
    setBusy(key)
    try {
      const result = await action()
      if (result && !result.ok) {
        setErrors(result.errors ?? {})
        toast.error(result.message ?? 'Could not save.')
        return
      }
      toast.success(success)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  if (!state) {
    return <section className="rounded-[2px] border border-white/10 bg-dark p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading {group.label}…</section>
  }

  const dirty = JSON.stringify(values) !== JSON.stringify(state.draft ?? state.published)
  const hasDraft = Boolean(state.draft)

  return (
    <section id={group.key} className="scroll-mt-6 rounded-[2px] border border-white/10 bg-dark p-5">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">{group.label}</h2>
          <p className="mt-1 text-sm text-white/50">{group.description}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs ${hasDraft ? (state.draftStatus === 'review' ? 'bg-gold/15 text-gold' : 'bg-blue-500/15 text-blue-300') : 'bg-green-500/15 text-green-300'}`}>
          {hasDraft ? (state.draftStatus === 'review' ? 'Waiting for approval' : 'Unpublished draft') : 'Live'}
        </span>
      </div>
      <p className="mb-3 text-xs text-white/40">
        Live since {formatTime(state.publishedAt)}
        {hasDraft && ` · draft by ${state.draftUpdatedBy ?? 'unknown'} at ${formatTime(state.draftUpdatedAt)}`}
      </p>

      <div className="divide-y divide-white/5">
        {group.fields.map((field) => (
          <FieldInput key={field.name} field={field} value={values[field.name]} error={errors[field.name]} onChange={(value) => setValues({ ...values, [field.name]: value })} />
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {state.canPublish ? (
          <button type="button" disabled={busy !== null || (!dirty && !hasDraft)} onClick={() => void act('publish', () => adminPublishConfig(group.key, values), hasDraft && !dirty ? 'Draft approved and published.' : 'Published. The website is updated.')} className={`${button} bg-gold text-black hover:bg-white`}>
            {busy === 'publish' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {hasDraft && !dirty && state.draftStatus === 'review' ? 'Approve & publish' : 'Publish'}
          </button>
        ) : (
          <button type="button" disabled={busy !== null || (!dirty && state.draftStatus === 'review')} onClick={() => void act('review', () => adminSaveConfigDraft(group.key, values, true), 'Sent for approval.')} className={`${button} bg-gold text-black hover:bg-white`}>
            {busy === 'review' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send for approval
          </button>
        )}
        <button type="button" disabled={busy !== null || !dirty} onClick={() => void act('draft', () => adminSaveConfigDraft(group.key, values, false), 'Draft saved. Turn on preview to see it.')} className={`${button} border border-white/15 text-white/80 hover:border-gold/50`}>
          Save draft
        </button>
        {hasDraft && (
          <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Discard this draft?')) void act('discard', () => adminDiscardConfigDraft(group.key), 'Draft discarded.') }} className={`${button} border border-white/15 text-white/60 hover:text-red-300`}>
            Discard draft
          </button>
        )}
        <button type="button" onClick={() => setShowHistory((value) => !value)} className={`${button} border border-white/15 text-white/60 hover:text-white`}>
          <History size={14} /> History ({state.versions.length})
        </button>
      </div>

      {showHistory && (
        <div className="mt-4 rounded-[2px] border border-white/5 bg-black/30">
          {state.versions.length === 0 ? (
            <p className="p-4 text-sm text-white/40">No published versions yet. The website uses the default values.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {state.versions.map((version, index) => (
                <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                  <span className="text-white/75">
                    {formatTime(version.created_at)} · {version.created_by_email ?? 'unknown'}
                    {version.note ? <span className="text-white/40"> · {version.note}</span> : null}
                    {index === 0 && <span className="ml-2 rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] text-green-300">current</span>}
                  </span>
                  {state.canPublish && index > 0 && (
                    <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm('Restore this version? It will go live immediately.')) void act(`rollback-${version.id}`, () => adminRollbackConfig(version.id), 'Version restored.') }} className={`${button} min-h-9 border border-white/15 text-white/70 hover:border-gold/50`}>
                      <RotateCcw size={13} /> Restore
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

export default function SiteSettingsPage() {
  const [previewing, setPreviewing] = useState<boolean | null>(null)
  const [toggling, setToggling] = useState(false)

  useEffect(() => {
    adminGetConfigState(CONFIG_GROUPS[0].key).then((state) => setPreviewing(state.previewing)).catch(() => setPreviewing(false))
  }, [])

  async function togglePreview() {
    setToggling(true)
    try {
      await adminSetPreview(!previewing)
      setPreviewing(!previewing)
      toast.success(!previewing ? 'Preview on. Open the website to see your drafts.' : 'Preview off.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change preview mode.')
    } finally {
      setToggling(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">Configuration</p>
          <h1 className="royal-title text-5xl sm:text-6xl">Site Settings</h1>
          <p className="mt-2 max-w-xl text-sm text-white/50">Save a draft, preview it on the website, then publish. Every published version is kept so you can restore it.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={previewing === null || toggling} onClick={() => void togglePreview()} className={`${button} border ${previewing ? 'border-gold bg-gold/15 text-gold' : 'border-white/15 text-white/75'}`}>
            {previewing ? <EyeOff size={14} /> : <Eye size={14} />} {previewing ? 'Preview on' : 'Preview drafts'}
          </button>
          {previewing && <a href="/" target="_blank" rel="noopener noreferrer" className={`${button} border border-white/15 text-white/75 hover:text-white`}>Open website ↗</a>}
        </div>
      </div>

      {(CONFIG_GROUPS as readonly ConfigGroup[]).map((group) => <GroupEditor key={group.key} group={group} />)}
    </div>
  )
}
