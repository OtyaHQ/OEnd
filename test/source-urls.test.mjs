import test from 'node:test'
import assert from 'node:assert/strict'
import { hasSourceUrl, hasSourceUrlPrefix, hasSourceOrigin } from './support/source-urls.mjs'

test('source checks use parsed URLs, not lookalike domains or partial paths', () => {
  const expected = 'https://example.com/a'
  assert.equal(hasSourceUrl('fetch("https://example.com/a")', expected), true)
  assert.equal(hasSourceUrl('fetch("https://example.com/ab")', expected), false)
  assert.equal(hasSourceUrl('https://example.com.invalid/a', expected), false)
  assert.equal(hasSourceOrigin('https://example.com.invalid/a', expected), false)
  assert.equal(hasSourceOrigin('https://example.com/a', expected), true)
  assert.equal(hasSourceUrlPrefix('https://example.com/a/item', expected + '/'), true)
  assert.equal(hasSourceUrlPrefix('https://example.com.invalid/a/item', expected + '/'), false)
})
