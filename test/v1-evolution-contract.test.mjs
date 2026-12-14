import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const pkg = JSON.parse(read('package.json'))
const nextConfig = read('next.config.mjs')
const securityWorkflow = read('.github/workflows/security.yml')
const auditRetry = read('scripts/npm-audit-retry.mjs')

test('public server version remains Otya 1.0.0 during first-release evolution', () => {
  assert.equal(pkg.version, '1.0.0')
})

test('critical deployment stack is pinned instead of floating across deploys', () => {
  assert.equal(pkg.engines.node, '>=22 <23')
  assert.equal(pkg.dependencies.next, '16.5.1')
  assert.equal(pkg.dependencies.react, '19.3.1')
  assert.equal(pkg.dependencies['react-dom'], '19.3.1')
  assert.equal(pkg.devDependencies['@opennextjs/cloudflare'], '1.20.20')
  assert.equal(pkg.devDependencies['eslint-config-next'], '16.5.1')
  assert.equal(pkg.devDependencies.eslint, '10.16.0')
  assert.equal(pkg.devDependencies.wrangler, '4.173.1')
  assert.equal(pkg.devDependencies.typescript, '5.9.3')
  assert.equal(pkg.devDependencies.postcss, '8.5.34')
  assert.equal(pkg.overrides.postcss, '8.5.34')
  assert.equal(pkg.overrides.sharp, '0.35.5')
  assert.match(pkg.dependencies.next, /^16\./)

  for (const prefix of ['', 'auth-worker/', 'ai-worker/']) {
    const label = prefix === '' ? 'root' : prefix.slice(0, -1)
    const manifest = JSON.parse(read(`${prefix}package.json`))
    const lock = JSON.parse(read(`${prefix}package-lock.json`))
    const expectedWrangler = manifest.devDependencies?.wrangler
    assert.equal(typeof expectedWrangler, 'string', `${label} package.json must pin Wrangler`)
    assert.equal(
      lock.packages['node_modules/wrangler'].version,
      expectedWrangler,
      `${label} package-lock.json must match its package.json Wrangler pin`,
    )
  }

  for (const path of ['wrangler.toml', 'auth-worker/wrangler.toml']) {
    const config = read(path)
    assert.match(config, /compatibility_date = "2026-11-09"/)
    assert.match(config, /\[observability\.issues\]\s*enabled = true/)
    assert.match(config, /redact_query_string = true/)
  }

  const ownerRuntime = read('ai-worker/wrangler.toml')
  assert.match(ownerRuntime, /compatibility_date = "2026-11-11"/)
  assert.match(ownerRuntime, /\[observability\.issues\]\s*enabled = true/)
  assert.match(ownerRuntime, /redact_query_string = true/)
})

test('high-severity dependency audits are deployment gates', () => {
  assert.match(securityWorkflow, /npm ci --ignore-scripts/)
  assert.doesNotMatch(securityWorkflow, /--no-package-lock/)
  assert.match(
    securityWorkflow,
    /node (?:\.\.\/)?scripts\/npm-audit-retry\.mjs --audit-level=high/,
  )
  assert.match(auditRetry, /const args = \['audit'/)
  assert.match(auditRetry, /const maxAttempts = 3/)
  assert.match(
    auditRetry,
    /503 Service Unavailable\|502 Bad Gateway\|504 Gateway Timeout/,
  )
  assert.match(auditRetry, /ECONNRESET\|ETIMEDOUT\|EAI_AGAIN/)
  assert.match(auditRetry, /if \(!transient \|\| attempt === maxAttempts\)/)
  assert.match(auditRetry, /process\.exit\(result\.status \?\? 1\)/)
  assert.match(securityWorkflow, /actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\.0\.1/)
  assert.match(securityWorkflow, /actions\/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7\.1\.0/)
})

test('public web security headers keep HSTS at Cloudflare and browser isolation in app', () => {
  assert.doesNotMatch(nextConfig, /Strict-Transport-Security/)
  assert.match(nextConfig, /X-Content-Type-Options/)
  assert.match(nextConfig, /X-Permitted-Cross-Domain-Policies/)
  assert.match(nextConfig, /Cross-Origin-Opener-Policy/)
  assert.match(nextConfig, /Cross-Origin-Resource-Policy/)
  assert.match(nextConfig, /Origin-Agent-Cluster/)
  assert.match(nextConfig, /frame-ancestors 'none'/)
  assert.match(nextConfig, /object-src 'none'/)
})

test('sensitive browser surfaces remain explicitly non-cacheable', () => {
  for (const path of ['/sign-in/:path*', '/account/:path*', '/telegram-login/:path*', '/admin/:path*']) {
    assert.match(nextConfig, new RegExp(path.replace(/[.*+?^\{}$|()\[\]\\]/g, '\\$&')))
  }
  assert.match(nextConfig, /private, no-store, no-cache, max-age=0, must-revalidate/)
})
