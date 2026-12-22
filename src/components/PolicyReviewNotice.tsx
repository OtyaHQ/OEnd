'use client'

import { useEffect, useRef, useState } from 'react'
import { readPolicyReview, policyAcknowledgementPayload, type PolicyReview } from '@/lib/policy-review.mjs'

const ENDPOINT = '/api/account-session/consent'
const linkStyle = 'font-bold underline underline-offset-2'

export function PolicyReviewNotice() {
  const [review, setReview] = useState<PolicyReview | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const saving = useRef(false)

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible' && !saving.current) setAttempt(value => value + 1) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const deadline = setTimeout(() => controller.abort(), 8000)
    setReview(null); setUnavailable(false); setChecked(false); setError('')
    void fetch(ENDPOINT, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(async response => {
        const next = readPolicyReview(await response.json().catch(() => null))
        if (!response.ok || !next) throw new Error('Policy status unavailable')
        if (active) setReview(next)
      })
      .catch(() => { if (active) setUnavailable(true) })
      .finally(() => clearTimeout(deadline))
    return () => { active = false; clearTimeout(deadline); controller.abort() }
  }, [attempt])

  async function acknowledge() {
    if (!review || !checked || saving.current || (!review.needsTerms && !review.needsPrivacy)) return
    saving.current = true
    setBusy(true); setError('')
    const controller = new AbortController()
    const deadline = setTimeout(() => controller.abort(), 10000)
    try {
      const response = await fetch(ENDPOINT, {
        method: 'PATCH', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(policyAcknowledgementPayload(review)),
      })
      if (response.status === 409) {
        setAttempt(value => value + 1)
        return
      }
      const next = readPolicyReview(await response.json().catch(() => null))
      if (!response.ok || !next) throw new Error('Your confirmation could not be saved.')
      // Never assume success from the HTTP status alone. Only the current
      // authenticated account's persisted consent response can clear the notice.
      setReview(next); setChecked(false)
      if (next.needsTerms || next.needsPrivacy) setError('Please review the current policies and confirm again.')
    } catch {
      setError('Your confirmation could not be saved. Please try again; you can still access account security and recovery.')
    } finally {
      clearTimeout(deadline); saving.current = false; setBusy(false)
    }
  }

  if (unavailable) return <div className="mx-4 sm:mx-7 lg:mx-10 mt-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }} role="status"><span>Policy status unavailable.</span><button type="button" className={linkStyle} onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
  if (!review || (!review.needsTerms && !review.needsPrivacy)) return null

  return <section aria-label="Otya policy review" className="mx-4 sm:mx-7 lg:mx-10 mt-4 rounded-2xl border p-4 sm:p-5" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
    <h2 className="text-base font-bold">Review your Otya policies</h2>
    <p className="mt-1 text-sm leading-6 otya-muted">Please review the current documents. Your account and security settings remain accessible.</p>
    <ul className="mt-3 grid gap-2 text-sm">
      {review.needsTerms && <li><a href="https://otya.site/terms/" target="_blank" rel="noopener noreferrer" className={linkStyle}>Terms of Service</a> <span className="otya-muted">· {review.termsVersion}</span></li>}
      {review.needsPrivacy && <li><a href="https://otya.site/privacy/" target="_blank" rel="noopener noreferrer" className={linkStyle}>Privacy Policy</a> <span className="otya-muted">· {review.privacyVersion}</span></li>}
    </ul>
    <label className="mt-4 flex items-start gap-3 text-sm font-semibold">
      <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} disabled={busy} className="mt-1 h-5 w-5 shrink-0 accent-current" />
      <span>{review.needsTerms && review.needsPrivacy ? 'I accept the Terms of Service and acknowledge the Privacy Policy.' : review.needsTerms ? 'I accept the Terms of Service.' : 'I acknowledge the Privacy Policy.'}</span>
    </label>
    {error && <p className="mt-3 text-sm text-red-700 dark:text-red-200" role="alert">{error}</p>}
    <button type="button" disabled={!checked || busy} onClick={() => void acknowledge()} className="cosmos-button mt-4 min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-60">{busy ? 'Saving…' : 'Confirm policy review'}</button>
    <p className="mt-2 text-xs otya-muted">This does not subscribe you to optional product news.</p>
  </section>
}
