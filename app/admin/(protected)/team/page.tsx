'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2, UserPlus } from 'lucide-react'
import { adminAddTeamMember, adminChangeRole, adminGetMe, adminListTeam, adminRemoveTeamMember, type TeamMember } from '@/lib/team-actions'
import { ADMIN_ROLES, ROLE_LABELS, type AdminRole } from '@/lib/permissions'

const input = 'w-full rounded-[2px] border border-white/10 bg-black px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-gold focus:outline-none'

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
    load().catch((error) => toast.error(error instanceof Error ? error.message : 'Could not load the team.'))
  }, [load])

  async function act(key: string, action: () => Promise<unknown>, success: string) {
    setBusy(key)
    try {
      await action()
      toast.success(success)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold md:hidden">Access</p>
        <h1 className="royal-title text-5xl sm:text-6xl">Team</h1>
        <p className="mt-2 text-sm text-white/50">Give employees their own admin login with only the access they need.</p>
      </div>

      <section className="rounded-[2px] border border-white/10 bg-dark p-5">
        <h2 className="text-lg font-semibold text-white">Roles</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {ADMIN_ROLES.map((value) => (
            <li key={value}><span className="font-semibold text-gold">{ROLE_LABELS[value].label}:</span> <span className="text-white/65">{ROLE_LABELS[value].description}</span></li>
          ))}
        </ul>
      </section>

      <section className="rounded-[2px] border border-gold/20 bg-gold/5 p-5">
        <h2 className="text-lg font-semibold text-white">Add a team member</h2>
        <p className="mt-1 text-sm text-white/55">They must sign in once at www.qmsfoods.in/login with this email first. Then add them here; they sign in to admin at /admin/login.</p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px_auto]"
          onSubmit={(event) => {
            event.preventDefault()
            void act('add', async () => { await adminAddTeamMember(email, role); setEmail('') }, 'Team member added.')
          }}
        >
          <label className="sr-only" htmlFor="team-email">Email</label>
          <input id="team-email" type="email" required className={input} placeholder="employee@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          <label className="sr-only" htmlFor="team-role">Role</label>
          <select id="team-role" className={input} value={role} onChange={(event) => setRole(event.target.value as AdminRole)}>
            {ADMIN_ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value].label}</option>)}
          </select>
          <button type="submit" disabled={busy !== null} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[2px] bg-gold px-5 text-xs font-bold uppercase tracking-wider text-black hover:bg-white disabled:opacity-50">
            {busy === 'add' ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} Add
          </button>
        </form>
      </section>

      <section className="rounded-[2px] border border-white/10 bg-dark">
        {!team ? (
          <p className="p-5 text-sm text-white/40"><Loader2 size={16} className="mr-2 inline animate-spin" />Loading…</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {team.map((member) => (
              <li key={member.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{member.full_name || member.email}{member.id === me && <span className="ml-2 text-xs text-white/40">(you)</span>}</p>
                  <p className="truncate text-xs text-white/45">{member.email}</p>
                </div>
                <div className="flex gap-2">
                  <label className="sr-only" htmlFor={`role-${member.id}`}>Role for {member.email}</label>
                  <select id={`role-${member.id}`} className={`${input} w-40`} value={member.role} disabled={busy !== null} onChange={(event) => void act(`role-${member.id}`, () => adminChangeRole(member.id, event.target.value), 'Role updated.')}>
                    {ADMIN_ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value].label}</option>)}
                  </select>
                  <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm(`Remove admin access for ${member.email}?`)) void act(`remove-${member.id}`, () => adminRemoveTeamMember(member.id), 'Access removed.') }} className="min-h-11 rounded-[2px] border border-red-400/30 px-3 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50">
                    Remove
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
