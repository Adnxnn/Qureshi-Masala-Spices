import { redirect } from 'next/navigation'

// Old address for code sign-in. Code sign-in now lives at /login.
export default function OtpLoginRedirect({ searchParams }: { searchParams: { next?: string } }) {
  const next = searchParams.next
  redirect(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
}
