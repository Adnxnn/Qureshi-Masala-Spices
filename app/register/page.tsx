import { redirect } from 'next/navigation'

// Accounts are created automatically at /login with an email code.
export default function RegisterRedirect({ searchParams }: { searchParams: { next?: string } }) {
  const next = searchParams.next
  redirect(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
}
