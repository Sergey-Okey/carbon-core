import type { H3Event } from 'h3'
import { getHeader, getRequestIP } from 'h3'

export type TrustedProxy = 'auto' | 'none' | 'nginx' | 'cloudflare'

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/
const IPV6 = /^[0-9a-f:]+$/i

/** Drops brackets, ports and the IPv4-mapped prefix, then checks the shape. */
function normalizeIp(value: unknown) {
  const raw = (typeof value === 'string' ? value : '').trim()
  if (!raw) return ''
  let candidate = raw
  if (candidate.startsWith('[')) {
    const end = candidate.indexOf(']')
    candidate = end > 0 ? candidate.slice(1, end) : candidate.slice(1)
  }
  if (candidate.startsWith('::ffff:')) candidate = candidate.slice(7)
  const withPort = candidate.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/)
  if (withPort) candidate = withPort[1]
  if (IPV4.test(candidate)) return candidate
  if (candidate.includes(':') && IPV6.test(candidate)) return candidate.toLowerCase()
  return ''
}

/** Loopback and private ranges: only these peers may be our own reverse proxy. */
export function isPrivateAddress(ip: string) {
  if (!ip) return false
  if (ip === '::1' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true
  const parts = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!parts) return false
  const first = Number(parts[1])
  const second = Number(parts[2])
  if (first === 10 || first === 127) return true
  if (first === 172 && second >= 16 && second <= 31) return true
  if (first === 192 && second === 168) return true
  if (first === 169 && second === 254) return true
  return false
}

export function resolveTrustedProxy(): TrustedProxy {
  const raw = String(process.env.NUXT_TRUSTED_PROXY || process.env.TRUSTED_PROXY || 'auto')
    .trim()
    .toLowerCase()
  if (raw === 'none' || raw === 'nginx' || raw === 'cloudflare') return raw
  return 'auto'
}

/**
 * Client address for rate limits and logs.
 *
 * Proxy headers are honoured only when the request really came from a loopback or
 * private peer — a direct caller could otherwise send a fresh X-Forwarded-For with
 * every request and reset its own counters. The chain is read from the right, so a
 * client-supplied prefix cannot win.
 */
export function getClientIp(event: H3Event) {
  const peer = normalizeIp(getRequestIP(event, { xForwardedFor: false }))
  const mode = resolveTrustedProxy()
  if (mode === 'none') return peer || 'unknown'

  const mayTrustHeaders = mode === 'nginx' || mode === 'cloudflare' || isPrivateAddress(peer)
  if (!mayTrustHeaders) return peer || 'unknown'

  if (mode === 'cloudflare') {
    const cloudflareIp = normalizeIp(getHeader(event, 'cf-connecting-ip'))
    if (cloudflareIp) return cloudflareIp
  }

  // nginx sets X-Real-IP to $remote_addr, so it survives an appended X-Forwarded-For.
  const realIp = normalizeIp(getHeader(event, 'x-real-ip'))
  if (realIp) return realIp

  const chain = String(getHeader(event, 'x-forwarded-for') || '').split(',')
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const hop = normalizeIp(chain[index])
    if (hop) return hop
  }

  return peer || 'unknown'
}
