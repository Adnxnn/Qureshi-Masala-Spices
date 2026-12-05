'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Eye, EyeOff } from 'lucide-react'
import { adminGetConfigState, adminSetPreview } from '@/lib/config-actions'
import { CONFIG_GROUPS, type ConfigGroup } from '@/lib/config-registry'
import ConfigGroupEditor from './ConfigGroupEditor'

const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50'

// A page of setting groups (one section of the registry) with the preview switch.
export default function ConfigPage({ section, title, intro }: { section: ConfigGroup['section']; title: string; intro: string }) {
  const groups = (CONFIG_GROUPS as readonly ConfigGroup[]).filter((group) => group.section === section)
  const [previewing, setPreviewing] = useState<boolean | null>(null)
  const [toggling, setToggling] = useState(false)

  const firstKey = groups[0].key
  useEffect(() => {
    adminGetConfigState(firstKey).then((state) => setPreviewing(state.previewing)).catch(() => setPreviewing(false))
  }, [firstKey])

  async function togglePreview() {
    setToggling(true)
    try {
      await adminSetPreview(!previewing)
      setPreviewing(!previewing)
      toast.success(!previewing ? 'Preview is on. Open the website to see your drafts. Customers still cannot see them.' : 'Preview is off.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change Preview. Please try again.')
    } finally {
      setToggling(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="royal-title text-5xl sm:text-6xl">{title}</h1>
          <p className="mt-2 max-w-xl text-base text-white/60">{intro}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={previewing === null || toggling} onClick={() => void togglePreview()} className={`${button} border ${previewing ? 'border-gold bg-gold/15 text-gold' : 'border-[#cfc4b4] text-white/75'}`}>
            {previewing ? <EyeOff size={14} /> : <Eye size={14} />} {previewing ? 'Preview is on (tap to turn off)' : 'Preview my drafts'}
          </button>
          {previewing && <a href="/" target="_blank" rel="noopener noreferrer" className={`${button} border border-white/15 text-white/75 hover:text-white`}>Open website ↗</a>}
        </div>
      </div>

      <nav aria-label="Jump to a part of this page" className="flex flex-wrap gap-2 text-sm">
        {groups.map((group) => <a key={group.key} href={`#${group.key}`} className="inline-flex min-h-11 items-center rounded-full border border-[#cfc4b4] px-4 text-white/65 hover:border-gold/50 hover:text-white">{group.label}</a>)}
      </nav>

      {groups.map((group) => <ConfigGroupEditor key={group.key} group={group} />)}
    </div>
  )
}
