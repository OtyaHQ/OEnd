import test from 'node:test'
import assert from 'node:assert/strict'
import { isSensitiveArtifactProbePath } from '../src/lib/sensitive-artifact-probe.mjs'

test('rejects database exports, backup archives and stale configuration files', () => {
  for (const path of [
    '/otya.site.sql',
    '/back.sql',
    '/blog.db',
    '/database.sqlite',
    '/database.sqlite3',
    '/backup-december-2025.zip',
    '/december-2025.zip',
    '/archive.tar.gz',
    '/dump.sql.gz',
    '/terraform.tfstate',
    '/terraform.tfstate.backup',
    '/private/id_rsa',
    '/private/credentials.json',
    '/service-account-key.json',
    '/.npmrc',
    '/.pypirc',
    '/release-signing.jks',
    '/private-key.pem',
    '/.env',
    '/.env.production',
    '/.git/config',
    '/.svn/entries',
    '/wp-admin/install.php',
    '/wp-login.php',
    '/xmlrpc.php',
    '/phpmyadmin/index.php',
  ]) {
    assert.equal(isSensitiveArtifactProbePath(path), true, path)
  }
})

test('rejects encoded sensitive suffixes and malformed path encoding', () => {
  assert.equal(isSensitiveArtifactProbePath('/export%2Esql'), true)
  assert.equal(isSensitiveArtifactProbePath('/backup%2Ezip'), true)
  assert.equal(isSensitiveArtifactProbePath('/export%252Esql'), true)
  assert.equal(isSensitiveArtifactProbePath('/%252eenv'), true)
  assert.equal(isSensitiveArtifactProbePath('/secrets%252fcredentials.json'), true)
  assert.equal(isSensitiveArtifactProbePath('/bad%2'), true)
  assert.equal(isSensitiveArtifactProbePath('/bad%00path'), true)
})

test('allows normal application paths, static assets and mobile installers', () => {
  for (const path of [
    '/',
    '/download/omy-play',
    '/apk/omy-play-latest.apk',
    '/otya-release-card.jpg',
    '/_next/static/chunks/app.js',
    '/api/v1/health',
    '/docs/',
    '/.well-known/security.txt',
    '/release/backup-guide',
  ]) {
    assert.equal(isSensitiveArtifactProbePath(path), false, path)
  }
})

test('treats invalid path input as unsafe', () => {
  assert.equal(isSensitiveArtifactProbePath(undefined), true)
  assert.equal(isSensitiveArtifactProbePath('export.sql'), true)
  assert.equal(isSensitiveArtifactProbePath('/'.padEnd(4098, 'a')), true)
})
