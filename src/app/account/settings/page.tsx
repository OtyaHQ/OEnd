'use client'

import { FormEvent, useEffect, useState } from 'react'

const API = '/api/account-session'
type User = { locale?: string | null; timezone?: string | null; country_code?: string | null }
type Consent = { marketing_consent?: boolean | number | string }
type ConsentPayload = { consent?: Consent; error?: string }

async function accountFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  return fetch(`${API}/${path}`, { ...init, headers, credentials: 'same-origin', cache: 'no-store' })
}

function consentEnabled(value: Consent['marketing_consent']): boolean {
  return value === true || value === 1 || value === '1'
}

export default function SettingsPage() {
  const [locale, setLocale] = useState('')
  const [timezone, setTimezone] = useState('')
  const [country, setCountry] = useState('')
  const [marketingConsent, setMarketingConsent] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [consentLoaded, setConsentLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const deadline = setTimeout(() => controller.abort(), 8000)
    setLocale(navigator.language || '')
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || '')

    void Promise.all([
      accountFetch('account', { signal: controller.signal }),
      accountFetch('consent', { signal: controller.signal }),
    ]).then(async ([accountResponse, consentResponse]) => {
      const [accountData, consentData] = await Promise.all([
        accountResponse.json().catch(() => ({})) as Promise<{ user?: User; error?: string }>,
        consentResponse.json().catch(() => ({})) as Promise<ConsentPayload>,
      ])
      if (!accountResponse.ok || !accountData.user) {
        throw new Error(accountData.error || 'Could not load account preferences.')
      }
      if (!consentResponse.ok || !consentData.consent) {
        throw new Error(consentData.error || 'Could not load Otya Communications preferences.')
      }
      if (!active) return
      setLocale(accountData.user.locale || navigator.language || '')
      setTimezone(accountData.user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || '')
      setCountry(accountData.user.country_code || '')
      setMarketingConsent(consentEnabled(consentData.consent.marketing_consent))
      setConsentLoaded(true)
      setLoaded(true)
    }).catch(() => {
      if (active) setError('Could not load preferences. Reload this page to try again.')
    }).finally(() => clearTimeout(deadline))

    return () => { active = false; clearTimeout(deadline); controller.abort() }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy || !loaded) return
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await accountFetch('account', {
        method: 'PATCH',
        body: JSON.stringify({
          locale: locale.trim() || null,
          timezone: timezone.trim() || null,
          country_code: country.trim().toUpperCase() || null,
        }),
      })
      const data = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Could not save preferences.')
      setNotice('Regional preferences saved.')
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function updateMarketingConsent(enabled: boolean) {
    if (busy || !consentLoaded) return
    const previous = marketingConsent
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await accountFetch('consent', {
        method: 'PATCH',
        body: JSON.stringify({ marketing_consent: enabled }),
      })
      const data = await response.json().catch(() => ({})) as ConsentPayload
      if (!response.ok || !data.consent) {
        throw new Error(data.error || 'Could not update Otya Communications preferences.')
      }
      setMarketingConsent(consentEnabled(data.consent.marketing_consent))
      setNotice(enabled
        ? 'Otya Communications product updates are enabled.'
        : 'Otya Communications product updates are turned off.')
    } catch (cause) {
      setMarketingConsent(previous)
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <main className="px-4 sm:px-7 lg:px-10 py-7 sm:py-9 max-w-[840px]">
    <header className="mb-7"><div className="text-sm font-black uppercase tracking-[.16em] otya-muted">Otya Space</div><h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-[-.045em]">Preferences</h1><p className="mt-2 text-sm sm:text-base otya-muted">Manage your account region and optional Otya Communications updates. Device playback settings remain inside the Android app.</p></header>
    {error && <Message tone="error">{error}</Message>}{notice && <Message tone="ok">{notice}</Message>}
    <form onSubmit={save} className="rounded-[24px] border p-5 sm:p-6 grid gap-4" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
      <div><h2 className="text-lg font-black">Regional preferences</h2><p className="mt-1 text-sm otya-muted">Used for language and local-time presentation.</p></div>
      <fieldset disabled={!loaded || busy} className="grid gap-4">
        <Field label="Language / locale" value={locale} onChange={setLocale} placeholder="en-UG" />
        <Field label="Timezone" value={timezone} onChange={setTimezone} placeholder="Africa/Kampala" />
        <Field label="Country code" value={country} onChange={setCountry} placeholder="UG" maxLength={2} />
        <div className="pt-1"><button disabled={busy || !loaded} className="cosmos-button min-h-11 rounded-xl px-5 text-sm font-black disabled:opacity-60">{busy ? 'Saving…' : !loaded ? (error ? 'Preferences unavailable' : 'Loading preferences…') : 'Save regional preferences'}</button></div>
      </fieldset>
    </form>

    <section className="mt-5 rounded-[24px] border p-5 sm:p-6" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
      <div className="mb-4"><h2 className="text-lg font-black">Otya Communications</h2><p className="mt-1 text-sm otya-muted">Choose whether to receive optional product news, announcements and promotions from Otya Communications.</p></div>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={event => void updateMarketingConsent(event.target.checked)}
          disabled={!consentLoaded || busy}
          className="mt-1 h-5 w-5 accent-current disabled:opacity-50"
        />
        <span className="grid gap-1">
          <span className="text-sm font-black">Otya product updates and offers</span>
          <span className="text-sm leading-6 otya-muted">Optional and off unless you enable it. Account verification, password resets, security alerts and essential service messages remain separate.</span>
        </span>
      </label>
      {!consentLoaded && <p className="mt-3 text-xs otya-muted">{error ? 'Your communication preference is unavailable. Reload this page to try again.' : 'Loading your saved communication preference…'}</p>}
    </section>
  </main>
}

function Field({ label, value, onChange, placeholder, maxLength }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; maxLength?: number }) { return <label className="grid gap-1.5"><span className="text-sm font-black otya-muted">{label}</span><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} className="min-h-12 rounded-xl border bg-transparent px-3.5 outline-none" style={{ borderColor: 'var(--cosmos-divider)' }} /></label> }
function Message({ tone, children }: { tone: 'error' | 'ok'; children: React.ReactNode }) { return <div className={`mb-5 rounded-2xl border px-4 py-3 text-sm ${tone === 'error' ? 'border-red-500/25 text-red-700 dark:text-red-200' : 'border-emerald-500/25 text-emerald-700 dark:text-emerald-200'}`}>{children}</div> }
