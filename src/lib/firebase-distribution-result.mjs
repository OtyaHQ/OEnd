// Firebase's upload is a long-running operation; a successful submission
// is not proof of a completed release or accepted tester distribution.
const API = 'https://firebaseappdistribution.googleapis.com'
const validSegment = value => /^[A-Za-z0-9._~-]+$/.test(value) && value !== '.' && value !== '..'

function sameResource(parent, name, operation = false) {
  if (typeof name !== 'string' || !name.startsWith(parent + '/releases/')) return false
  const pieces = name.slice((parent + '/releases/').length).split('/')
  return operation
    ? pieces.length === 3 && validSegment(pieces[0]) && pieces[1] === 'operations' && validSegment(pieces[2])
    : pieces.length === 1 && validSegment(pieces[0])
}

export async function distributeFirebaseTestBuild(
  { parent, accessToken, apkBody, fileName, releaseNotes, testers },
  request = fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
) {
  if (!/^projects\/[0-9]+\/apps\/[A-Za-z0-9:_-]+$/.test(parent)) throw new Error('Invalid Firebase app configuration')
  const headers = { Authorization: 'Bearer ' + accessToken }
  const call = (suffix, options = {}, timeout = 20_000) => request(API + suffix, {
    ...options, redirect: 'error', signal: AbortSignal.timeout(timeout),
    headers: { ...headers, ...options.headers },
  })
  const initial = await call('/upload/v1/' + parent + '/releases:upload', {
    method: 'POST', body: apkBody,
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'X-Goog-Upload-Protocol': 'raw',
      'X-Goog-Upload-File-Name': fileName,
    },
  }, 60_000)
  if (!initial.ok) throw new Error('Firebase upload rejected (HTTP ' + initial.status + ')')
  let operation = await initial.json()
  const result = (status, extra = {}) => ({ configured: true, mirrored: false, status, ...extra })
  for (let attempt = 0; operation?.done !== true && !operation?.error && attempt < 8; attempt++) {
    if (!sameResource(parent, operation?.name, true)) return result('upload-unconfirmed')
    await sleep(1000 + attempt * 500)
    try {
      const poll = await call('/v1/' + operation.name)
      if (!poll.ok) return result('upload-pending', { pending: true })
      const next = await poll.json()
      if (!next || (next.name && next.name !== operation.name)) return result('upload-unconfirmed')
      operation = next
    } catch {
      return result('upload-pending', { pending: true })
    }
  }
  if (operation?.error) return result('upload-failed')
  if (operation?.done !== true) return result('upload-pending', { pending: true })
  const releaseName = operation.response?.release?.name
  if (!sameResource(parent, releaseName)) return result('upload-unconfirmed')

  let notesStatus = 'unconfirmed'
  try {
    const notes = await call('/v1/' + releaseName + '?updateMask=releaseNotes.text', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: releaseName, releaseNotes: { text: releaseNotes.slice(0, 10_000) } }),
    })
    notesStatus = notes.ok ? 'accepted' : 'rejected'
  } catch { /* no claim of acceptance */ }

  let distributionStatus = 'not-requested'
  if (testers.length) {
    distributionStatus = 'unconfirmed'
    try {
      const distribution = await call('/v1/' + releaseName + ':distribute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testerEmails: testers }),
      }, 30_000)
      distributionStatus = distribution.ok ? 'accepted' : 'rejected'
    } catch { /* acceptance may have occurred; no automatic resend */ }
  }
  return {
    configured: true, mirrored: true, pending: false, status: 'uploaded',
    release: releaseName, notesStatus, distributionStatus, testersRequested: testers.length,
    testersAccepted: distributionStatus === 'accepted' ? testers.length : null,
  }
}

export function describeFirebaseDistribution(result) {
  if (!result.mirrored) return result.status || result.reason || 'unconfirmed'
  return 'uploaded; release notes: ' + (result.notesStatus || 'unconfirmed') +
    '; tester distribution: ' + (result.distributionStatus || 'unconfirmed') +
    '; testers requested: ' + (result.testersRequested ?? 0)
}
