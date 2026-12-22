import test from 'node:test'
import assert from 'node:assert/strict'
import { mountVerificationWidget } from '../src/lib/turnstile-widget.mjs'
function setup() {
  const events = [], removals = [], host = { cleared: 0, replaceChildren() { this.cleared++ } }
  let options
  const api = { render(el, config) { assert.equal(el, host); options = config; return 'widget-1' }, remove(id) { removals.push(id) } }
  const dispose = mountVerificationWidget(api, host, 'site-key', (...args) => events.push(args))
  return { events, removals, host, options, dispose }
}
test('challenge starts unverified, accepts a token, and clears it on expiry', () => {
  const f = setup()
  f.options.callback('test-token')
  f.options['expired-callback']()
  assert.deepEqual(f.events, [['loading',''],['ready','test-token'],['loading','']])
})
test('provider failures and timeouts never retain a token; empty tokens fail closed', () => {
  const f = setup()
  f.options.callback('test-token')
  f.options['error-callback']()
  f.options['timeout-callback']()
  f.options.callback('')
  assert.deepEqual(f.events.slice(-3), [['error',''],['error',''],['error','']])
})
test('unmount removes provider widget once and ignores stale callbacks', () => {
  const f = setup()
  f.dispose(); f.dispose()
  f.options.callback('late-token')
  assert.deepEqual(f.events, [['loading','']])
  assert.deepEqual(f.removals, ['widget-1'])
  assert.equal(f.host.cleared, 1)
})
test('provider render failure is recoverable and fail-closed', () => {
  const events = []
  const host = {replaceChildren() {}}
  const dispose = mountVerificationWidget({render(){throw Error('render failed')},remove(){}},host,'site-key',(...args)=>events.push(args))
  assert.deepEqual(events,[['loading',''],['error','']])
  dispose()
})
