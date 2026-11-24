import test from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedSameOriginBrowserRequest } from '../src/lib/browser-origin-policy.mjs'

const origin = 'https://space.otya.site'

test('allows safe same-origin and direct browser navigations', () => {
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'GET', origin, requestOrigin: origin, secFetchSite: 'same-origin',
  }), true)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'GET', origin: null, requestOrigin: origin, secFetchSite: 'none',
  }), true)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'GET', origin: null, requestOrigin: origin, secFetchSite: null,
  }), true)
})

test('mutations require an exact Origin and same-origin fetch metadata', () => {
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'POST', origin, requestOrigin: origin, secFetchSite: 'same-origin',
  }), true)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'PATCH', origin, requestOrigin: origin, secFetchSite: 'same-origin',
  }), true)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'DELETE', origin, requestOrigin: origin, secFetchSite: 'same-origin',
  }), true)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'POST', origin: null, requestOrigin: origin, secFetchSite: 'same-origin',
  }), false)
})

test('rejects sibling same-site origins and cross-site requests', () => {
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'POST', origin: 'https://evil.otya.site', requestOrigin: origin, secFetchSite: 'same-site',
  }), false)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'GET', origin: null, requestOrigin: origin, secFetchSite: 'same-site',
  }), false)
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'POST', origin: 'https://attacker.invalid', requestOrigin: origin, secFetchSite: 'cross-site',
  }), false)
})

test('rejects unsupported methods and incomplete origin context', () => {
  for (const method of ['PUT', 'OPTIONS', 'TRACE', 'CONNECT']) {
    assert.equal(isAllowedSameOriginBrowserRequest({
      method, origin, requestOrigin: origin, secFetchSite: 'same-origin',
    }), false)
  }
  assert.equal(isAllowedSameOriginBrowserRequest({
    method: 'POST', origin, requestOrigin: '', secFetchSite: 'same-origin',
  }), false)
})
