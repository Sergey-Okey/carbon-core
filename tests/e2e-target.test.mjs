import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveE2ETarget } from './support/e2e-target.mjs'

test('E2E target defaults to loopback and accepts local IPv4, IPv6 and localhost', () => {
  assert.equal(resolveE2ETarget(undefined), 'http://127.0.0.1:3005')
  for (const url of ['http://127.0.0.1:9999', 'https://localhost:3005', 'http://[::1]:3005']) {
    assert.equal(resolveE2ETarget(url), url)
  }
})

test('E2E non-loopback target requires deliberate opt-in', () => {
  for (const url of ['https://cof-board.com', 'https://127.0.0.1.example.invalid', 'http://192.168.1.1']) {
    assert.throws(() => resolveE2ETarget(url), /require a loopback target/)
    assert.throws(() => resolveE2ETarget(url, 'true'), /require a loopback target/)
  }
  assert.equal(resolveE2ETarget('https://staging.example.invalid', '1'), 'https://staging.example.invalid')
})

test('E2E target rejects malformed URL, non-HTTP protocol and embedded credentials even with opt-in', () => {
  for (const url of ['not-a-url', 'file:///tmp/test', 'ftp://localhost', 'http://name:password@localhost:3005']) {
    assert.throws(() => resolveE2ETarget(url, '1'), /COF_E2E_BASE_URL/)
  }
})
