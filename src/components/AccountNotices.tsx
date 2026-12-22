'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

type Session = { id: string; created_at: string; user_agent?: string | null }

export function AccountNotices({ compact = false }: { compact?: boolean }) {
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const deadline = setTimeout(() => controller.abort(), 8000)
    setLoading(true); setSessionError(false)
    setSessions([])
    async function load() {
      const results = await Promise.allSettled([
        fetch('/api/account-session/sessions', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
          .then(async response => {
            if (!response.ok) throw new Error('session unavailable')
            const data = await response.json() as { sessions?: Session[] }
            if (!Array.isArray(data.sessions)) throw new Error('invalid sessions')
            return data.sessions.filter(item => item && typeof item.id === 'string' && typeof item.created_at === 'string')
          }),
      ])
      if (!active) return
      const [signIns] = results
      if (signIns.status === 'fulfilled') setSessions(signIns.value)
      else setSessionError(true)
      setLoading(false)
    }
    void load().finally(() => clearTimeout(deadline))
    return () => { active = false; clearTimeout(deadline); controller.abort() }
  }, [attempt])

  if (loading) return <p role="status" className="py-4 text-base otya-muted">Loading notices…</p>
  const recent = [...sessions].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, compact ? 2 : 10)
  return <div className="space-y-5 text-base leading-7">
    <section>
      <h2 className="font-bold">Recent sign-ins</h2>
      <p className="text-sm otya-muted">Based on your current account sessions.</p>
      {sessionError ? <p role="alert">Your sign-ins could not be loaded. Please try again.</p> : recent.length === 0 ? <p className="otya-muted">No current sessions to show.</p> : <ul className="divide-y divide-[color:var(--cosmos-divider)]">
        {recent.map(session => <li key={session.id} className="py-3"><p className="font-semibold">{deviceLabel(session.user_agent)}</p><p className="text-sm otya-muted">Signed in {dateLabel(session.created_at)}</p></li>)}
      </ul>}
      <Link href="/account/devices/" className="inline-flex min-h-11 items-center underline">Review signed-in devices</Link>
    </section>
    {sessionError && <button type="button" onClick={() => setAttempt(value => value + 1)} className="cosmos-button min-h-11 px-5 font-semibold">Try again</button>}
  </div>
}

function dateLabel(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'at an unknown time' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
function deviceLabel(agent?: string | null) {
  if (/Android/i.test(agent || '')) return 'Android device'
  if (/iPhone|iPad/i.test(agent || '')) return 'Apple device'
  return 'Otya account session'
}
