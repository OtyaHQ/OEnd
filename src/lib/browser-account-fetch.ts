// Same-origin authenticated browser calls share safe credentials, cache and
// deadlines. Callers may supply an existing bounded cancellation signal.
export function accountFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  return fetch('/api/account-session/' + path, {
    ...init, headers, credentials: 'same-origin', cache: 'no-store',
    signal: init.signal ?? AbortSignal.timeout(10000),
  })
}
