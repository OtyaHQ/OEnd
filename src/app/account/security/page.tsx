'use client'

import { accountFetch } from '@/lib/browser-account-fetch'

import { useEffect, useRef, useState } from 'react'


type User = { email?: string | null; is_verified?: boolean | number; otya_id?: string | null }
type TwoFactor = { enabled: boolean; recovery_codes_remaining: number; available: boolean }
type Setup = { secret: string; otpauth_uri: string }
type Json = Record<string, unknown>
const eventLabels: Record<string,string> = {
  registration:'Account registered',password_login:'Password sign-in',email_otp_login_verified:'Email code sign-in',
  google_login:'Google sign-in',email_verification:'Email verified',password_reset:'Password changed',
  google_link:'Google account linked',logout:'Sign-out',phone_verified:'Phone verified',client_phone_verified:'Phone verified',
}
type SecurityActivity={event:string;occurredAt:string}



export default function SecurityPage() {
  const actionInFlight = useRef(false)
  const [signInAgain, setSignInAgain] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [twoFactor, setTwoFactor] = useState<TwoFactor | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [emailCode, setEmailCode] = useState('')
  const [authCode, setAuthCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [activity,setActivity]=useState<SecurityActivity[]|null>(null)
  const [activityError,setActivityError]=useState(false)
  const [activityBusy,setActivityBusy]=useState(false)

  useEffect(() => { void load().catch(cause => setError((cause as Error).message)) }, [])

  async function load() {
    setUser(null); setTwoFactor(null); setActivity(null)
    const [accountResponse, factorResponse] = await Promise.all([
      accountFetch('account'),
      accountFetch('2fa/status').catch(() => null),
    ])
    const account = await accountResponse.json().catch(() => ({})) as { user?: User; error?: string }
    if (!accountResponse.ok || !account.user) throw new Error(account.error || 'Could not load security settings.')
    setUser(account.user)
    if(account.user.is_verified) void loadActivity()
    else setActivityError(false)
    if (!factorResponse?.ok) throw new Error('Authenticator status is temporarily unavailable. Reload before changing security settings.')
    const factor = await factorResponse.json().catch(() => null) as TwoFactor | null
    if (!factor || typeof factor.enabled !== 'boolean' || typeof factor.available !== 'boolean' || !Number.isInteger(factor.recovery_codes_remaining)) throw new Error('Authenticator status is temporarily unavailable. Try again before changing two-step verification.')
    setTwoFactor(factor)
  }

  async function loadActivity() {
    setActivityBusy(true);setActivity(null);setActivityError(false)
    try {
      const response=await accountFetch('account/security/activity')
      const data=await response.json().catch(()=>null)
      if(!response.ok||data?.coverage!=='account_linked_success_events_only'||!Array.isArray(data.events)||data.events.length>50||
        !data.events.every((e:SecurityActivity)=>e&&typeof e.event==='string'&&Object.hasOwn(eventLabels,e.event)&&typeof e.occurredAt==='string'&&Number.isFinite(Date.parse(e.occurredAt))))throw Error('Unavailable')
      setActivity(data.events)
    } catch {setActivityError(true)} finally {setActivityBusy(false)}
  }

  async function run(task: () => Promise<string>) {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setBusy(true); setError(''); setNotice('')
    try { setNotice(await task()) } catch (cause) { setError((cause as Error).message) } finally { actionInFlight.current = false; setBusy(false) }
  }

  function errorFrom(data: Json, fallback: string) {
    return typeof data.error === 'string' && data.error ? data.error : fallback
  }

  async function resendVerification() {
    await run(async () => {
      const response = await accountFetch('send-verification', { method: 'POST' })
      const data = await response.json().catch(() => ({})) as Json
      if (!response.ok) throw new Error(errorFrom(data, 'Could not send a verification code.'))
      return 'One verification code was sent. It expires in 10 minutes.'
    })
  }

  async function verifyEmail() {
    if (!emailCode.trim()) return setError('Enter the verification code from your email.')
    await run(async () => {
      const response = await accountFetch('verify-email', { method: 'POST', body: JSON.stringify({ otp: emailCode.trim().toUpperCase() }) })
      const data = await response.json().catch(() => ({})) as Json
      if (!response.ok) throw new Error(errorFrom(data, 'The verification code is invalid or expired.'))
      setEmailCode('')
      await load()
      return 'Email verified.'
    })
  }

  async function startTwoFactor() {
    await run(async () => {
      const response = await accountFetch('2fa/setup', { method: 'POST' })
      const data = await response.json().catch(() => ({})) as Json
      if (!response.ok || typeof data.secret !== 'string' || typeof data.otpauth_uri !== 'string') throw new Error(errorFrom(data, 'Could not start two-step verification.'))
      setSetup({ secret: data.secret, otpauth_uri: data.otpauth_uri })
      setAuthCode('')
      setRecoveryCodes([])
      return 'Add the secret to your authenticator, then enter the current 6-digit code.'
    })
  }

  async function enableTwoFactor() {
    if (!authCode.trim()) return setError('Enter your authenticator code.')
    await run(async () => {
      const response = await accountFetch('2fa/enable', { method: 'POST', body: JSON.stringify({ code: authCode.trim() }) })
      const data = await response.json().catch(() => ({})) as Json
      if (!response.ok) throw new Error(errorFrom(data, 'Could not enable two-step verification.'))
      setRecoveryCodes(Array.isArray(data.recovery_codes) ? data.recovery_codes.map(String) : [])
      setSetup(null); setAuthCode('')
      setSignInAgain(data.sign_in_again === true)
      setTwoFactor({ enabled: true, available: true, recovery_codes_remaining: Array.isArray(data.recovery_codes) ? data.recovery_codes.length : 0 })
      return 'Two-step verification is on. Save your recovery codes, then sign in again on your devices.'
    })
  }

  async function signInAfterEnrollment() {
    await run(async () => {
      const response = await accountFetch('logout', { method: 'POST' })
      if (!response.ok) throw new Error('Could not sign out. Please try again.')
      window.location.replace('/sign-in?next=%2Faccount%2Fsecurity')
      return 'Signing in again…'
    })
  }

  async function disableTwoFactor() {
    if (!authCode.trim()) return setError('Enter your authenticator code.')
    await run(async () => {
      const response = await accountFetch('2fa/disable', { method: 'POST', body: JSON.stringify({ code: authCode.trim() }) })
      const data = await response.json().catch(() => ({})) as Json
      if (!response.ok) throw new Error(errorFrom(data, 'Could not disable two-step verification.'))
      setAuthCode(''); setRecoveryCodes([])
      await load()
      return 'Two-step verification is off.'
    })
  }

  return <main className="px-4 sm:px-7 lg:px-10 py-7 sm:py-9 max-w-[920px]">
    <Header title="Security" text="Manage your verified email and authenticator for the same Otya account." />
    {error && <Message tone="error">{error}{!user || !twoFactor ? <button type="button" className="ml-3 font-bold underline" disabled={busy} onClick={() => { setError(''); void load().catch(cause => setError((cause as Error).message)) }}>Try again</button> : null}</Message>}
    {notice && <Message tone="ok">{notice}</Message>}

    <section className="grid gap-4">
      <Card title="Email verification" detail={user ? user.email || 'No primary email' : 'Status unavailable'}>
        {user?.is_verified ? <Status text="Verified" good /> : user?.email ? <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"><label className="grid gap-1.5"><span className="text-xs font-black otya-muted">Verification code</span><input value={emailCode} onChange={event => setEmailCode(event.target.value.toUpperCase())} autoComplete="one-time-code" inputMode="text" maxLength={5} className="min-h-12 rounded-xl border bg-transparent px-3.5 outline-none font-mono tracking-[.18em]" style={{ borderColor: 'var(--cosmos-divider)' }} placeholder="A1234" /></label><button disabled={busy} onClick={() => void verifyEmail()} className="cosmos-button min-h-12 rounded-xl px-4 text-sm font-black disabled:opacity-60">Verify</button><button disabled={busy} onClick={() => void resendVerification()} className="otya-quiet-button min-h-12 rounded-xl px-4 text-sm font-black disabled:opacity-60">Resend</button></div> : <Status text={user ? 'Add a primary email from Account first' : 'Account details unavailable'} />}
      </Card>

      <Card title="Two-step verification" detail={twoFactor === null ? 'Status unavailable' : twoFactor.enabled ? 'On' : 'Off'}>
        {twoFactor?.enabled === false && !setup && <button disabled={busy || twoFactor?.available === false} onClick={() => void startTwoFactor()} className="cosmos-button min-h-11 rounded-xl px-4 text-sm font-black disabled:opacity-60">Set up authenticator</button>}
        {setup && <div className="grid gap-3"><div className="rounded-xl border p-3 text-sm" style={{ borderColor: 'var(--cosmos-divider)' }}><div className="text-xs font-black otya-muted">Authenticator secret</div><div className="mt-1 font-mono break-all">{setup.secret}</div></div><CodeField value={authCode} onChange={setAuthCode}/><button disabled={busy} onClick={() => void enableTwoFactor()} className="cosmos-button min-h-11 rounded-xl px-4 text-sm font-black disabled:opacity-60">Turn on two-step verification</button></div>}
        {twoFactor?.enabled && !signInAgain && <div className="grid gap-3"><Status text={`${twoFactor.recovery_codes_remaining} recovery code${twoFactor.recovery_codes_remaining === 1 ? '' : 's'} remaining`} good/><CodeField value={authCode} onChange={setAuthCode}/><button disabled={busy} onClick={() => void disableTwoFactor()} className="otya-quiet-button min-h-11 rounded-xl px-4 text-sm font-black disabled:opacity-60">Turn off</button></div>}
        {recoveryCodes.length > 0 && <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: 'var(--cosmos-divider)' }}><div className="font-black">Save these recovery codes now</div><div className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">{recoveryCodes.map(code => <div key={code}>{code}</div>)}</div></div>}
        {signInAgain && <div className="mt-4 space-y-2 text-sm"><p>Recovery codes are shown only here. After saving them, sign out and sign in again using this same account. Return to the O owner app to trust your phone.</p><button type="button" disabled={busy} onClick={() => void signInAfterEnrollment()} className="cosmos-button min-h-11 rounded-xl px-4 font-black disabled:opacity-60">I saved my codes — sign in again</button></div>}
      </Card>
      <Card title="Recent security activity">
        <p className="text-sm otya-muted">Successful events linked to this account, not a complete log of every access attempt.</p>
        {activityBusy&&<p role="status">Loading activity…</p>}
        {activityError&&<p role="alert">Activity could not be verified. Try again before relying on this record.</p>}
        {user?.is_verified&&<button type="button" disabled={activityBusy} onClick={()=>void loadActivity()} className="otya-quiet-button min-h-11 mt-3 rounded-xl px-4 text-sm font-black">Refresh activity</button>}
        {activity?.length===0&&<p className="mt-4">No linked security events available.</p>}
        {activity&&<div className="mt-3 grid gap-3">{activity.map((event,i)=><div key={event.occurredAt+event.event+i} className="rounded-xl border p-3" style={{borderColor:'var(--cosmos-divider)'}}><strong>{eventLabels[event.event]}</strong><div className="text-sm otya-muted">{new Date(event.occurredAt).toLocaleString()}</div></div>)}</div>}
      </Card>
    </section>
  </main>
}

function Header({ title, text }: { title: string; text: string }) { return <header className="mb-7"><div className="text-[11px] font-black uppercase tracking-[.16em] otya-muted">Otya Space</div><h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-[-.045em]">{title}</h1><p className="mt-2 text-sm sm:text-base otya-muted">{text}</p></header> }
function Card({ title, detail, children }: { title: string; detail?: string; children: React.ReactNode }) { return <section className="rounded-[24px] border p-5 sm:p-6" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}><div className="flex items-start justify-between gap-3 mb-5"><h2 className="text-xl font-black">{title}</h2>{detail && <span className="text-xs font-black otya-muted">{detail}</span>}</div>{children}</section> }
function Status({ text, good = false }: { text: string; good?: boolean }) { return <div className="inline-flex rounded-full border px-3 py-1.5 text-xs font-black" style={{ borderColor: good ? 'rgba(16,185,129,.35)' : 'var(--cosmos-divider)' }}>{text}</div> }
function CodeField({ value, onChange }: { value: string; onChange: (value: string) => void }) { return <label className="grid gap-1.5"><span className="text-xs font-black otya-muted">Authenticator code</span><input value={value} onChange={event => onChange(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="min-h-12 rounded-xl border bg-transparent px-3.5 outline-none font-mono tracking-[.18em]" style={{ borderColor: 'var(--cosmos-divider)' }} placeholder="123456" /></label> }
function Message({ tone, children }: { tone: 'error' | 'ok'; children: React.ReactNode }) { return <div className={`mb-5 rounded-2xl border px-4 py-3 text-sm ${tone === 'error' ? 'border-red-500/25 text-red-700 dark:text-red-200' : 'border-emerald-500/25 text-emerald-700 dark:text-emerald-200'}`}>{children}</div> }
