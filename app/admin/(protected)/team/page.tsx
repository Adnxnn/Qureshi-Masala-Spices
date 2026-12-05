'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2, UserPlus } from 'lucide-react'
import { adminAddTeamMember, adminChangeRole, adminGetMe, adminListTeam, adminRemoveTeamMember, type TeamMember } from '@/lib/team-actions'
import { ADMIN_ROLES, ROLE_LABELS, type AdminRole } from '@/lib/permissions'

const input = 'min-h-11 w-full rounded-xl border border-[#cfc4b4] bg-white px-3 py-2.5 text-base text-[#1f1a14] placeholder:text-[#6b5c4d]/60 focus:border-[#c4431c] focus:outline-none'

export default function TeamPage() {
  const [team, setTeam] = useState<TeamMember[] | null>(null)
  const [me, setMe] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AdminRole>('orders')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [members, self] = await Promise.all([adminListTeam(), adminGetMe()])
    setTeam(members)
    setMe(self.id)
  }, [])

  useEffect(() => {
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not open the team list. Please try again.'))
  }, [load])

  async function act(key: string, action: () => Promise<unknown>, success: string) {
    setBusy(key)
    try {
      await action()
      toast.success(success)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">Access</p>
        <h1 className="royal-title">My team</h1>
        <p className="mt-2 text-base text-white/60">Give each helper their own login. They only see the parts of the admin they need.</p>
      </div>

      <section className="rounded-xl border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">What each helper can do</h2>
        <ul className="mt-3 space-y-2 text-base">
          {ADMIN_ROLES.map((value) => (
            <li key={value}><span className="font-semibold text-gold">{ROLE_LABELS[value].label}:</span> <span className="text-white/65">{ROLE_LABELS[value].description}</span></li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-[#e4dccf] bg-[#fff8e8] p-5">
        <h2 className="text-lg font-semibold text-white">Add a helper</h2>
        <p className="mt-1 text-base text-white/65">Step 1: your helper signs in once at www.qmsfoods.in/login with their email. Step 2: you add that same email here. Step 3: they use /admin/login to open the admin.</p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px_auto]"
          onSubmit={(event) => {
            event.preventDefault()
            void act('add', async () => { await adminAddTeamMember(email, role); setEmail('') }, 'Helper added.')
          }}
        >
          <label className="sr-only" htmlFor="team-email">Helper?s email</label>
          <input id="team-email" type="email" required className={input} placeholder="employee@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          <label className="sr-only" htmlFor="team-role">What they can do</label>
          <select id="team-role" className={input} value={role} onChange={(event) => setRole(event.target.value as AdminRole)}>
            {ADMIN_ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value].label}</option>)}
          </select>
          <button type="submit" disabled={busy !== null} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gold px-5 text-sm font-semibold text-black hover:bg-white disabled:opacity-50">
            {busy === 'add' ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} Add
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-white/10 bg-dark">
        {!team ? (
          <p className="p-5 text-base text-white/55"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {team.map((member) => (
              <li key={member.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-base font-medium text-white">{member.full_name || member.email}{member.id === me && <span className="ml-2 text-sm text-white/55">(you)</span>}</p>
                  <p className="truncate text-sm text-white/55">{member.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="sr-only" htmlFor={`role-${member.id}`}>What {member.email} can do</label>
                  <select id={`role-${member.id}`} className={`${input} w-40`} value={member.role} disabled={busy !== null} onChange={(event) => void act(`role-${member.id}`, () => adminChangeRole(member.id, event.target.value), 'Saved. Their access has changed.')}>
                    {ADMIN_ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value].label}</option>)}
                  </select>
                  <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm(`Stop ${member.email} from using the admin? They will not be able to open it any more.`)) void act(`remove-${member.id}`, () => adminRemoveTeamMember(member.id), 'Done. They can no longer open the admin.') }} className="min-h-11 rounded-xl border border-red-400/40 px-5 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50">
                    Remove their access
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
