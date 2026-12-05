'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { adminUpdateCustomer } from '@/lib/customer-actions'
import { inputClass } from '@/components/admin/ConfigFields'

export default function CustomerNotesForm({ userId, isAdmin, initial }: { userId: string; isAdmin: boolean; initial: { tags: string[]; notes: string; blocked: boolean } }) {
  const router = useRouter()
  const [tags, setTags] = useState(initial.tags.join(', '))
  const [notes, setNotes] = useState(initial.notes)
  const [blocked, setBlocked] = useState(initial.blocked)
  const [saving, setSaving] = useState(false)

  async function save(nextBlocked = blocked) {
    if (nextBlocked && !initial.blocked && !window.confirm('Stop this customer from ordering? They cannot place new orders until you let them order again.')) {
      setBlocked(false)
      return
    }
    setSaving(true)
    try {
      await adminUpdateCustomer(userId, { tags: tags.split(','), notes, blocked: nextBlocked })
      toast.success('Saved.')
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="space-y-3 rounded-[2px] border border-white/10 bg-dark p-4" onSubmit={(event) => { event.preventDefault(); void save() }}>
      <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-white/55">Private notes (only your team sees them)</h2>
      <div>
        <label htmlFor="cust-tags" className="mb-1 block text-xs text-white/50">Labels (put a comma between them)</label>
        <input id="cust-tags" className={inputClass} value={tags} maxLength={330} onChange={(event) => setTags(event.target.value)} placeholder="for example: wholesale, restaurant" />
      </div>
      <div>
        <label htmlFor="cust-notes" className="mb-1 block text-xs text-white/50">Write a note about this customer</label>
        <textarea id="cust-notes" rows={4} className={inputClass} value={notes} maxLength={2000} onChange={(event) => setNotes(event.target.value)} />
      </div>
      {!isAdmin && (
        <label className="flex items-start gap-2 text-sm text-white/80">
          <input type="checkbox" className="mt-1" checked={blocked} onChange={(event) => setBlocked(event.target.checked)} />
          <span>Do not let this customer place new orders</span>
        </label>
      )}
      <button type="submit" disabled={saving} className="min-h-11 w-full rounded-xl bg-gold px-5 text-base font-semibold text-black disabled:opacity-50">{saving ? 'Saving…' : 'Save notes'}</button>
    </form>
  )
}
