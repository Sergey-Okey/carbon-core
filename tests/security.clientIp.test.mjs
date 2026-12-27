import assert from 'node:assert/strict'
import test from 'node:test'
import { getClientIp, isPrivateAddress, resolveTrustedProxy } from '../server/utils/clientIp.ts'



function fakeEvent({ peer = '203.0.113.10', headers = {} } = {}) {
  const lower = Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])
  )
  return {
    method: 'GET',
    path: '/api/auth/login',
    headers: lower,
    context: {},
    node: {
      req: { headers: lower, socket: { remoteAddress: peer } },
      res: { setHeader() {} },
    },
  }
}

test('public peer cannot spoof the limiter key with X-Forwarded-For', () => {
  process.env.TRUSTED_PROXY = 'auto'
  const first = getClientIp(fakeEvent({ headers: { 'x-forwarded-for': '1.1.1.1' } }))
  const second = getClientIp(fakeEvent({ headers: { 'x-forwarded-for': '2.2.2.2' } }))

  assert.equal(first, '203.0.113.10')
  assert.equal(second, '203.0.113.10')
  assert.equal(first, second)
})

test('public peer keeps its own address even with X-Real-IP set', () => {
  process.env.TRUSTED_PROXY = 'auto'
  const ip = getClientIp(fakeEvent({ headers: { 'x-real-ip': '8.8.8.8' } }))
  assert.equal(ip, '203.0.113.10')
})

test('local proxy peer is trusted through X-Real-IP', () => {
  process.env.TRUSTED_PROXY = 'auto'
  const ip = getClientIp(
    fakeEvent({ peer: '127.0.0.1', headers: { 'x-real-ip': '198.51.100.7' } })
  )
  assert.equal(ip, '198.51.100.7')
})

test('appended X-Forwarded-For is read from the last hop, not the first', () => {
  process.env.TRUSTED_PROXY = 'nginx'
  const ip = getClientIp(
    fakeEvent({
      peer: '127.0.0.1',
      headers: { 'x-forwarded-for': '6.6.6.6, 198.51.100.9' },
    })
  )
  assert.equal(ip, '198.51.100.9')
})

test('TRUSTED_PROXY=none ignores every proxy header', () => {
  process.env.TRUSTED_PROXY = 'none'
  const ip = getClientIp(
    fakeEvent({ peer: '127.0.0.1', headers: { 'x-real-ip': '198.51.100.7' } })
  )
  assert.equal(ip, '127.0.0.1')
})

test('cloudflare mode uses nginx-sanitized X-Real-IP, not raw CF-Connecting-IP', () => {
  process.env.TRUSTED_PROXY = 'cloudflare'
  const ip = getClientIp(
    fakeEvent({
      peer: '10.0.0.5',
      headers: { 'cf-connecting-ip': '198.51.100.20', 'x-real-ip': '172.16.0.1' },
    })
  )
  assert.equal(ip, '172.16.0.1')
})

test('mapped IPv4 and ports are normalised', () => {
  process.env.TRUSTED_PROXY = 'auto'
  const mapped = getClientIp(
    fakeEvent({ peer: '127.0.0.1', headers: { 'x-real-ip': '::ffff:198.51.100.30' } })
  )
  const withPort = getClientIp(
    fakeEvent({ peer: '127.0.0.1', headers: { 'x-real-ip': '198.51.100.31:443' } })
  )
  assert.equal(mapped, '198.51.100.30')
  assert.equal(withPort, '198.51.100.31')
})

test('garbage proxy headers do not become the limiter key', () => {
  process.env.TRUSTED_PROXY = 'auto'
  const ip = getClientIp(
    fakeEvent({ peer: '127.0.0.1', headers: { 'x-real-ip': 'not-an-ip', 'x-forwarded-for': 'also junk' } })
  )
  assert.equal(ip, '127.0.0.1')
})

test('proxy mode defaults to auto and accepts the supported values', () => {
  delete process.env.TRUSTED_PROXY
  delete process.env.NUXT_TRUSTED_PROXY
  assert.equal(resolveTrustedProxy(), 'auto')

  process.env.NUXT_TRUSTED_PROXY = 'cloudflare'
  assert.equal(resolveTrustedProxy(), 'cloudflare')

  delete process.env.NUXT_TRUSTED_PROXY
  process.env.TRUSTED_PROXY = 'nonsense'
  assert.equal(resolveTrustedProxy(), 'auto')
})

test('private and loopback ranges are recognised', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '::1']) {
    assert.equal(isPrivateAddress(ip), true, `${ip} should be private`)
  }
  for (const ip of ['203.0.113.10', '8.8.8.8', '172.32.0.1', '192.169.1.1']) {
    assert.equal(isPrivateAddress(ip), false, `${ip} should be public`)
  }
})

test('explicit proxy modes never trust a public direct peer or malformed IP', () => {
  for (const mode of ['nginx', 'cloudflare']) {
    process.env.TRUSTED_PROXY = mode
    assert.equal(getClientIp(fakeEvent({headers: {'cf-connecting-ip': '198.51.100.9', 'x-real-ip': '198.51.100.99'}})), '203.0.113.10')
    assert.equal(getClientIp(fakeEvent({peer:'127.0.0.1',headers:{'x-real-ip':'999.999.999.999','cf-connecting-ip':'198.51.100.9'}})), '127.0.0.1')
  }
})
