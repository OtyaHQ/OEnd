// Read-only validation can use public repo source, but never authorizes deployment.
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const owner = 355338870
export const repositories = {
  'OtyaHQ/OPoint': 1423775629,
  'OtyaHQ/Omy': 1261223500,
}

export async function checkAccess(hasDedicatedToken, fetcher = fetch) {
  if (hasDedicatedToken) return { ready: true, release_ready: true }
  try {
    for (const [name, id] of Object.entries(repositories)) {
      const response = await fetcher('https://api.github.com/repos/' + name, {
        headers: { Accept: 'application/vnd.github+json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) return { ready: false, release_ready: false }
      const data = await response.json()
      if (data.full_name !== name || data.id !== id || data.owner?.id !== owner ||
          data.visibility !== 'public' || data.private !== false ||
          data.archived !== false || data.default_branch !== 'main') {
        return { ready: false, release_ready: false }
      }
    }
    return { ready: true, release_ready: false }
  } catch {
    return { ready: false, release_ready: false }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await checkAccess(Boolean(process.env.CROSS_REPO_READ_TOKEN))
  appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(result).map(([key, value]) => key + '=' + value + '\n').join(''))
  if (!result.ready) {
    console.log('::notice::Cross-repository validation unavailable; configure the dedicated Contents: read token. Production remains blocked.')
  } else if (!result.release_ready) {
    console.log('::notice::Both fixed repositories are verified public. Read-only CI validation enabled; coordinated production release still requires the dedicated read token.')
  }
}
