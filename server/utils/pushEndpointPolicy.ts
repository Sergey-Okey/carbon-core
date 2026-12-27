import { ECDH } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import type { LookupAddress } from 'node:dns'
import { Agent, type RequestOptions } from 'node:https'
import { BlockList, isIP } from 'node:net'

const ENDPOINT_MAX = 2048
const keyShape = /^[A-Za-z0-9_-]+$/
const ipv4 = new BlockList()
const ipv6 = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) ipv4.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) ipv6.addSubnet(network, prefix, 'ipv6')

export function isPublicPushAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !ipv4.check(address, 'ipv4')
  if (family !== 6) return false
  // Fail closed on non-global, IPv4 mapped, scoped, and transitional IPv6.
  const first = Number.parseInt(address.split(':')[0] || '0', 16)
  return first >= 0x2000 && first <= 0x3fff && !ipv6.check(address, 'ipv6')
}

// Browser Push API endpoints, not arbitrary URLs to POST to. Additional providers
// must be explicitly configured by deployment operators using exact HTTPS origins.
function knownProvider(host: string) {
  return ['fcm.googleapis.com', 'android.googleapis.com'].includes(host) ||
    host.endsWith('.push.apple.com') || host.endsWith('.push.services.mozilla.com') ||
    host.endsWith('.notify.windows.com')
}

function parseHttpsEndpoint(endpoint: string): URL | null {
  if (!endpoint || endpoint.length > ENDPOINT_MAX || /[\u0000-\u0020\u007f]/u.test(endpoint)) return null
  try {
    const url = new URL(endpoint)
    const hostname = url.hostname.replace(/^\[|\]$/g, '')
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.port && url.port !== '443' ||
      isIP(hostname) || !hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan|test|invalid|example)$/i.test(hostname)) return null
    return url
  } catch { return null }
}

export function validPushEndpoint(endpoint: string, extraOrigins = process.env.PUSH_ALLOWED_ORIGINS || ''): boolean {
  const url = parseHttpsEndpoint(endpoint)
  if (!url) return false
  if (knownProvider(url.hostname)) return true
  // No wildcard / user input in the operator allowlist.
  return extraOrigins.split(',').some(origin => {
    const raw = origin.trim()
    const parsed = parseHttpsEndpoint(raw)
    return parsed && raw === parsed.origin && parsed.origin === url.origin
  })
}

export function validPushKeys(p256dh: string, auth: string): boolean {
  if (p256dh.length !== 87 || auth.length !== 22 || !keyShape.test(p256dh) || !keyShape.test(auth)) return false
  try {
    const publicKey = Buffer.from(p256dh, 'base64url'), authKey = Buffer.from(auth, 'base64url')
    if (publicKey.length !== 65 || publicKey[0] !== 4 || authKey.length !== 16 ||
        publicKey.toString('base64url') !== p256dh || authKey.toString('base64url') !== auth) return false
    ECDH.convertKey(publicKey, 'prime256v1') // Validate the point, not just its string shape.
    return true
  } catch { return false }
}

type Lookup = (hostname: string, options: { all: true }) => Promise<LookupAddress[]>

/** Resolve precisely once for this send; TLS verifies the original hostname. */
export async function createPinnedPushAgent(endpoint: string, resolve: Lookup = lookup, extraOrigins = process.env.PUSH_ALLOWED_ORIGINS || ''): Promise<Agent> {
  if (!validPushEndpoint(endpoint, extraOrigins)) throw Error('Unsupported push endpoint')
  const host = new URL(endpoint).hostname
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('Push DNS timeout')), 2_000)
    timer.unref()
  })
  try {
    const addresses = await Promise.race([resolve(host, { all: true }), deadline])
    if (!addresses.length || addresses.some(row => !isPublicPushAddress(row.address) || isIP(row.address) !== row.family)) {
      throw Error('Non-public push destination')
    }
    const pinnedLookup: NonNullable<RequestOptions['lookup']> = (requested, options, callback) => {
      if (requested !== host) {
        callback(Object.assign(new Error('Push hostname mismatch'), { code: 'ENOTFOUND' }), '', 4)
        return
      }
      if (options.all) { callback(null, addresses); return }
      const address = addresses.find(row => !options.family || row.family === options.family)
      if (!address) { callback(Object.assign(new Error('No matching push DNS address'), { code: 'ENOTFOUND' }), '', 4); return }
      callback(null, address.address, address.family)
    }
    return new Agent({ keepAlive: false, lookup: pinnedLookup })
  } finally { clearTimeout(timer) }
}
