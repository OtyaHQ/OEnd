import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('retired Next.js media routes cannot touch identity, databases or product services', () => {
  for (const path of ['omy-play/[...path]', 'bookmarks', 'equalizer']) {
    const route = readFileSync(new URL('../src/app/api/' + path + '/route.ts', import.meta.url), 'utf8')
    assert.match(route, /import \{ retiredMediaResponse \} from/)
    for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      assert.ok(route.includes('export const ' + method + ' = retiredMediaResponse'), path + ' ' + method)
    }
    assert.doesNotMatch(route, /getCloudflareContext|\.fetch\(|getDB|OMY_API|requireUser|verifyJwt/)
  }
})
