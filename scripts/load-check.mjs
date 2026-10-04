/**
 * Load probe: floods one path with keep-alive sockets and reports whether the
 * server-side rate limits actually engage.
 *
 *   node scripts/load-check.mjs
 *   LOAD_CONCURRENCY=50 LOAD_DURATION_S=20 node scripts/load-check.mjs
 *   LOAD_PATH=/api/auth/login LOAD_METHOD=POST node scripts/load-check.mjs
 *   LOAD_TARGET=https://staging.example LOAD_ALLOW_TARGET=1 node scripts/load-check.mjs
 *
 * No dependencies: node:http / node:https only. The default target is loopback,
 * because this script is a flood by design — another host needs LOAD_ALLOW_TARGET=1.
 *
 * Exit code: 0 when the measurement ran, 1 when the target is unreachable or the
 * configuration is unusable.
 */
import http from 'node:http'
import https from 'node:https'

const target = process.env.LOAD_TARGET || 'http://127.0.0.1:3005'
const path = process.env.LOAD_PATH || '/api/health'
const method = (process.env.LOAD_METHOD || 'GET').toUpperCase()
const concurrency = positiveInt('LOAD_CONCURRENCY', 20)
const durationS = positiveNumber('LOAD_DURATION_S', 10)
const timeoutMs = positiveInt('LOAD_TIMEOUT_MS', 10_000)

const targetUrl = new URL(target)
const isTls = targetUrl.protocol === 'https:'
const agent = new (isTls ? https.Agent : http.Agent)({ keepAlive: true, maxSockets: concurrency })
const requestPath = path.startsWith('/') ? path : `/${path}`
const requestBody =
  method === 'GET' || method === 'HEAD' ? null : JSON.stringify({ probe: true, at: Date.now() })
const requestHeaders = {
  host: targetUrl.host,
  accept: 'application/json',
  connection: 'keep-alive',
  ...(requestBody
    ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(requestBody) }
    : {}),
}

function positiveInt(name, fallback) {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function positiveNumber(name, fallback) {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function isLoopbackHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host.endsWith('.localhost')
}

function finish(code) {
  agent.destroy()
  process.exit(code)
}

if (!isLoopbackHost(targetUrl.hostname) && process.env.LOAD_ALLOW_TARGET !== '1') {
  console.error(
    `Отказано: ${target} не loopback-адрес. Замер — это управляемая нагрузка на сервер; ` +
      `если это ваш стенд, запустите с LOAD_ALLOW_TARGET=1.`
  )
  finish(1)
}

function elapsedMs(startedAt) {
  return Number(process.hrtime.bigint() - startedAt) / 1e6
}

/** One request; resolves with a status or an error/timed-out marker. Never rejects. */
function requestOnce() {
  return new Promise((resolve) => {
    const startedAt = process.hrtime.bigint()
    let settled = false
    let hardTimer = null

    const settle = (result) => {
      if (settled) return
      settled = true
      if (hardTimer) clearTimeout(hardTimer)
      resolve({ latencyMs: elapsedMs(startedAt), ...result })
    }

    const request = (isTls ? https : http).request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (isTls ? 443 : 80),
        path: requestPath,
        method,
        agent,
        headers: requestHeaders,
      },
      (response) => {
        response.resume()
        response.on('end', () => settle({ status: response.statusCode || 0 }))
        response.on('error', (error) => settle({ error: error.message }))
      }
    )

    hardTimer = setTimeout(() => {
      request.destroy(new Error('timeout'))
    }, timeoutMs)

    request.on('error', (error) => settle({ error: error.message, timedOut: /timeout/i.test(error.message) }))
    if (requestBody) request.write(requestBody)
    request.end()
  })
}

const statusCounts = new Map()
const latencies = []
let attempts = 0
let timeouts = 0
let connectionErrors = 0
let firstLimitedAtMs = null
let firstLimitedAtRequest = null
let firstLimitedStatus = 0
let first429AtMs = null
let first429Request = null
let startedAt = 0

const LIMITED_STATUSES = new Set([403, 413, 429])

function record(result) {
  attempts += 1
  if (result.status) {
    statusCounts.set(result.status, (statusCounts.get(result.status) || 0) + 1)
    latencies.push(result.latencyMs)
    if (LIMITED_STATUSES.has(result.status)) {
      if (firstLimitedAtMs === null) {
        firstLimitedAtMs = Date.now() - startedAt
        firstLimitedAtRequest = attempts
        firstLimitedStatus = result.status
      }
      if (result.status === 429 && first429AtMs === null) {
        first429AtMs = Date.now() - startedAt
        first429Request = attempts
      }
    }
    return
  }
  if (result.timedOut) timeouts += 1
  else connectionErrors += 1
}

function percentile(sorted, value) {
  if (!sorted.length) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((value / 100) * sorted.length) - 1))
  return sorted[index]
}

const measure = (statuses) =>
  statuses.reduce((sum, status) => sum + (statusCounts.get(status) || 0), 0)

// One probe before the flood: an unreachable target exits 1 instead of reporting zeros.
const preflight = await requestOnce()
if (!preflight.status) {
  console.error(`Цель ${target}${requestPath} не ответила: ${preflight.error || 'неизвестная ошибка'}. Замер не выполнен.`)
  console.error('Поднимите сервер (npm run dev:local) или задайте LOAD_TARGET.')
  finish(1)
}

startedAt = Date.now()
const deadline = startedAt + durationS * 1000

async function worker() {
  while (Date.now() < deadline) {
    record(await requestOnce())
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()))
const elapsed = Math.max(1, Date.now() - startedAt)

const sorted = [...latencies].sort((left, right) => left - right)
const rps = attempts / (elapsed / 1000)
const share = (count) => (attempts ? ((count / attempts) * 100).toFixed(2) : '0.00')
const count429 = statusCounts.get(429) || 0
const count403 = statusCounts.get(403) || 0
const count413 = statusCounts.get(413) || 0
const count5xx = measure([500, 501, 502, 503, 504, 505, 507, 508, 509, 510, 511])
const count2xx = measure([200, 201, 202, 204, 206])
const histogram = [...statusCounts.entries()]
  .sort((left, right) => left[0] - right[0])
  .map(([status, count]) => `${status}: ${count}`)
  .join(', ')

// A limit counts as engaged when any guard answers (429 rate limit, 403 origin, 413 body).
let verdict
if (timeouts > 0 || count5xx / Math.max(1, attempts) > 0.02) {
  verdict = 'сервер деградировал (5xx/таймауты)'
} else if (firstLimitedAtMs !== null) {
  verdict = `лимит сработал (первый отказ ${firstLimitedStatus} через ${(firstLimitedAtMs / 1000).toFixed(1)} с)`
} else if (attempts === 0 || connectionErrors === attempts) {
  verdict = 'сервер недоступен'
} else {
  verdict = 'сервер держит нагрузку без лимита'
}

console.log(`Замер нагрузки: ${method} ${target}${requestPath}`)
console.log(
  `Параллельных сокетов: ${concurrency} · длительность: ${(elapsed / 1000).toFixed(1)} с · keep-alive: да · таймаут: ${timeoutMs} мс`
)
console.log('')
console.log(`Запросов всего: ${attempts} (${rps.toFixed(1)} req/s)`)
console.log(`Успешных (2xx): ${count2xx} · статусов прочих: ${attempts - count2xx - timeouts - connectionErrors}`)
console.log(`Статусы: ${histogram || 'нет'}`)
console.log(
  `Доля 429: ${share(count429)}% · 403: ${share(count403)}% · 413: ${share(count413)}% · ` +
    `5xx: ${share(count5xx)}% · таймаутов: ${timeouts} · ошибок соединения: ${connectionErrors}`
)
console.log(
  first429AtMs !== null
    ? `Первый 429: через ${(first429AtMs / 1000).toFixed(1)} с (запрос №${first429Request}, ${share(count429)}% ответов)`
    : firstLimitedAtMs !== null
      ? `Первый 429: не появлялся — первым сработал ${firstLimitedStatus} через ${(firstLimitedAtMs / 1000).toFixed(1)} с (запрос №${firstLimitedAtRequest})`
      : 'Первый 429: не появлялся'
)
console.log(
  sorted.length
    ? `Задержки, мс: p50 ${percentile(sorted, 50).toFixed(1)} · p95 ${percentile(sorted, 95).toFixed(1)} · ` +
        `p99 ${percentile(sorted, 99).toFixed(1)} · max ${(sorted.at(-1) || 0).toFixed(1)}`
    : 'Задержки, мс: нет ответов со статусом — нечего измерять'
)
console.log('')
console.log(`Вывод: ${verdict}.`)

const reachable = attempts > 0 && connectionErrors < attempts
finish(reachable ? 0 : 1)
