'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'

type DevClient = {
  client_id: string
  client_name: string
  redirect_uris: string[]
  scopes: string[]
  environment: string
  status: string
  created_at: number
}
type DevGrant = {
  grant_id: string
  client_name: string
  resource: string
  scopes: string[]
  status: string
  consented_at: number
  revoked_at?: number | null
}

async function accountFetch(path: string, init?: RequestInit) {
  return fetch('/api/account-session/' + path, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...(init?.headers || {}) },
  })
}

export default function DeveloperConnectionsPage() {
  const [clients, setClients] = useState<DevClient[]>([])
  const [grants, setGrants] = useState<DevGrant[]>([])
  const [name, setName] = useState('')
  const [redirects, setRedirects] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [clientResponse, grantResponse] = await Promise.all([
        accountFetch('mcp/clients'),
        accountFetch('mcp/grants'),
      ])
      const clientData = await clientResponse.json().catch(() => ({}))
      const grantData = await grantResponse.json().catch(() => ({}))
      if (clientResponse.status === 401 || grantResponse.status === 401) {
        window.location.replace('/sign-in?next=' + encodeURIComponent('/developer-connections'))
        return
      }
      if (!clientResponse.ok || !grantResponse.ok) {
        throw new Error(String(clientData.error || grantData.error || 'Developer connections are not available yet.'))
      }
      setClients(Array.isArray(clientData.clients) ? clientData.clients : [])
      setGrants(Array.isArray(grantData.grants) ? grantData.grants : [])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load developer connections.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function createClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const redirectUris = redirects.split(/[\r\n,]+/).map(value => value.trim()).filter(Boolean)
    try {
      const result = await accountFetch('mcp/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_name: name.trim(), redirect_uris: redirectUris, scopes: ['status:read'] }),
      })
      const data = await result.json().catch(() => ({}))
      if (!result.ok) throw new Error(String(data.error || 'The application could not be registered.'))
      setName('')
      setRedirects('')
      setNotice('Development application registered. Copy its client ID into your MCP client configuration.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The application could not be registered.')
    } finally {
      setSaving(false)
    }
  }

  async function revokeClient(clientId: string) {
    if (!window.confirm('Revoke this development application and all of its grants?')) return
    setError('')
    setNotice('')
    try {
      const result = await accountFetch('mcp/clients/' + encodeURIComponent(clientId), { method: 'DELETE' })
      const data = await result.json().catch(() => ({}))
      if (!result.ok) throw new Error(String(data.error || 'The application could not be revoked.'))
      setNotice('Application revoked. Its active tokens and grants have been invalidated.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The application could not be revoked.')
    }
  }

  async function revokeGrant(grantId: string) {
    if (!window.confirm('Revoke this application’s Otya access grant?')) return
    setError('')
    setNotice('')
    try {
      const result = await accountFetch('mcp/grants/' + encodeURIComponent(grantId), { method: 'DELETE' })
      const data = await result.json().catch(() => ({}))
      if (!result.ok) throw new Error(String(data.error || 'The access grant could not be revoked.'))
      setNotice('Access grant revoked.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The access grant could not be revoked.')
    }
  }

  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-7">
    <div className="mb-7">
      <Link href="/space/" className="text-sm font-bold otya-muted">← Otya Space</Link>
      <div className="mt-5 text-[11px] font-black uppercase tracking-[.16em] otya-muted">Otya Cloud Connector</div>
      <h1 className="mt-2 text-3xl font-black tracking-[-.04em]">Developer connections</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 otya-muted">Register development applications, review permissions granted to connected clients, and revoke access. Production apps and administrative scopes are not available here.</p>
    </div>

    <section className="rounded-[24px] border p-5 sm:p-7" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
      <h2 className="text-lg font-black">Register a development application</h2>
      <p className="mt-2 text-sm leading-6 otya-muted">The first development permission is <code>status:read</code>. Register the exact callback URL supplied by your MCP client. Public clients do not receive a client secret.</p>
      <form className="mt-5 grid gap-4" onSubmit={createClient}>
        <label className="grid gap-2 text-sm font-bold">
          Application name
          <input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={80} className="min-h-11 rounded-xl border bg-transparent px-3" style={{ borderColor: 'var(--cosmos-divider)' }} placeholder="My MCP application" />
        </label>
        <label className="grid gap-2 text-sm font-bold">
          Redirect URI(s)
          <textarea value={redirects} onChange={event => setRedirects(event.target.value)} required rows={3} className="rounded-xl border bg-transparent p-3 font-mono text-xs" style={{ borderColor: 'var(--cosmos-divider)' }} placeholder={'https://app.example.com/oauth/callback\nhttp://localhost:3000/callback'} />
          <span className="text-xs font-normal otya-muted">One exact URI per line. HTTPS is required except for loopback development callbacks.</span>
        </label>
        <div><button disabled={saving} className="cosmos-button min-h-11 rounded-xl px-5 text-sm font-black disabled:opacity-50">{saving ? 'Registering…' : 'Register development app'}</button></div>
      </form>
    </section>

    {error && <div role="alert" className="mt-5 rounded-xl border border-red-500/25 p-3 text-sm text-red-700 dark:text-red-200">{error}</div>}
    {notice && <div role="status" className="mt-5 rounded-xl border p-3 text-sm" style={{ borderColor: 'var(--cosmos-divider)' }}>{notice}</div>}

    <section className="mt-8">
      <h2 className="text-xl font-black">Your development applications</h2>
      {loading && <p className="mt-4 text-sm otya-muted">Loading applications…</p>}
      {!loading && clients.length === 0 && <p className="mt-4 text-sm otya-muted">No development applications are registered.</p>}
      <div className="mt-4 grid gap-3">
        {clients.map(client => <article key={client.client_id} className="rounded-2xl border p-4" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="font-black">{client.client_name}</h3><p className="mt-1 break-all font-mono text-xs otya-muted">{client.client_id}</p></div>
            <span className="rounded-full border px-3 py-1 text-xs font-bold" style={{ borderColor: 'var(--cosmos-divider)' }}>{client.environment} · {client.status}</span>
          </div>
          <div className="mt-3 text-xs otya-muted">Scopes: {client.scopes.join(', ')}</div>
          <ul className="mt-2 space-y-1 break-all font-mono text-xs">{client.redirect_uris.map(uri => <li key={uri}>{uri}</li>)}</ul>
          {client.status === 'active' && <button type="button" onClick={() => void revokeClient(client.client_id)} className="otya-quiet-button mt-4 min-h-10 rounded-lg px-3 text-xs font-black">Revoke application</button>}
        </article>)}
      </div>
    </section>

    <section className="mt-8">
      <h2 className="text-xl font-black">Access grants</h2>
      <p className="mt-2 text-sm otya-muted">These are applications you have approved through Otya’s consent screen.</p>
      <div className="mt-4 grid gap-3">
        {grants.map(grant => <article key={grant.grant_id} className="rounded-2xl border p-4" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="font-black">{grant.client_name}</h3><p className="mt-1 break-all text-xs otya-muted">{grant.resource}</p></div>
            <span className="rounded-full border px-3 py-1 text-xs font-bold" style={{ borderColor: 'var(--cosmos-divider)' }}>{grant.status}</span>
          </div>
          <p className="mt-3 text-xs otya-muted">Permissions: {grant.scopes.join(', ')}</p>
          {grant.status === 'active' && <button type="button" onClick={() => void revokeGrant(grant.grant_id)} className="otya-quiet-button mt-4 min-h-10 rounded-lg px-3 text-xs font-black">Revoke access</button>}
        </article>)}
      </div>
    </section>
  </main>
}
