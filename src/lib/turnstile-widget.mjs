// Keep provider widget callbacks scoped to their mounted instance.
// A removed or expired challenge can never mark a newer form as verified.
export function mountVerificationWidget(api, host, siteKey, onState) {
  let disposed = false
  const emit = (status, token = '') => {
    if (!disposed) onState(status, token)
  }
  emit('loading')
  let widgetId
  try {
    widgetId = api.render(host, {
      sitekey: siteKey,
      theme: 'auto',
      size: 'flexible',
      callback: token => {
        if (typeof token === 'string' && token.length > 0) emit('ready', token)
        else emit('error')
      },
      'expired-callback': () => emit('loading'),
      'timeout-callback': () => emit('error'),
      'error-callback': () => { emit('error'); return false },
    })
    if (typeof widgetId !== 'string' || !widgetId) emit('error')
  } catch {
    emit('error')
  }
  return () => {
    if (disposed) return
    disposed = true
    // The provider maintains state beyond the DOM. Do not merely delete its iframe.
    if (typeof widgetId === 'string' && widgetId) {
      try { api.remove(widgetId) } catch { /* host cleanup still runs */ }
    }
    host.replaceChildren()
  }
}
