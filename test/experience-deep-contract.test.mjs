import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, readdirSync } from 'node:fs'
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('shared root does not execute advertising on private routes',()=>{
  assert.doesNotMatch(read('src/app/layout.tsx'), /pagead2\.googlesyndication\.com/)
})
test('home offers honest customer navigation and skip link',()=>{
  const page=read('src/app/page.tsx')
  assert.match(page,/Otya Client information & downloads/)
  assert.doesNotMatch(page,/manage your Otya account|space\.otya\.site/)
  assert.doesNotMatch(page,/\/download\/omy-play/)
  assert.match(read('src/components/SiteNav.tsx'),/href="#main-content"/)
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

test('all public pages using SiteNav have one shared keyboard bypass and focusable main landmark',()=>{
  const nav=read('src/components/SiteNav.tsx')
  assert.equal([...nav.matchAll(/href="#main-content"/g)].length,1)
  assert.match(nav,/focus:not-sr-only[^"]*focus:fixed[^"]*focus:z-\[80\]/)
  const root=fileURLToPath(new URL('../src/app',import.meta.url))
  function walk(dir){
    return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
      const full=join(dir,entry.name)
      return entry.isDirectory()?walk(full):full.endsWith('.tsx')?[full]:[]
    })
  }
  let count=0
  for(const path of walk(root)){
    const page=readFileSync(path,'utf8')
    if(!/<SiteNav\s*\/>/.test(page))continue
    count++
    assert.equal([...page.matchAll(/id="main-content"/g)].length,1,path)
    const main=page.match(/<main\b[^>]*>/)?.[0]??''
    assert.match(main,/id="main-content"/,path)
    assert.match(main,/tabIndex=\{-1\}/,path)
    assert.match(main,/scroll-mt-20/,path)
    assert.doesNotMatch(page,/href="#main-content"/,path)
  }
  assert.ok(count>=17,'All current public navigation pages must be tested')
})
