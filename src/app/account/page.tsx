'use client'

import { accountFetch } from '@/lib/browser-account-fetch'

import Link from 'next/link'
import { WorkspaceDirectory } from '@/components/WorkspaceDirectory'
import { FormEvent, useEffect, useState } from 'react'


type User = {
  id?: string
  otya_id?: string | null
  email: string | null
  name?: string | null
  avatar_url?: string | null
  is_verified?: boolean | number
  recovery_email?: string | null
  country_code?: string | null
  locale?: string | null
  timezone?: string | null
}

type Identity = { provider: string; provider_username?: string | null }
type Payload = { user?: User; identities?: Identity[]; metadata_availability?: { identities?: boolean }; error?: string }



export default function AccountPage() {
  const [user, setUser] = useState<User | null>(null)
  const [identities, setIdentities] = useState<Identity[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [recoveryEmail, setRecoveryEmail] = useState('')

  useEffect(() => { void load() }, [])

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await accountFetch('account')
      const data = await response.json().catch(() => ({})) as Payload
      if (!response.ok || !data.user) throw new Error(data.error || 'Could not load your Otya account.')
      setUser(data.user)
      setIdentities(data.metadata_availability?.identities !== false && Array.isArray(data.identities) ? data.identities : null)
      setName(data.user.name || '')
      setRecoveryEmail(data.user.recovery_email || '')
    } catch (cause) {
      setUser(null)
      setIdentities(null)
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving || loading || !user) return
    setSaving(true); setError(''); setNotice('')
    try {
      const response = await accountFetch('account', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim() || null,
          recovery_email: recoveryEmail.trim() || null,
        }),
      })
      const data = await response.json().catch(() => ({})) as Payload
      if (!response.ok) throw new Error(data.error || 'Could not save your account.')
      setNotice('Account details saved.')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const publicId = user?.otya_id?.toUpperCase()
  const base = publicId ? `/u/${publicId}` : ''
  const emailStatus = !user?.email ? 'No primary email' : user.is_verified ? 'Verified' : 'Verification required'

  return <main className="px-4 sm:px-7 lg:px-10 py-7 sm:py-9 max-w-[980px]">
    <header className="mb-7">
      <div className="text-[11px] font-black uppercase tracking-[.16em] otya-muted">Otya Space · Account</div>
      <h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-[-.045em]">Account overview</h1>
      <p className="mt-2 text-sm sm:text-base otya-muted">Manage your profile, applications, security and account preferences.</p>
    </header>

    {error && <div className="mb-5 rounded-2xl border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-200">{error}</div>}
    {notice && <div className="mb-5 rounded-2xl border border-emerald-500/25 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-200">{notice}</div>}

    {loading && !user ? <AccountSkeleton /> : !user ? <section role="alert" className="rounded-2xl border p-5" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}><h2 className="font-bold">Account details unavailable</h2><p className="mt-1 text-sm otya-muted">Your saved profile has not been changed.</p><button type="button" className="cosmos-button mt-4 min-h-11 rounded-xl px-4 text-sm font-bold" onClick={() => void load()}>Try again</button></section> : <>
      <section className="grid sm:grid-cols-3 gap-3 mb-6">
        <Summary label="OID" value={publicId || 'Preparing…'} mono />
        <Summary label="Email" value={emailStatus} />
        <Summary label="Sign-in methods" value={identities === null ? 'Unavailable' : String(identities.length || (user?.email ? 1 : 0))} />
      </section>

      <section className="rounded-[24px] border p-5 sm:p-6" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
        <div className="mb-5"><h2 className="text-xl font-black">Profile</h2><p className="mt-1 text-sm otya-muted">These details belong to your Otya account, not to a separate Space identity.</p></div>
        <form onSubmit={save} className="grid gap-4">
          <Field label="Name" value={name} onChange={setName} disabled={saving || loading} autoComplete="name" placeholder="Your name" />
          <Field label="Primary email" value={user?.email || ''} disabled placeholder="No primary email added" />
          <Field label="Recovery email" value={recoveryEmail} onChange={setRecoveryEmail} disabled={saving || loading} type="email" autoComplete="email" placeholder="Optional recovery email" />
          <div className="flex flex-wrap gap-2 pt-1">
            <button disabled={saving || loading || !user} className="cosmos-button min-h-11 rounded-xl px-5 text-sm font-black disabled:opacity-60">{saving ? 'Saving…' : 'Save profile'}</button>
            {!user?.is_verified && user?.email && <Link href={base ? `${base}/security` : "/account/security/"} className="otya-quiet-button inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-black">Verify email</Link>}
          </div>
        </form>
      </section>

      {user && <WorkspaceDirectory />}

      <section className="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <SectionLink href={base ? `${base}/security` : "/account/security/"} title="Security" text="Email verification, two-step verification and recovery." />
        <SectionLink href={base ? `${base}/devices` : "/account/devices/"} title="Devices & sessions" text="Review and revoke active sessions." />
        <SectionLink href={base ? `${base}/providers` : "/account/sign-in-methods/"} title="Sign-in methods" text="Email and Google for this same OID." />
        <SectionLink href={base ? `${base}/settings` : "/account/settings/"} title="Preferences" text="Locale, timezone and account preferences." />
        <SectionLink href={base ? `${base}/activity` : "/account/activity/"} title="Activity" text="Review recent account session activity." />
        <SectionLink href={base ? `${base}/storage` : "/account/storage/"} title="Data & recovery" text="Understand device-first data and supported backups." />
      </section>
    </>}
  </main>
}

function Summary({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div className="rounded-[20px] border p-4" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}><div className="text-[10px] font-black uppercase tracking-[.14em] otya-muted">{label}</div><div className={`mt-2 text-base font-black break-all ${mono ? 'font-mono' : ''}`}>{value}</div></div>
}

function Field({ label, value, onChange, type = 'text', autoComplete, placeholder, disabled = false }: { label: string; value: string; onChange?: (value: string) => void; type?: string; autoComplete?: string; placeholder?: string; disabled?: boolean }) {
  return <label className="grid gap-1.5"><span className="text-xs font-black otya-muted">{label}</span><input value={value} onChange={event => onChange?.(event.target.value)} type={type} autoComplete={autoComplete} placeholder={placeholder} disabled={disabled} className="min-h-12 rounded-xl border bg-transparent px-3.5 text-sm outline-none disabled:opacity-60" style={{ borderColor: 'var(--cosmos-divider)' }} /></label>
}

function SectionLink({ href, title, text }: { href: string; title: string; text: string }) {
  return <Link href={href || '#'} className="rounded-[20px] border p-4 transition hover:-translate-y-0.5" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}><div className="font-black">{title}</div><p className="mt-1 text-xs leading-5 otya-muted">{text}</p><div className="mt-3 text-xs font-black">Open →</div></Link>
}

function AccountSkeleton() {
  return <div className="space-y-3"><div className="h-24 rounded-[20px] animate-pulse" style={{ background: 'var(--cosmos-card)' }} /><div className="h-64 rounded-[24px] animate-pulse" style={{ background: 'var(--cosmos-card)' }} /></div>
}
