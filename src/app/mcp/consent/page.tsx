'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

type ConsentScope = { name: string; description: string }
type ConsentContext = {
  client_id?: string
  client_name?: string
  resource?: string
  redirect_origin?: string
  scopes?: ConsentScope[]
  expires_at?: number
}

export default function McpConsentPage() {
  const [requestId, setRequestId] = useState('')
  const [context, setContext] = useState<ConsentContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('request_id') || ''
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(id)) {
      setError('This authorization request is missing or invalid.')
      setLoading(false)
      return
    }
    setRequestId(id)
    void fetch('/api/mcp/consent?request_id=' + encodeURIComponent(id), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }).then(async result => {
      const data = await result.json().catch(() => ({}))
      if (result.status === 401) {
        const next = '/mcp/consent?request_id=' + encodeURIComponent(id)
        window.location.replace('/sign-in?next=' + encodeURIComponent(next))
        return
      }
      if (!result.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not load the authorization request.')
      setContext(data as ConsentContext)
    }).catch(reason => {
      setError(reason instanceof Error ? reason.message : 'Could not load the authorization request.')
    }).finally(() => setLoading(false))
  }, [])

  async function decide(decision: 'approve' | 'deny') {
    if (!requestId || working) return
    setWorking(true)
    setError('')
    try {
      const result = await fetch('/api/mcp/consent', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ request_id: requestId, decision }),
      })
      const data = await result.json().catch(() => ({}))
      if (!result.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The consent decision could not be saved.')
      if (typeof data.redirect_url !== 'string') throw new Error('The authorization server did not return the registered client destination.')
      const destination = new URL(data.redirect_url)
      if (destination.protocol !== 'https:' && !(destination.protocol === 'http:' && (destination.hostname === 'localhost' || destination.hostname.endsWith('.localhost') || destination.hostname === '127.0.0.1' || destination.hostname === '[::1]'))) {
        throw new Error('The registered client redirect is not allowed.')
      }
      window.location.replace(destination.toString())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The consent decision could not be saved.')
      setWorking(false)
    }
  }

  return <main className="mx-auto flex min-h-screen w-full max-w-2xl items-center px-4 py-10">
    <section className="w-full rounded-[28px] border p-6 sm:p-9" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
      <div className="text-[11px] font-black uppercase tracking-[.16em] otya-muted">Otya ID · Authorization</div>
      <h1 className="mt-3 text-3xl font-black tracking-[-.04em]">Connect an application</h1>
      <p className="mt-3 text-sm leading-6 otya-muted">Review what this application is requesting before granting access to Otya Cloud Connector.</p>

      {loading && <div className="mt-7 text-sm otya-muted">Loading the request…</div>}
      {!loading && context && <>
        <div className="mt-7 rounded-2xl border p-4" style={{ borderColor: 'var(--cosmos-divider)' }}>
          <div className="text-xs otya-muted">Application</div>
          <div className="mt-1 text-xl font-black">{context.client_name || 'Registered application'}</div>
          <div className="mt-2 break-all font-mono text-xs otya-muted">{context.client_id}</div>
          <div className="mt-4 grid gap-1 text-sm">
            <div><span className="otya-muted">Resource: </span><span className="font-semibold">{context.resource}</span></div>
            <div><span className="otya-muted">Redirect origin: </span><span className="font-semibold">{context.redirect_origin}</span></div>
          </div>
        </div>

        <div className="mt-6">
          <h2 className="text-sm font-black">Permissions requested</h2>
          <div className="mt-3 space-y-3">
            {(context.scopes || []).map(scope => <div key={scope.name} className="rounded-xl border p-3" style={{ borderColor: 'var(--cosmos-divider)' }}>
              <div className="font-mono text-sm font-bold">{scope.name}</div>
              <p className="mt-1 text-sm leading-5 otya-muted">{scope.description}</p>
            </div>)}
          </div>
        </div>

        <p className="mt-6 text-xs leading-5 otya-muted">Approving allows this application to use only the permissions shown above. You can revoke the grant later from Developer connections in Otya Space.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" disabled={working} onClick={() => void decide('approve')} className="cosmos-button min-h-11 rounded-xl px-5 text-sm font-black disabled:opacity-50">{working ? 'Saving…' : 'Approve access'}</button>
          <button type="button" disabled={working} onClick={() => void decide('deny')} className="otya-quiet-button min-h-11 rounded-xl px-5 text-sm font-black disabled:opacity-50">Deny</button>
        </div>
      </>}
      {error && <div role="alert" className="mt-5 rounded-xl border border-red-500/25 p-3 text-sm text-red-700 dark:text-red-200">{error}</div>}
      <div className="mt-7 border-t pt-5 text-sm" style={{ borderColor: 'var(--cosmos-divider)' }}>
        <Link href="/space/" className="font-bold otya-muted">Return to Otya Space</Link>
      </div>
    </section>
  </main>
}
