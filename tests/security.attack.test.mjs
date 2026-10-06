/**
 * Runtime attack checks. They need a live server and they spend real rate limit:
 * wrong-password logins, a 1.2 MiB body, a foreign Origin.
 *
 *   node tests/security.attack.test.mjs
 *   COF_SECURITY_TARGET=http://127.0.0.1:4000 node tests/security.attack.test.mjs
 *
 * The default target is loopback on purpose — a shared or production host only
 * runs with an explicit COF_SECURITY_ALLOW_TARGET=1. A dead target skips the whole
 * suite instead of failing it, so `npm test` stays green without a dev server.
 *
 * Every rate-limit check is written to survive a rerun inside the same window:
 * it asserts that a 429 shows up, never that the first request is a 200.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

const target = process.env.COF_SECURITY_TARGET || 'http://127.0.0.1:3005'
const targetUrl = new URL(target)

const REQUEST_TIMEOUT_MS = 20_000
const LARGE_BODY_TIMEOUT_MS = 30_000
const LOGIN_ATTEMPTS = 14
const CONTROL_ATTEMPTS = 20
const LARGE_BODY_BYTES = 1_200_000

/** Every response the suite has seen, for the leak sweep at the end. */
const ANSWERS = []

/**
 * A fake client from the documentation range (RFC 5737), fresh for each run. The
 * dev server trusts proxy headers from a loopback peer, so this address decides the
 * rate-limit bucket — and a fresh one keeps reruns meaningful instead of trivially
 * saturated.
 */
const RUN_CLIENT_IP = `203.0.113.${1 + Math.floor(Math.random() * 254)}`

function isLoopbackHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host.endsWith('.localhost')
}

const remoteTargetBlocked =
  !isLoopbackHost(targetUrl.hostname) && process.env.COF_SECURITY_ALLOW_TARGET !== '1'

/** Rotating fake hops for the spoofed X-Forwarded-For chain. */
function fakeHop() {
  return `198.51.100.${1 + Math.floor(Math.random() * 254)}`
}

function clientHeaders(extra = {}) {
  return { 'x-real-ip': RUN_CLIENT_IP, ...extra }
}

function describeError(error) {
  return error?.cause?.message || error?.message || String(error)
}

if (remoteTargetBlocked) {
  test('refuses a non-local target without COF_SECURITY_ALLOW_TARGET=1', () => {
    assert.fail(
      `target ${target} is not a loopback address. These checks spend rate limit and send malformed writes, ` +
        `so they run against localhost by default. Set COF_SECURITY_ALLOW_TARGET=1 to aim them at a host you own.`
    )
  })
}

let reachability = null

/** Connection failures skip the suite: no server, nothing to attack. */
async function ready(t) {
  if (remoteTargetBlocked) {
    t.skip(`target ${target} is not loopback — see the target guard test`)
    return false
  }
  if (!reachability) {
    try {
      const response = await fetch(new URL('/api/health', targetUrl), {
        signal: AbortSignal.timeout(5_000),
        headers: clientHeaders(),
      })
      await response.text().catch(() => '')
      reachability = { ok: true }
    } catch (error) {
      reachability = { ok: false, reason: describeError(error) }
    }
  }
  if (!reachability.ok) {
    t.skip(`server is not running at ${target} (${reachability.reason}) — start it with: npm run dev:local`)
    return false
  }
  return true
}

async function send(pathname, init = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  let response
  try {
    response = await fetch(new URL(pathname, targetUrl), {
      redirect: 'manual',
      ...init,
      headers: { connection: 'close', ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    throw new Error(`Request ${pathname} failed: ${describeError(error)}`, { cause: error })
  }
  const text = await response.text().catch(() => '')
  const entry = {
    pathname,
    status: response.status,
    headers: response.headers,
    text,
    contentType: (response.headers.get('content-type') || '').toLowerCase(),
  }
  ANSWERS.push(entry)
  return entry
}

const header = (entry, name) => (entry.headers.get(name) || '').trim()

function loginAttempt(index, headers) {
  return send('/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: `probe-${index}-${Date.now()}@example.invalid`,
      password: 'definitely-not-the-password',
    }),
  })
}

test('security headers are present on the document and on the API', async (t) => {
  if (!(await ready(t))) return

  const document = await send('/', { headers: clientHeaders() })
  const api = await send('/api/health', { headers: clientHeaders() })

  const csp =
    header(document, 'content-security-policy') ||
    header(document, 'content-security-policy-report-only')
  assert.ok(csp, 'no content-security-policy / content-security-policy-report-only on /')
  assert.match(csp, /default-src/, 'CSP has no default-src directive')

  assert.equal(
    header(api, 'x-content-type-options').toLowerCase(),
    'nosniff',
    'x-content-type-options: nosniff is missing on /api/**'
  )
  assert.equal(
    header(api, 'cache-control').toLowerCase(),
    'no-store',
    'cache-control: no-store is missing on /api/**'
  )

  /**
   * nginx adds the rest (deploy/nginx/snippets/cof-security-headers.conf). The Nuxt
   * dev server has no edge in front of it, so those headers are enforced only when
   * the response shows one, or when the run asks for the full set explicitly.
   */
  const edgeServed =
    ['x-frame-options', 'referrer-policy', 'permissions-policy'].some((name) => header(document, name)) ||
    /nginx/i.test(header(document, 'server'))
  const enforceEdge = edgeServed || process.env.COF_SECURITY_REQUIRE_EDGE_HEADERS === '1'
  const edgeHeaders = ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy']
  if (targetUrl.protocol === 'https:') edgeHeaders.push('strict-transport-security')

  if (enforceEdge) {
    for (const name of edgeHeaders) {
      assert.ok(header(document, name), `${name} is missing on / — the edge must add it`)
    }
  } else {
    t.diagnostic(
      `edge headers not served by the dev server, so not checked here: ${edgeHeaders.join(', ')} ` +
        `(nginx snippet is the source; set COF_SECURITY_REQUIRE_EDGE_HEADERS=1 to enforce them anyway)`
    )
  }
})

test('spoofed x-forwarded-for cannot reset the login limit when x-real-ip is trusted', async (t) => {
  if (!(await ready(t))) return

  let limited = null
  let limitedAt = 0

  for (let index = 1; index <= LOGIN_ATTEMPTS; index += 1) {
    // Constant trusted address, brand-new client hop every request.
    const attempt = await loginAttempt(
      index,
      clientHeaders({ 'content-type': 'application/json', 'x-forwarded-for': fakeHop() })
    )
    if (attempt.status === 429) {
      limited = attempt
      limitedAt = index
      break
    }
  }

  assert.ok(
    limited,
    `no 429 in ${LOGIN_ATTEMPTS} logins with a constant x-real-ip and a rotating x-forwarded-for: ` +
      `the spoofed chain is steering the counter`
  )
  assert.ok(header(limited, 'retry-after'), '429 has no retry-after header')
  t.diagnostic(
    `keyed on x-real-ip ${RUN_CLIENT_IP}; 429 arrived on attempt ${limitedAt}` +
      (limitedAt === 1 ? ' (bucket was already hot — counter reuse or TRUSTED_PROXY=none)' : '')
  )
})

test('login rate limit also trips a caller without proxy headers', async (t) => {
  if (!(await ready(t))) return

  let limited = null
  let limitedAt = 0

  for (let index = 1; index <= CONTROL_ATTEMPTS; index += 1) {
    const attempt = await loginAttempt(index, { 'content-type': 'application/json' })
    if (attempt.status === 429) {
      limited = attempt
      limitedAt = index
      break
    }
  }

  assert.ok(limited, `no 429 in ${CONTROL_ATTEMPTS} logins without proxy headers — the peer address is not counted`)
  assert.ok(header(limited, 'retry-after'), '429 has no retry-after header')
  t.diagnostic(`control: 429 on attempt ${limitedAt}`)
})

test('oversized JSON body is rejected with 413', async (t) => {
  if (!(await ready(t))) return

  const body = JSON.stringify({ request: 'x'.repeat(LARGE_BODY_BYTES) })
  let response
  try {
    response = await send(
      '/api/ai/act',
      {
        method: 'POST',
        headers: clientHeaders({ 'content-type': 'application/json' }),
        body,
      },
      LARGE_BODY_TIMEOUT_MS
    )
  } catch (error) {
    t.skip(`oversized request died at the transport level: ${describeError(error)}`)
    return
  }

  if (response.status === 429) {
    t.skip('rate limit already exhausted — the body check was never reached')
    return
  }

  assert.equal(
    response.status,
    413,
    `${LARGE_BODY_BYTES} byte body on /api/ai/act answered ${response.status}, expected 413 (limit is 1 MiB)`
  )
})

test('cross-origin write is rejected with 403 and the foreign origin is never echoed', async (t) => {
  if (!(await ready(t))) return

  const response = await send('/api/ai/act', {
    method: 'POST',
    headers: clientHeaders({
      'content-type': 'application/json',
      origin: 'https://evil.example',
      referer: 'https://evil.example/attack.html',
    }),
    body: JSON.stringify({ request: 'cross origin probe' }),
  })

  if (response.status === 429) {
    t.skip('rate limit already exhausted — the origin guard was never reached')
    return
  }

  assert.notEqual(
    header(response, 'access-control-allow-origin').toLowerCase(),
    'https://evil.example',
    'the server echoed a foreign origin in access-control-allow-origin'
  )
  assert.equal(
    response.status,
    403,
    `cross-origin write on /api/ai/act answered ${response.status}, expected 403 from the origin guard`
  )
})

test('protected endpoints do not serve data without a session (local demo mode is reported)', async (t) => {
  if (!(await ready(t))) return

  const health = await send('/api/health', { headers: clientHeaders() })
  let mode = 'unknown'
  try {
    mode = JSON.parse(health.text)?.mode || 'unknown'
  } catch {
    // health did not answer with JSON; the assertion below reports it
  }
  const databaseMode = mode === 'database'
  t.diagnostic(`health mode: ${mode}`)

  for (const pathname of ['/api/sync', '/api/backup', '/api/boards', '/api/friends']) {
    const response = await send(pathname, { headers: clientHeaders() })
    if (databaseMode) {
      assert.ok(
        [401, 403].includes(response.status),
        `${pathname} answered ${response.status} without a session — expected 401/403 in database mode`
      )
      continue
    }
    // Local demo mode has no auth database: access control is demonstrable, not enforced.
    assert.ok(
      [200, 400, 401, 403].includes(response.status),
      `${pathname} answered ${response.status} in local demo mode — expected a demo response (200/400/401/403)`
    )
    t.diagnostic(`${pathname} → ${response.status} in local demo mode (no auth database, demo data only)`)
  }
})

test('no response leaks server paths, stack traces or dependency names', async (t) => {
  if (!(await ready(t))) return
  assert.ok(ANSWERS.length > 0, 'no responses collected — run the checks above first')

  const pathPatterns = [/\/var\/www/i, /[A-Za-z]:\\/, /\/home\/[a-z]+\//i]
  const stackPatterns = [/\bat Object\./, /\bat async /, /node_modules/]
  let strippedDevStacks = 0

  for (const entry of ANSWERS) {
    const isDocument = entry.contentType.includes('html')
    let body = entry.text.slice(0, 200_000)

    // Nitro's dev error envelope carries a stack; production drops the field. Strip it
    // so the sweep measures the real payload instead of the dev-only envelope.
    if (entry.contentType.includes('json') && body.startsWith('{')) {
      try {
        const parsed = JSON.parse(body)
        if (parsed && typeof parsed === 'object' && parsed.stack !== undefined) {
          delete parsed.stack
          strippedDevStacks += 1
          body = JSON.stringify(parsed)
        }
      } catch {
        // not a plain JSON envelope; scan it as it came
      }
    }

    // The dev HTML document legitimately references dev module paths.
    const patterns = isDocument ? pathPatterns : [...pathPatterns, ...stackPatterns]
    for (const pattern of patterns) {
      assert.ok(!pattern.test(body), `${entry.pathname} (${entry.status}) leaked ${pattern} in the body`)
    }
  }

  if (strippedDevStacks) {
    t.diagnostic(`stripped the dev-only stack field from ${strippedDevStacks} error bodies; production must not send it`)
  }
  t.diagnostic(`swept ${ANSWERS.length} responses`)
})

test('health response is cached between two back-to-back calls', async (t) => {
  if (!(await ready(t))) return

  const first = await send('/api/health', { headers: clientHeaders() })
  const second = await send('/api/health', { headers: clientHeaders() })

  assert.equal(first.status, 200, `first /api/health answered ${first.status}`)
  assert.equal(second.status, 200, `second /api/health answered ${second.status}`)

  let firstStamp
  let secondStamp
  try {
    firstStamp = JSON.parse(first.text).timestamp
    secondStamp = JSON.parse(second.text).timestamp
  } catch {
    assert.fail('/api/health did not answer with JSON timestamps')
  }

  assert.ok(firstStamp, '/api/health response has no timestamp')
  assert.equal(firstStamp, secondStamp, '/api/health is not memoised: timestamps differ between two quick calls')
})

/**
 * Run: node tests/security.attack.test.mjs (target from COF_SECURITY_TARGET,
 * default http://127.0.0.1:3005). A non-loopback target needs
 * COF_SECURITY_ALLOW_TARGET=1 — the suite deliberately aims at localhost only,
 * because it burns rate limit and sends malformed writes.
 */
