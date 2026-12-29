import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('retired media is handled before public UI by the neutral 410 responder', () => {
  const retired = read('src/lib/retired-media.mjs')
  assert.match(retired,/status: 410/)
  assert.doesNotMatch(retired,/Download Omy Play|href="\/download\/omy-play"/)
})

test('generic website loading stays quiet and does not expose the private assistant', () => {
  const loading = read('src/app/loading.tsx')
  assert.match(loading, />Loading<\/span>/)
  assert.match(loading, /animate-pulse/)
  assert.doesNotMatch(loading, /Otya Player/)
  assert.doesNotMatch(loading, /\bthinking\b/)
  assert.doesNotMatch(loading, /Next is getting/)
})

test('404 and error fallbacks keep current public product language', () => {
  const notFound = read('src/app/not-found.tsx')
  const errorPage = read('src/app/error.tsx')
  assert.match(notFound, /Customer services/)
  assert.ok(!notFound.includes('href="/ask"'))
  assert.doesNotMatch(notFound, />\s*(?:Open Next|Open O)\s*</i)
  assert.match(errorPage, /Try again/)
  assert.match(errorPage, /href="\/help"/)
})

test('help copy is user-facing and mobile contact cards can stack', () => {
  const help = read('src/app/help/page.tsx')
  assert.doesNotMatch(help, /use Resend only/i)
  assert.match(help, /grid sm:grid-cols-2 gap-3/)
})
