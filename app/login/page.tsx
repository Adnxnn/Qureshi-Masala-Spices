'use client'

import { FormEvent, Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, Mail, ShieldCheck, UserRound } from 'lucide-react'
import AuthBackdrop from '@/components/site/AuthBackdrop'
import { completeOtpSignIn, getCurrentUser, updateUserProfile } from '@/lib/actions'
import { createClient } from '@/lib/supabaseClient'

type Step = 'email' | 'code' | 'details'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[0-9\s-]{10,16}$/

function safeNext(value: string | null) {
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/account'
}

function LoginFlow() {
  const params = useSearchParams()
  const destination = safeNext(params.get('next'))
  const [supabase] = useState(() => createClient())
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resendAt, setResendAt] = useState(0)
  const [remaining, setRemaining] = useState(0)

  useEffect(() => {
    if (!resendAt) return
    const tick = () => setRemaining(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)))
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [resendAt])

  // Full reload so the header and cart pick up the signed-in user at once.
  const finish = () => window.location.assign(destination)

  async function sendCode(event?: FormEvent) {
    event?.preventDefault()
    if (busy || (step === 'code' && remaining > 0)) return
    const address = email.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(address)) {
      setError('Enter a valid email address.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const { error: sendError } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth/confirmed?flow=otp`,
        },
      })
      if (sendError) throw sendError
      setEmail(address)
      setCode('')
      setStep('code')
      setResendAt(Date.now() + 60000)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : ''
      setError(
        /rate|seconds|too many/i.test(message)
          ? 'Please wait a minute before asking for another code.'
          : 'We could not send a code right now. Please try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const token = code.trim()
    if (!/^\d{6,8}$/.test(token)) {
      setError('Enter the code from your email.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
      if (verifyError) {
        setError('That code is incorrect or has expired. Check the latest email or request a new code.')
        return
      }
      const result = await completeOtpSignIn()
      if ('error' in result) {
        await supabase.auth.signOut()
        setError(result.error)
        return
      }
      const profile = await getCurrentUser()
      const fallbackName = email.split('@')[0]
      const needsDetails = !profile?.phone?.trim() || !profile?.full_name?.trim() || profile.full_name === fallbackName
      if (needsDetails) {
        setName(profile?.full_name && profile.full_name !== fallbackName ? profile.full_name : '')
        setPhone(profile?.phone ?? '')
        setStep('details')
        return
      }
      finish()
    } finally {
      setBusy(false)
    }
  }

  async function saveDetails(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (name.trim().length < 2) {
      setError('Enter your full name.')
      return
    }
    if (!PHONE_PATTERN.test(phone.trim()) || phone.replace(/\D/g, '').length < 10) {
      setError('Enter a valid mobile number.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const result = await updateUserProfile({ full_name: name.trim(), phone: phone.trim() })
      if ('error' in result && result.error) {
        setError(result.error)
        return
      }
      finish()
    } finally {
      setBusy(false)
    }
  }

  const heading = step === 'details' ? 'Almost there.' : 'Sign in or join.'
  const subheading =
    step === 'email'
      ? 'Enter your email and we’ll send you a one-time code. New here? Your account is created automatically.'
      : step === 'code'
        ? 'Check your inbox for the code. It can take a minute to arrive.'
        : 'Add your name and mobile number so we can deliver your orders.'

  return (
    <div className="royal-auth-stage royal-grain px-4 pb-16 pt-14 sm:px-6 sm:pt-24">
      <AuthBackdrop />
      <div className="relative z-10 mx-auto w-full max-w-md">
        <div className="mb-8 text-center">
          <p className="royal-eyebrow mb-3">Your QMS account</p>
          <h1 className="royal-title text-5xl sm:text-6xl">{heading}</h1>
          <p className="mt-3 text-sm leading-6 text-white/65">{subheading}</p>
        </div>

        <div className="royal-auth-card p-5 sm:p-8">
          <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Sign-in steps">
            {(['email', 'code', 'details'] as const).map((value, index) => {
              const reached = ['email', 'code', 'details'].indexOf(step) >= index
              return (
                <li key={value} aria-current={step === value ? 'step' : undefined} className={`h-1 rounded-full ${reached ? 'bg-gold' : 'bg-white/10'}`}>
                  <span className="sr-only">{value === 'email' ? 'Email' : value === 'code' ? 'Code' : 'Your details'}</span>
                </li>
              )
            })}
          </ol>

          {error && (
            <p role="alert" className="mb-5 rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm leading-6 text-red-300">
              {error}
            </p>
          )}

          {step === 'email' && (
            <form onSubmit={sendCode} className="space-y-5" noValidate>
              <div>
                <label htmlFor="login-email" className="mb-2 block text-sm font-medium text-white">Email address</label>
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="royal-field px-4 text-base"
                  placeholder="name@example.com"
                  required
                />
              </div>
              <button className="royal-button w-full disabled:opacity-60" type="submit" disabled={busy}>
                <Mail size={18} aria-hidden="true" />
                {busy ? 'Sending code…' : 'Email me a code'}
              </button>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={verifyCode} className="space-y-5" noValidate>
              <p className="text-sm leading-6 text-white/70">
                Code sent to <strong className="break-all text-white">{email}</strong>
              </p>
              <div>
                <label htmlFor="login-code" className="mb-2 block text-sm font-medium text-white">Verification code</label>
                <input
                  id="login-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="royal-field px-4 text-center text-2xl tracking-[.3em]"
                  placeholder="••••••••"
                  required
                />
              </div>
              <button className="royal-button w-full disabled:opacity-60" type="submit" disabled={busy}>
                <ShieldCheck size={18} aria-hidden="true" />
                {busy ? 'Checking…' : 'Verify & continue'}
              </button>
              <div className="flex items-center justify-between gap-3 text-sm">
                <button type="button" onClick={() => { setStep('email'); setError('') }} className="inline-flex items-center gap-1 text-white/70 underline-offset-4 hover:text-gold hover:underline">
                  <ArrowLeft size={15} aria-hidden="true" /> Change email
                </button>
                <button type="button" onClick={() => void sendCode()} disabled={busy || remaining > 0} className="text-gold disabled:text-white/40">
                  {remaining > 0 ? `Resend in ${remaining}s` : 'Resend code'}
                </button>
              </div>
              <p className="text-xs leading-5 text-white/50">Can’t find it? Check your spam folder. Opening the sign-in link in the email works too.</p>
            </form>
          )}

          {step === 'details' && (
            <form onSubmit={saveDetails} className="space-y-5" noValidate>
              <div>
                <label htmlFor="login-name" className="mb-2 block text-sm font-medium text-white">Full name</label>
                <input id="login-name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="royal-field px-4 text-base" placeholder="Your full name" required />
              </div>
              <div>
                <label htmlFor="login-phone" className="mb-2 block text-sm font-medium text-white">Mobile / WhatsApp number</label>
                <input id="login-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="royal-field px-4 text-base" placeholder="+91 98765 43210" required />
              </div>
              <button className="royal-button w-full disabled:opacity-60" type="submit" disabled={busy}>
                <UserRound size={18} aria-hidden="true" />
                {busy ? 'Saving…' : 'Save & continue'}
              </button>
            </form>
          )}

          {step === 'email' && (
            <div className="mt-7 border-t border-white/10 pt-6 text-center text-sm">
              <Link href={`/login/password${destination !== '/account' ? `?next=${encodeURIComponent(destination)}` : ''}`} className="font-semibold text-gold underline-offset-4 hover:underline">
                Sign in with a password instead
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="royal-auth-stage min-h-[60vh]" />}>
      <LoginFlow />
    </Suspense>
  )
}
