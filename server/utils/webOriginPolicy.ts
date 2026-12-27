/** Origin policy shared by CSRF and CORS. No wildcard or opaque origins. */
export function normalizeWebOrigin(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    if (url.username || url.password) return ''
    return url.origin
  } catch { return '' }
}

const developmentOrigins = [
  'http://localhost', 'http://localhost:3005', 'http://127.0.0.1:3005',
  'http://localhost:3000', 'http://127.0.0.1:3000',
  ...[8081, 8082, 8083, 8084].flatMap(port => [
    'http://localhost:' + port, 'http://127.0.0.1:' + port,
  ]),
]

export function allowedWebOrigins(configured: string, appUrl: string, production: boolean) {
  return new Set([...configured.split(','), appUrl, ...(production ? [] : developmentOrigins)]
    .map(value => normalizeWebOrigin(value.trim())).filter(Boolean))
}

export function permitsWebWrite(input: {
  origin?: string; referer?: string; ownOrigin: string; allowed: ReadonlySet<string>;
  hasCookie: boolean; hasBearer: boolean
}) {
  const raw = input.origin || input.referer
  // Native bearer auth and server callbacks do not rely on ambient cookies.
  if (!raw) return !input.hasCookie || input.hasBearer
  const origin = normalizeWebOrigin(raw)
  // Explicit opaque/null/invalid origins are not equivalent to absent headers.
  if (!origin) return false
  return origin === normalizeWebOrigin(input.ownOrigin) || input.allowed.has(origin)
}
