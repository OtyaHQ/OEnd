import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('shared root does not execute advertising on private routes',()=>{
  assert.doesNotMatch(read('src/app/layout.tsx'), /pagead2\.googlesyndication\.com/)
})
test('home offers honest customer navigation and skip link',()=>{
  const page=read('src/app/page.tsx')
  assert.match(page,/Otya Client information & downloads/)
  assert.doesNotMatch(page,/manage your Otya account|space\.otya\.site/)
  assert.doesNotMatch(page,/\/download\/omy-play/)
  assert.match(page,/href="#main-content"/)
  assert.match(page,/id="main-content"/)
})
test('owner assistant avoids simulated progress and checks logout response',()=>{
  const page=read('src/app/admin/ai/ConsoleClient.tsx')
  assert.doesNotMatch(page,/setInterval|stages\[|d\.detail\|\|d\.error/)
  assert.match(page,/operationPending\.current/)
  assert.match(page,/if\(!response\.ok\)throw/)
  assert.match(page,/isComposing/)
  assert.match(page,/aria-label="Message to O"/)
})
