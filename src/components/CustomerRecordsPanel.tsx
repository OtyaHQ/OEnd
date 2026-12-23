'use client'

import { useEffect, useState } from 'react'

type Notice = { id: string; text: string; read: boolean }
type StoredObject = { id: string; bytes: number }
type Mode = 'storage' | 'notices'
const validId = /^[A-Za-z0-9_-]{1,96}$/

async function recordsFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body) headers.set('Content-Type', 'application/json')
  return fetch('/api/customer-records/' + path, {
    ...init, headers, credentials: 'same-origin', cache: 'no-store',
    redirect: 'error', signal: init.signal ?? AbortSignal.timeout(8000),
  })
}

export function CustomerRecordsPanel({ mode }: { mode: Mode }) {
  const [availability, setAvailability] = useState<'checking' | 'hidden' | 'available' | 'error'>('checking')
  const [attempt, setAttempt] = useState(0)
  const [notices, setNotices] = useState<Notice[]>([])
  const [objects, setObjects] = useState<StoredObject[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [id, setId] = useState('')
  const [content, setContent] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const deadline = setTimeout(() => controller.abort(), 8000)
    let active = true
    async function load() {
      try {
        const response = await recordsFetch('capabilities', { signal: controller.signal })
        if (!active) return
        if (response.status === 404) { setAvailability('hidden'); return }
        if (!response.ok) throw new Error('unavailable')
        const capability = await response.json()
        if (capability.mode !== 'synthetic-rehearsal' || capability.objects !== true || capability.notices !== true || capability.maxObjectBytes !== 16384) throw new Error('unavailable')
        if (mode === 'notices') {
          const result = await recordsFetch('notices', { signal: controller.signal })
          if (!result.ok) throw new Error('unavailable')
          const data = await result.json()
          if (!Array.isArray(data.notices)) throw new Error('unavailable')
          if (active) setNotices(data.notices)
        }
        if (mode === 'storage') {
          const result = await recordsFetch('objects', { signal: controller.signal })
          if (!result.ok) throw new Error('unavailable')
          const data = await result.json()
          if (!Array.isArray(data.objects)) throw new Error('unavailable')
          if (active) { setObjects(data.objects); setNextCursor(data.nextCursor) }
        }
        if (active) setAvailability('available')
      } catch { if (active) setAvailability('error') }
      finally { clearTimeout(deadline) }
    }
    void load()
    return () => { active = false; clearTimeout(deadline); controller.abort() }
  }, [mode, attempt])

  async function objectAction(write: boolean) {
    if (busy || !validId.test(id)) return
    setBusy(true); setStatus('')
    try {
      const bytes = new TextEncoder().encode(content)
      if (write && bytes.length > 16384) { setStatus('Text must be 16 KiB or less.'); return }
      const response = await recordsFetch('objects/' + encodeURIComponent(id), write ? {
        method: 'POST', body: JSON.stringify({ data: btoa(String.fromCharCode(...bytes)) }),
      } : {})
      if (response.status === 409) { setStatus('This record ID already contains different data. Choose a new ID.'); return }
      if (!response.ok) { setStatus(response.status === 404 ? 'Record not found.' : 'Record service unavailable.'); return }
      if (!write) {
        const result = await response.json()
        if (typeof result.data !== 'string') throw new Error('invalid object')
        const decoded = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(result.data), c => c.charCodeAt(0)))
        setContent(decoded)
      }
      setStatus(write ? 'Synthetic record saved.' : 'Synthetic record loaded.')
      if (write) setAttempt(value => value + 1)
    } catch { setStatus('Could not complete the request.') }
    finally { setBusy(false) }
  }

  async function deleteRecord() {
    if (busy || !confirmDelete || !validId.test(id)) return
    setBusy(true); setStatus(''); setConfirmDelete(false)
    try {
      const response = await recordsFetch('objects/' + encodeURIComponent(id), { method: 'DELETE' })
      if (!response.ok) { setStatus(response.status === 404 ? 'Record not found.' : 'Could not delete the record.'); return }
      setContent(''); setId(''); setStatus('Synthetic record deleted. Its ID cannot be reused.')
      setAttempt(value => value + 1)
    } catch { setStatus('Could not confirm deletion. Check the record list before retrying.') }
    finally { setBusy(false) }
  }

  async function loadMore() {
    if (busy) return
    const cursor = mode === 'storage' ? nextCursor : notices.at(-1)?.id
    if (!cursor) return
    setBusy(true); setStatus('')
    try {
      const response = await recordsFetch((mode === 'storage' ? 'objects' : 'notices') + '?after=' + encodeURIComponent(cursor))
      if (!response.ok) throw new Error('unavailable')
      const result = await response.json()
      if (mode === 'storage') {
        if (!Array.isArray(result.objects)) throw new Error('unavailable')
        setObjects(current => [...current, ...result.objects]); setNextCursor(result.nextCursor)
      } else {
        if (!Array.isArray(result.notices)) throw new Error('unavailable')
        if (!result.notices.length) setStatus('No more notices.')
        setNotices(current => [...current, ...result.notices])
      }
    } catch { setStatus('Could not load more items.') }
    finally { setBusy(false) }
  }

  async function markRead(notice: Notice) {
    if (busy || notice.read) return
    setBusy(true); setStatus('')
    try {
      const response = await recordsFetch('notices/' + encodeURIComponent(notice.id), { method: 'POST' })
      if (!response.ok) throw new Error('unavailable')
      setNotices(current => current.map(item => item.id === notice.id ? { ...item, read: true } : item))
    } catch { setStatus('Could not mark this notice as read.') }
    finally { setBusy(false) }
  }

  if (availability === 'checking' || availability === 'hidden') return null
  return <section className="rounded-2xl border p-5 sm:p-6 space-y-4" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
    <h2 className="text-xl font-bold">{mode === 'storage' ? 'Independent storage rehearsal' : 'Independent notices rehearsal'}</h2>
    {availability === 'error' ? <>
      <p role="alert" className="text-sm otya-muted">The rehearsal service is unavailable. Existing account data has not changed.</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)} className="cosmos-button min-h-11 px-4 font-semibold">Try again</button>
    </> : <>
      <p className="text-sm leading-6 otya-muted">Use synthetic test data only. This is not live customer storage.</p>
      {mode === 'storage' ? <div className="grid gap-3">
        <label className="text-sm font-semibold">Record ID
          <input value={id} onChange={event => { setId(event.target.value); setConfirmDelete(false) }} disabled={busy} maxLength={96} autoComplete="off" className="mt-1 w-full rounded-xl border bg-transparent px-3 py-2" />
        </label>
        <label className="text-sm font-semibold">Test text
          <textarea rows={4} value={content} onChange={event => setContent(event.target.value)} maxLength={16384} className="mt-1 w-full rounded-xl border bg-transparent px-3 py-2" />
        </label>
        <p className="text-xs otya-muted">Records are immutable in this rehearsal. Use a new ID for different text.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || !validId.test(id)} onClick={() => void objectAction(true)} className="cosmos-button min-h-11 px-4 font-semibold disabled:opacity-50">Save test record</button>
          <button type="button" disabled={busy || !validId.test(id)} onClick={() => void objectAction(false)} className="otya-quiet-button min-h-11 px-4 font-semibold disabled:opacity-50">Load test record</button>
          <button type="button" disabled={busy || !validId.test(id)} onClick={() => setConfirmDelete(true)} className="otya-quiet-button min-h-11 px-4 font-semibold disabled:opacity-50">Delete test record</button>
        </div>
        {confirmDelete && <div className="rounded-xl border p-3 space-y-2">
          <p>Delete test record {id}? Its ID cannot be reused. Existing backup copies are not erased.</p>
          <button type="button" disabled={busy} onClick={() => void deleteRecord()} className="otya-quiet-button min-h-11 px-4 font-semibold">Confirm deletion</button>
          <button type="button" onClick={() => setConfirmDelete(false)} className="otya-quiet-button min-h-11 px-4">Cancel</button>
        </div>}
        <h3 className="font-semibold">Saved test records</h3>
        {objects.length === 0 ? <p className="text-sm otya-muted">No test records saved.</p> : <ul className="divide-y divide-[color:var(--cosmos-divider)]">
          {objects.map(item => <li key={item.id} className="flex items-center justify-between py-2 gap-3">
            <button type="button" disabled={busy} onClick={() => { setId(item.id); setContent(''); setConfirmDelete(false) }} className="text-left underline break-all">{item.id}</button>
            <span className="text-xs otya-muted shrink-0">{item.bytes} bytes</span>
          </li>)}
        </ul>}
        {nextCursor && <button type="button" disabled={busy} onClick={() => void loadMore()} className="otya-quiet-button min-h-11 px-4">Load more records</button>}
      </div> : <>
        {notices.length === 0 ? <p className="text-sm otya-muted">No independent test notices.</p> : <ul className="divide-y divide-[color:var(--cosmos-divider)]">
          {notices.map(notice => <li key={notice.id} className="flex items-start justify-between gap-3 py-3"><p className="break-words text-sm">{notice.text}</p>{notice.read ? <span className="text-xs otya-muted">Read</span> : <button type="button" disabled={busy} onClick={() => void markRead(notice)} className="otya-quiet-button min-h-10 shrink-0 px-3 text-xs font-bold">Mark read</button>}</li>)}
        </ul>}
        {notices.length >= 25 && <button type="button" disabled={busy} onClick={() => void loadMore()} className="otya-quiet-button min-h-11 px-4">Load more notices</button>}
      </>}
      {status && <p role="status" className="text-sm">{status}</p>}
    </>}
  </section>
}
