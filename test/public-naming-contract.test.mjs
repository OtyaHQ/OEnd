import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const constants=read('src/lib/constants.ts'), product=read('src/app/apps/page.tsx'), help=read('src/app/help/page.tsx'), admin=read('src/app/admin/ai/ConsoleClient.tsx')
const publicVisible=constants+'\n'+product+'\n'+help
test('public brand uses Otya and historical media terminology stays outside help', () => {
  assert.match(constants,/name: 'Otya'/)
  assert.match(constants,/client: 'Otya Client'/)
  assert.match(constants,/atlas: 'Atlas'/)
  assert.doesNotMatch(constants,/Omy Play/)
  assert.match(constants,/auth: 'OID'/)
  assert.match(constants,/description: 'Otya connects customers to shop services, account security and support/)
  assert.doesNotMatch(constants,/description: [^\n]*(?:Omy Play|retirement)/)
  assert.match(product,/Otya Client/)
  assert.doesNotMatch(product,/Omy Play|Download Omy Play/)
  assert.doesNotMatch(help,/Send is not connecting|Download Omy Play/)
  assert.match(help,/>Account support</)
  assert.doesNotMatch(help,/space\.otya\.site/)
})
test('consumer surfaces do not expose owner assistant entry points', () => {
  assert.doesNotMatch(product,/href="\/ask"/)
  assert.doesNotMatch(help,/href="\/ask"/)
  assert.doesNotMatch(product,/\['O',/)
  assert.doesNotMatch(help,/>O<\/a>/)
  assert.doesNotMatch(publicVisible,/name: 'OTYA'|auth: 'OTYA Account'/)
  assert.match(admin,/What should O handle\?/)
})

test('customer directory promotes real customer services without a retired media promotion', () => {
  const directory = read('src/app/apps/page.tsx')
  assert.match(directory, /Otya Client/)
  assert.doesNotMatch(directory, /Omy Play|entering retirement/)
  assert.match(directory, /OtyaBrandMark label="Otya"/)
  assert.doesNotMatch(directory, /otya-app-preview\.svg/)
  assert.doesNotMatch(directory, /nearby Transfer|space\.otya\.site\/admin\/ai|href="\/ask"/)
  assert.match(directory, /href="\/shop"/)
  assert.match(directory, /href="\/help"/)
  assert.doesNotMatch(directory, /space\.otya\.site/)
})

