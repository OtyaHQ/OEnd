import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleDialogItems, restoreDialogTrigger } from '../src/lib/dialog-focus.mjs'

function element(overrides = {}) {
  return { tabIndex: 0, disabled: false, isConnected: true,
    getClientRects: () => [{ width: 40 }], closest: () => null,
    focus: () => assert.fail('unexpected focus'), ...overrides }
}

test('keyboard traversal excludes hidden, inert, disabled and non-tabbable controls', () => {
  const a = element(), b = element()
  const panel = { querySelectorAll: () => [a, element({tabIndex:-1}), element({disabled:true}), element({getClientRects:()=>[]}), element({closest:()=>({})}), b] }
  assert.deepEqual(visibleDialogItems(panel), [a,b])
  assert.deepEqual(visibleDialogItems(null), [])
})

test('focus restoration only targets the original connected visible trigger', () => {
  let restored = 0
  const trigger = element({focus: options => {assert.deepEqual(options,{preventScroll:true}); restored++}})
  restoreDialogTrigger(trigger)
  for (const invalid of [null,element({isConnected:false}),element({disabled:true}),element({getClientRects:()=>[]}),element({closest:()=>({})})]) restoreDialogTrigger(invalid)
  assert.equal(restored,1)
})
