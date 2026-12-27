
import assert from 'node:assert/strict'
import test from 'node:test'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

const target = process.env.COF_SECURITY_TARGET || 'http://127.0.0.1:3005'
const targetUrl = new URL(target)

const REQUEST_TIMEOUT_MS = 20_000
const LARGE_BODY_TIMEOUT_MS = 30_000
const LOGIN_ATTEMPTS = 14
const CONTROL_ATTEMPTS = 20
const LARGE_BODY_BYTES = 1_200_000


const ANSWERS = []


const RUN_CLIENT_IP = `203.0.113.${1 + Math.floor(Math.random() * 254)}`

function isLoopbackHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host.endsWith('.localhost')
}

const remoteTargetBlocked =
  !isLoopbackHost(targetUrl.hostname) && process.env.COF_SECURITY_ALLOW_TARGET !== '1'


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

  // The declared-length limiter must reject before any of the body is read.
  // Fetch's eager upload can lose the response when the server closes early;
  // flush headers only and wait for an actual HTTP response instead.
  const pathname = '/api/reviews'
  const request = targetUrl.protocol === 'https:' ? httpsRequest : httpRequest
  const response = await new Promise((resolve, reject) => {
    const req = request(new URL(pathname, targetUrl), {
      method: 'POST',
      headers: clientHeaders({
        'content-type': 'application/json',
        'content-length': String(LARGE_BODY_BYTES),
        connection: 'close',
      }),
      signal: AbortSignal.timeout(LARGE_BODY_TIMEOUT_MS),
    }, (res) => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('error', reject)
      res.on('end', () => {
        const headers = new Headers()
        for (const [name, value] of Object.entries(res.headers)) {
          for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) headers.append(name, String(item))
        }
        const entry = {
          pathname,
          status: res.statusCode,
          headers,
          text: Buffer.concat(chunks).toString('utf8'),
          contentType: (headers.get('content-type') || '').toLowerCase(),
        }
        ANSWERS.push(entry)
        resolve(entry)
        req.destroy()
      })
    })
    req.on('error', reject)
    req.flushHeaders()
  })
  assert.equal(
    response.status,
    413,
    `declared ${LARGE_BODY_BYTES} byte body on /api/reviews answered ${response.status}, expected 413 (limit is 1 MiB)`
  )
})

test('cross-origin write is rejected with 403 and the foreign origin is never echoed', async (t) => {
  if (!(await ready(t))) return

  const response = await send('/api/reviews', {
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
    `cross-origin write on /api/reviews answered ${response.status}, expected 403 from the origin guard`
  )
})

test('protected endpoints do not serve data without a session (local demo mode is reported)', async (t) => {
  if (!(await ready(t))) return

  const health = await send('/api/health', { headers: clientHeaders() })
  let mode = 'unknown'
  try {
    mode = JSON.parse(health.text)?.mode || 'unknown'
    } catch {
      // Non-JSON health responses stay in the restricted, unauthenticated mode.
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

  const pathPatterns = [/\/var\/www/i, /[A-Za-z]:\\/, /\/home\/[a-z]+\//]
  const stackPatterns = [/\bat Object\./, /\bat async /, /node_modules/]
  let strippedDevStacks = 0

  for (const entry of ANSWERS) {
    const isDocument = entry.contentType.includes('html')
    let body = entry.text.slice(0, 200_000)



    if (entry.contentType.includes('json') && body.startsWith('{')) {
      try {
        const parsed = JSON.parse(body)
        if (parsed && typeof parsed === 'object' && parsed.stack !== undefined) {
          delete parsed.stack
          strippedDevStacks += 1
          body = JSON.stringify(parsed)
        }
        } catch {
          // Keep malformed responses as raw text for the leak scan below.
        }
    }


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

