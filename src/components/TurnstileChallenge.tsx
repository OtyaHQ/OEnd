'use client'

import { useEffect, useRef, useState } from 'react'
import { mountVerificationWidget } from '../lib/turnstile-widget.mjs'

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: {
        sitekey: string
        theme?: 'dark' | 'light' | 'auto'
        size?: 'normal' | 'compact' | 'flexible'
        callback: (token: string) => void
        'expired-callback'?: () => void
        'timeout-callback'?: () => void
        'error-callback'?: () => boolean | void
      }) => string
      remove: (widgetId: string) => void
    }
  }
}

type Props = {
  onTokenChange: (token: string) => void
  resetKey?: number
  className?: string
}
type Config = { turnstile?: boolean; siteKey?: string }
type Status = 'loading' | 'ready' | 'error'

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPending: Promise<void> | undefined

function loadSecurityScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  if (scriptPending) return scriptPending
  scriptPending = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-otya-turnstile]')
    const script = existing ?? document.createElement('script')
    let timer: ReturnType<typeof setTimeout>
    const cleanup = () => {
      clearTimeout(timer)
      script.removeEventListener('load', ready)
      script.removeEventListener('error', failed)
    }
    const failed = () => {
      cleanup()
      script.remove()
      reject(new Error('Security verification could not load.'))
    }
    const ready = () => {
      if (!window.turnstile) { failed(); return }
      cleanup()
      resolve()
    }
    timer = setTimeout(failed, 15_000)
    script.addEventListener('load', ready, { once: true })
    script.addEventListener('error', failed, { once: true })
    if (!existing) {
      script.src = SCRIPT_SRC
      script.async = true
      script.defer = true
      script.dataset.otyaTurnstile = 'true'
      document.head.appendChild(script)
    }
  }).catch(error => {
    scriptPending = undefined
    throw error
  })
  return scriptPending
}

export function TurnstileChallenge({ onTokenChange, resetKey = 0, className = '' }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [retry, setRetry] = useState(0)
  const tokenChangeRef = useRef(onTokenChange)
  useEffect(() => { tokenChangeRef.current = onTokenChange }, [onTokenChange])

  useEffect(() => {
    let cancelled = false
    let dispose: (() => void) | undefined
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    setStatus('loading')
    tokenChangeRef.current('')
    const update = (next: Status, token = '') => {
      if (!cancelled) {
        setStatus(next)
        tokenChangeRef.current(token)
      }
    }
    void (async () => {
      try {
        const response = await fetch('/api/security/turnstile/config', {
          cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
        })
        const data = await response.json().catch(() => ({})) as Config
        if (!response.ok || data.turnstile !== true || typeof data.siteKey !== 'string' || !data.siteKey.trim()) {
          throw new Error('Security verification is unavailable.')
        }
        clearTimeout(timeout)
        await loadSecurityScript()
        if (cancelled || !hostRef.current || !window.turnstile) return
        dispose = mountVerificationWidget(window.turnstile, hostRef.current, data.siteKey.trim(), update)
      } catch {
        update('error')
      } finally {
        clearTimeout(timeout)
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(timeout)
      dispose?.()
    }
  }, [resetKey, retry])

  return <div className={`otya-turnstile-shell ${className}`}>
    <div className="flex items-start gap-3">
      <span className="otya-security-badge" aria-hidden="true">{status === 'ready' ? '✓' : '•'}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-black">Security check</p>
        <p className="mt-0.5 text-xs leading-5 otya-muted">Complete this check to protect your account and continue.</p>
      </div>
    </div>
    <div ref={hostRef} className="mt-3 min-h-[65px] w-full overflow-hidden rounded-xl" aria-label="Otya security verification" />
    {status === 'loading' && <p role="status" className="mt-2 text-xs otya-muted">Waiting for the security check.</p>}
    {status === 'ready' && <p role="status" className="mt-2 text-xs otya-muted">Security check complete.</p>}
    {status === 'error' && <div className="mt-2 space-y-2">
      <p role="alert" className="text-xs text-[color:var(--cosmos-error)]">The security check could not finish. Complete the check before continuing. Try again when you’re connected.</p>
      <button type="button" className="min-h-11 rounded-xl border px-3 text-sm font-semibold" onClick={() => {
        tokenChangeRef.current('')
        setStatus('loading')
        setRetry(value => value + 1)
      }}>Try security check again</button>
    </div>}
  </div>
}
