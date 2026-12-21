// Read-only validation can use public repo source, but never authorizes deployment.
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const owner = 355338870
export const repositories = {
  'OtyaHQ/OPoint': 1423775629,
  'OtyaHQ/Omy': 1261223500,
}

export async function checkAccess(dedicatedToken, fetcher = fetch) {
  const token = typeof dedicatedToken === 'string' ? dedicatedToken.trim() : ''
  const headers = { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  const options = { headers, redirect: 'error', signal: AbortSignal.timeout(10000) }
  try {
    for (const [name, id] of Object.entries(repositories)) {
      const base = 'https://api.github.com/repos/' + name
      const response = await fetcher(base, options)
      if (!response.ok) return { ready: false, release_ready: false }
      const data = await response.json()
      if (data.full_name !== name || data.id !== id || data.owner?.id !== owner ||
          data.archived !== false || data.default_branch !== 'main' ||
          !((data.visibility === 'public' && data.private === false) ||
            (token && data.visibility === 'private' && data.private === true))) {
        return { ready: false, release_ready: false }
      }
      if (token) {
        // A configured secret is not proof of repository access. Check the
        // canonical branch with the same credential used by checkout. A
        // denied or invalid token must never set the production release gate.
        const branch = await fetcher(base + '/git/ref/heads/main', options)
        if (!branch.ok) return { ready: false, release_ready: false }
        const ref = await branch.json()
        if (ref.ref !== 'refs/heads/main' || ref.object?.type !== 'commit' ||
            !/^[a-f0-9]{40}$/.test(ref.object?.sha ?? '')) {
          return { ready: false, release_ready: false }
        }
      }
    }
    return { ready: true, release_ready: Boolean(token) }
  } catch {
    return { ready: false, release_ready: false }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await checkAccess(process.env.CROSS_REPO_READ_TOKEN)
  appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(result).map(([key, value]) => key + '=' + value + '\n').join(''))
  if (!result.ready) {
    console.log('::notice::Cross-repository validation unavailable; configure the dedicated Contents: read token. Production remains blocked.')
  } else if (!result.release_ready) {
    console.log('::notice::Both fixed repositories are verified public. Read-only CI validation enabled; coordinated production release still requires the dedicated read token.')
  }
}
