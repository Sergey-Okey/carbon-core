
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')


const uncommented = (text) =>
  text
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n')

test('client ip util never trusts the client-supplied X-Forwarded-For', async () => {
  const clientIp = await read('server/utils/clientIp.ts')

  assert.doesNotMatch(clientIp, /xForwardedFor:\s*true/)
  assert.match(clientIp, /getRequestIP\(event,\s*\{\s*xForwardedFor:\s*false\s*\}\)/)
  assert.match(clientIp, /isPrivateAddress/)

  
  assert.match(clientIp, /const mayTrustHeaders =[\s\S]*?isPrivateAddress\(peer\)/)
  assert.match(clientIp, /if \(!mayTrustHeaders\) return peer \|\| 'unknown'/)
})

test('client ip reads the forwarded chain from the last hop', async () => {
  const clientIp = await read('server/utils/clientIp.ts')

  assert.match(clientIp, /split\(','\)/)
  
  assert.match(clientIp, /for\s*\([\s\S]{0,120}chain\.length\s*-\s*1/)
  assert.match(clientIp, /index\s*>=\s*0/)
  assert.match(clientIp, /index\s*-=\s*1/)
  assert.match(clientIp, /normalizeIp\(chain\[index\]\)/)
})

test('client ip prefers cloudflare, then real ip, then the chain', async () => {
  const clientIp = await read('server/utils/clientIp.ts')
  const body = clientIp.slice(clientIp.indexOf("mode === 'cloudflare'"))

  const cloudflare = body.indexOf('cf-connecting-ip')
  const realIp = body.indexOf('x-real-ip')
  const chain = body.indexOf('x-forwarded-for')

  assert.ok(cloudflare > -1, 'CF-Connecting-IP must be read in cloudflare mode')
  assert.ok(realIp > cloudflare, 'X-Real-IP must be read after CF-Connecting-IP')
  assert.ok(chain > realIp, 'X-Forwarded-For must be the last resort')
})

test('trusted proxy mode is configurable and defaults to auto', async () => {
  const clientIp = await read('server/utils/clientIp.ts')

  assert.match(clientIp, /export function resolveTrustedProxy/)
  assert.match(
    clientIp,
    /TrustedProxy\s*=\s*'auto'\s*\|\s*'none'\s*\|\s*'nginx'\s*\|\s*'cloudflare'/
  )
  assert.match(
    clientIp,
    /NUXT_TRUSTED_PROXY[\s\S]{0,80}TRUSTED_PROXY[\s\S]{0,40}'auto'/
  )
  assert.match(
    clientIp,
    /raw === 'none'[\s\S]{0,80}raw === 'nginx'[\s\S]{0,80}raw === 'cloudflare'/
  )
  assert.match(clientIp, /if \(mode === 'none'\) return peer \|\| 'unknown'/)
})

test('client ip normalises mapped IPv4, brackets and ports', async () => {
  const clientIp = await read('server/utils/clientIp.ts')

  assert.match(clientIp, /startsWith\('::ffff:'\)/)
  assert.match(clientIp, /candidate\s*=\s*candidate\.slice\(7\)/)
  assert.match(clientIp, /const withPort = candidate\.match\(/)
  assert.match(clientIp, /withPort\[1\]/)
  assert.match(clientIp, /startsWith\('\['\)/)
  assert.match(clientIp, /toLowerCase\(\)/)
})

test('rate limit keys come from the hardened client ip resolver', async () => {
  const rateLimit = await read('server/utils/rateLimit.ts')

  assert.match(rateLimit, /import \{ getClientIp \} from '\.\/clientIp'/)
  assert.match(rateLimit, /const key = `\$\{scope\}:\$\{getClientIp\(event\)\}`/)
  assert.doesNotMatch(rateLimit, /getRequestIP/)
  assert.doesNotMatch(rateLimit, /x-forwarded-for|xForwardedFor/i)
  assert.match(
    rateLimit,
    /export function enforceRateLimit\(event[\s\S]{0,80}scope[\s\S]{0,80}limit[\s\S]{0,80}windowMs/
  )
})

test('rate limit answers 429 with a retry-after header', async () => {
  const rateLimit = await read('server/utils/rateLimit.ts')

  assert.match(rateLimit, /setResponseHeader\(event, 'retry-after',/)
  assert.match(rateLimit, /Math\.ceil\(\(current\.resetAt - now\)\s*\/\s*1000\)/)
  assert.match(rateLimit, /statusCode:\s*429/)
  assert.match(rateLimit, /if \(current\.count >= limit\)/)
})

test('rate limit counter table stays bounded under rotating addresses', async () => {
  const rateLimit = await read('server/utils/rateLimit.ts')

  assert.match(rateLimit, /const maxBuckets = Number\(process\.env\.RATE_LIMIT_MAX_KEYS \|\|/)
  assert.match(rateLimit, /function sweep\(/)
  assert.match(rateLimit, /if \(value\.resetAt <= now\) buckets\.delete\(key\)/)
  assert.match(rateLimit, /function trim\(/)
  assert.match(rateLimit, /if \(buckets\.size <= maxBuckets\) return/)
  assert.match(rateLimit, /buckets\.delete\(ordered\[index\]\[0\]\)/)
  assert.match(rateLimit, /trim\(now\)/)
})

test('rate limits expose a reset hook for tests', async () => {
  const rateLimit = await read('server/utils/rateLimit.ts')

  assert.match(rateLimit, /export function resetRateLimits\(\)\s*\{[\s\S]*?buckets\.clear\(\)/)
})

test('request limits cover the realtime, auth, api and shell families', async () => {
  const limits = await read('server/utils/requestLimits.ts')

  assert.match(
    limits,
    /LimitFamily\s*=\s*'realtime'\s*\|\s*'auth'\s*\|\s*'api'\s*\|\s*'shell'/
  )
  assert.match(limits, /return 'shell'/)
  assert.match(limits, /startsWith\('\/api\/auth\/'\)[\s\S]{0,40}return 'auth'/)
  assert.match(limits, /return 'realtime'/)
  assert.match(limits, /return 'api'/)

  const families = [
    ['RATE_LIMIT_REALTIME_PER_MIN', '2400'],
    ['RATE_LIMIT_AUTH_PER_MIN', '120'],
    ['RATE_LIMIT_API_PER_MIN', '600'],
    ['RATE_LIMIT_SHELL_PER_MIN', '300'],
  ]

  for (const [name, fallback] of families) {
    assert.match(
      limits,
      new RegExp(`envNumber\\('${name}',\\s*${fallback}\\)`),
      `${name} must be the ${fallback}/min family limit`
    )
  }

  assert.match(limits, /scope: `global:\$\{family\}`/)
  assert.match(limits, /windowMs:\s*60_000/)
})

test('body limits default to 1 MiB and 8 MiB for snapshots only', async () => {
  const limits = await read('server/utils/requestLimits.ts')

  assert.match(limits, /default: envNumber\('BODY_LIMIT_BYTES', 1_048_576\)/)
  assert.match(limits, /large: envNumber\('BODY_LIMIT_LARGE_BYTES', 8_388_608\)/)

  const bodyLimitFor = limits.match(/export function bodyLimitFor[\s\S]*?\n\}/)?.[0] || ''
  const isLarge = bodyLimitFor.match(/const isLarge = [^\n]*/)?.[0] || ''

  assert.match(bodyLimitFor, /BODY_LIMITS\.large/)
  assert.match(bodyLimitFor, /BODY_LIMITS\.default/)
  assert.match(isLarge, /\\\/api\\\/backup/)
  assert.match(isLarge, /pathname === '\/api\/sync'/)
  assert.doesNotMatch(isLarge, /startsWith\('\/api\/'\)/)
})

test('rate limits cannot be switched off in production', async () => {
  const limits = await read('server/utils/requestLimits.ts')

  assert.match(limits, /export function rateLimitsDisabled/)
  assert.match(
    limits,
    /process\.env\.NODE_ENV !== 'production'[\s\S]{0,80}RATE_LIMIT_DISABLED === '1'/
  )
})

test('global rate limit middleware guards api calls and html documents', async () => {
  const middleware = await read('server/middleware/01-rate-limit.ts')

  assert.match(middleware, /if \(rateLimitsDisabled\(\)\) return/)
  assert.match(middleware, /if \(!pathname\.startsWith\('\/api\/'\)\)/)
  assert.match(middleware, /if \(process\.env\.NODE_ENV !== 'production'\) return/)
  assert.match(middleware, /includes\('text\/html'\)/)
  assert.match(middleware, /event\.path\.split\('\?'\)\[0\]/)
  assert.match(middleware, /resolveGlobalLimit\(pathname\)/)
  assert.match(middleware, /enforceRateLimit\(event, scope, limit, windowMs\)/)

  for (const prefix of ['/_nuxt/', '/__nuxt', '/favicon', '/robots.txt', '/sitemap.xml']) {
    assert.ok(
      middleware.includes(`'${prefix}'`),
      `static/shell prefix ${prefix} must be ignored by the shell budget`
    )
  }
})

test('body limit middleware caps mutating api requests with 413', async () => {
  const middleware = await read('server/middleware/02-body-limit.ts')

  assert.match(middleware, /new Set\(\['POST', 'PUT', 'PATCH'\]\)/)
  assert.match(middleware, /if \(!MUTATING\.has\(event\.method\)\) return/)
  assert.match(middleware, /event\.path\.split\('\?'\)\[0\]/)
  assert.match(middleware, /if \(!pathname\.startsWith\('\/api\/'\)\) return/)
  assert.match(middleware, /getHeader\(event, 'content-length'\)/)
  assert.match(middleware, /bodyLimitFor\(pathname\)/)
  assert.match(middleware, /statusCode:\s*413/)
  assert.doesNotMatch(middleware, /'GET'|'DELETE'/)
})

test('origin guard rejects foreign origins and lets header-less callbacks pass', async () => {
  const guard = await read('server/middleware/03-origin-guard.ts')

  assert.match(guard, /new Set\(\['POST', 'PUT', 'PATCH', 'DELETE'\]\)/)
  assert.match(guard, /getHeader\(event, 'origin'\)/)
  assert.match(guard, /getHeader\(event, 'referer'\)/)
  assert.match(guard, /if \(!origin\) return/)
  assert.match(guard, /getHeader\(event, 'host'\)/)
  assert.match(guard, /origin\.endsWith\(`\/\/\$\{host\}`\)/)
  assert.match(guard, /SECURITY_ALLOWED_ORIGINS/)
  assert.match(guard, /NUXT_PUBLIC_WEB_APP_URL/)
  assert.match(guard, /allowedOrigins\(\)\.has\(origin\)/)
  assert.match(guard, /statusCode:\s*403/)
})

test('content security policy covers turnstile and metrika without wildcards', async () => {
  const config = await read('nuxt.config.ts')
  const policy = config.match(/const cspPolicy = \[[\s\S]*?\]\.join\('; '\)/)?.[0] || ''

  assert.ok(policy, 'nuxt.config.ts must define a CSP policy')
  assert.match(policy, /"default-src 'self'"/)
  assert.match(policy, /"object-src 'none'"/)
  assert.match(policy, /"frame-ancestors 'self'"/)
  assert.match(policy, /challenges\.cloudflare\.com/)
  // Яндекс.Метрика вернулась в проект (визиты, только после согласия):
  // её хост обязан быть в script/connect/img/frame-src явным списком.
  for (const directive of ['script-src', 'connect-src', 'img-src', 'frame-src']) {
    assert.match(
      policy,
      new RegExp(`"${directive}[^\\n]*https:\\/\\/mc\\.yandex\\.ru`),
      `${directive} must allow mc.yandex.ru`
    )
  }
  assert.doesNotMatch(policy, /posthog/i)
  assert.match(policy, /frame-src https:\/\/challenges\.cloudflare\.com/)
  assert.doesNotMatch(policy, /https:\/\/\*/)
  // Аватары OAuth-входа через Яндекс — картинки с avatars.yandex.net
  // (server/utils/oauth.ts): хост обязан быть в img-src, и только там:
  // это <img>, connect-src трогать не нужно.
  assert.match(
    policy,
    /"img-src[^\n]*https:\/\/avatars\.yandex\.net/,
    'nuxt img-src must allow Yandex-OAuth avatars'
  )
  assert.doesNotMatch(
    policy,
    /"connect-src[^"\n]*avatars\.yandex\.net/,
    'avatars are <img>-only: connect-src must not allow avatars.yandex.net'
  )
  // script-src зеркалит prod (deploy/nginx/snippets/cof-security-headers.conf):
  // 'wasm-unsafe-eval' blob: добавлены под Метрику (3a34fc5b) и обязаны
  // присутствовать в обеих политиках, иначе локальный прогон с
  // NUXT_SECURITY_CSP_ENFORCE=1 проверяет не то, что живёт на проде.
  assert.match(
    policy,
    /"script-src[^\n]*'wasm-unsafe-eval'[^\n]*blob:/,
    "nuxt script-src must mirror nginx: 'wasm-unsafe-eval' blob:"
  )
})

test('csp is report-only by default and blocking only on NUXT_SECURITY_CSP_ENFORCE', async () => {
  const config = await read('nuxt.config.ts')

  assert.match(
    config,
    /NUXT_SECURITY_CSP_ENFORCE === '1'[\s\S]*?\?\s*'content-security-policy'\s*:\s*'content-security-policy-report-only'/
  )
  assert.match(config, /'\/\*\*':\s*\{[\s\S]*?\[cspHeader\]:\s*cspPolicy/)
})

test('api route rules keep no-store and nosniff, and public config holds no secrets', async () => {
  const config = await read('nuxt.config.ts')

  assert.match(
    config,
    /'\/api\/\*\*':\s*\{[\s\S]*?'cache-control': 'no-store'[\s\S]*?'x-content-type-options': 'nosniff'/
  )

  const publicBlock = config.match(/public:\s*\{[\s\S]*?\n\s*\},/)?.[0] || ''
  const keys = [
    ...publicBlock
      .slice(publicBlock.indexOf('{'))
      .matchAll(/^\s+([A-Za-z][A-Za-z0-9]*):/gm),
  ].map((match) => match[1])

  assert.deepEqual(keys, ['webAppUrl', 'turnstileSiteKey'])
  assert.doesNotMatch(publicBlock, /Secret|Password|databaseUrl|apiKey/i)
})

test('health endpoint is rate limited, memoised and keeps its response fields', async () => {
  const health = await read('server/api/health.get.ts')

  assert.match(health, /enforceRateLimit\(event, 'health'/)
  assert.ok(
    health.indexOf("enforceRateLimit(event, 'health'") < health.indexOf('getDatabaseHealth()'),
    'the limit must run before any database work'
  )
  assert.match(health, /const CACHE_MS = 10_000/)
  assert.match(health, /Date\.now\(\) - cached\.at < CACHE_MS/)
  assert.match(health, /cached = \{ at: Date\.now\(\), payload \}/)

  for (const field of ['status', 'sharedBoards', 'oauth', 'timestamp']) {
    assert.match(health, new RegExp(`\\b${field}:`), `health must keep the ${field} field`)
  }
})

test('nginx site config rewrites X-Forwarded-For and never appends it', async () => {
  const site = uncommented(await read('deploy/nginx/cof-board.com.conf'))
  const forwarded = [...site.matchAll(/proxy_set_header\s+X-Forwarded-For\s+(\S+);/g)]

  assert.ok(forwarded.length >= 5, 'every proxied location must set X-Forwarded-For')
  assert.deepEqual(
    [...new Set(forwarded.map((match) => match[1]))],
    ['$remote_addr']
  )
  assert.doesNotMatch(site, /proxy_add_x_forwarded_for/)
  assert.match(site, /proxy_set_header X-Real-IP \$remote_addr;/)
})

test('nginx site config caps request bodies at 8m only for the snapshot endpoints', async () => {
  const document = await read('deploy/nginx/cof-board.com.conf')
  const site = uncommented(document)
  const directives = [...site.matchAll(/client_max_body_size\s+(\S+);/g)].map(
    (match) => match[1]
  )

  assert.ok(directives.length > 0, 'the site config must pin the body cap')
  assert.deepEqual(
    [...new Set(directives)].filter((value) => !['1m', '8m'].includes(value)),
    [],
    'body caps may only be 1m or 8m'
  )
  assert.ok(directives.includes('8m'), 'workspace snapshots need the 8m cap')

  const chunks = site.split(/\blocation\b/).slice(1)
  const raised = chunks.filter((chunk) => /client_max_body_size\s+8m;/.test(chunk))

  assert.equal(raised.length, 2, 'only /api/backup and /api/sync may raise the body cap')
  for (const chunk of raised) {
    assert.match(chunk, /^\s*\^~\s+\/api\/(backup|sync)\s*\{/)
  }

  
  assert.match(document, /client_max_body_size 1m/)
})

test('nginx site config applies rate limits, connection caps and modern TLS', async () => {
  const site = uncommented(await read('deploy/nginx/cof-board.com.conf'))

  assert.match(site, /limit_req zone=cof_all burst=\d+ nodelay;/)
  assert.match(site, /limit_req zone=cof_api burst=\d+ nodelay;/)
  assert.match(site, /limit_req zone=cof_auth burst=\d+ nodelay;/)
  assert.match(site, /limit_req zone=cof_webhook burst=\d+ nodelay;/)

  const connectionCaps = [...site.matchAll(/limit_conn\s+cof_conn\s+(\d+);/g)].map((match) =>
    Number(match[1])
  )
  assert.ok(connectionCaps.length >= 5, 'connection caps must cover the proxied locations')
  for (const cap of connectionCaps) {
    
    assert.ok(cap >= 30, `limit_conn ${cap} leaves no room for SSE connections`)
  }
  assert.match(site, /ssl_protocols TLSv1\.2 TLSv1\.3;/)
  assert.match(site, /ssl_session_tickets off;/)
})

test('nginx site config repeats the security headers in both 443 servers', async () => {
  const site = uncommented(await read('deploy/nginx/cof-board.com.conf'))
  const servers = site.split(/\bserver\s*\{/).slice(1)
  
  const tlsServers = servers.filter((block) => /listen\s+443\s+ssl\b/.test(block))

  assert.equal(tlsServers.length, 2)
  for (const block of tlsServers) {
    assert.match(block, /include\s+snippets\/cof-security-headers\.conf;/)
  }

  const snippet = await read('deploy/nginx/snippets/cof-security-headers.conf')
  assert.match(snippet, /add_header Strict-Transport-Security/)
  assert.match(snippet, /add_header X-Content-Type-Options "nosniff"/)
  assert.match(snippet, /add_header X-Frame-Options/)
  assert.match(snippet, /add_header Content-Security-Policy/)
  // Метрика вернулась: edge-CSP обязана пускать mc.yandex.ru там, где
  // счётчик реально работает (script/connect/img/frame), и не хранить
  // следы PostHog.
  assert.match(snippet, /add_header Content-Security-Policy "default-src 'self'; script-src[^"]*https:\/\/mc\.yandex\.ru/)
  assert.match(snippet, /connect-src[^";]*https:\/\/mc\.yandex\.ru/)
  assert.match(snippet, /img-src[^";]*https:\/\/mc\.yandex\.ru/)
  assert.match(snippet, /frame-src[^";]*https:\/\/mc\.yandex\.ru/)
  // Аватары OAuth-входа через Яндекс (<img> с avatars.yandex.net) и
  // зеркало app-политики в script-src: 'wasm-unsafe-eval' blob:.
  assert.match(
    snippet,
    /img-src[^";]*https:\/\/avatars\.yandex\.net/,
    'nginx img-src must allow Yandex-OAuth avatars'
  )
  assert.match(
    snippet,
    /script-src[^";]*'wasm-unsafe-eval'[^";]*blob:/,
    "nginx script-src must keep 'wasm-unsafe-eval' blob: (mirrored into nuxt CSP)"
  )
  assert.doesNotMatch(
    snippet,
    /connect-src[^";]*avatars\.yandex\.net/,
    'avatars are <img>-only: nginx connect-src must not allow avatars.yandex.net'
  )
  assert.doesNotMatch(snippet, /https:\/\/\*/, 'no wildcards in the edge CSP')
  assert.doesNotMatch(snippet, /posthog/i,
    'в edge-CSP не должно оставаться разрешений аналитики, которую вырезали')
})

test('nginx site config keeps the SSE board stream open for an hour', async () => {
  const site = uncommented(await read('deploy/nginx/cof-board.com.conf'))
  const sse = site.match(/location \^~ \/api\/boards\/ \{[\s\S]*?\n {4}\}/)?.[0] || ''

  assert.ok(sse, 'the /api/boards/ SSE location must exist')
  assert.match(sse, /proxy_read_timeout 3600s;/)
  assert.match(sse, /proxy_buffering off;/)
  assert.match(sse, /proxy_cache off;/)
})

test('nginx limits file declares every shared zone and the upgrade map', async () => {
  const limits = await read('deploy/nginx/conf.d/cof-limits.conf')

  for (const zone of ['cof_all', 'cof_api', 'cof_auth', 'cof_webhook']) {
    assert.match(
      limits,
      new RegExp(`limit_req_zone \\$binary_remote_addr zone=${zone}:\\d+m\\s+rate=`),
      `${zone} must be declared as a shared limit_req zone`
    )
  }

  assert.match(limits, /limit_conn_zone \$binary_remote_addr zone=cof_conn:\d+m;/)
  assert.match(limits, /limit_req_status 429;/)
  assert.match(limits, /limit_conn_status 429;/)
  assert.match(limits, /map \$http_upgrade \$connection_upgrade \{/)
  assert.match(limits, /default upgrade;/)
  assert.match(limits, /''\s+close;/)
})

test('cloudflare real ip config stays fully commented out', async () => {
  const realip = await read('deploy/nginx/conf.d/cof-cloudflare-realip.conf')

  assert.equal(
    uncommented(realip).trim(),
    '',
    'enabling realip before Cloudflare proxies the domain would lose the real client IPs'
  )
  assert.match(realip, /^#\s*real_ip_header CF-Connecting-IP;/m)
  assert.match(realip, /^#\s*set_real_ip_from \d+\.\d+\.\d+\.\d+\/\d+;/m)
  assert.match(realip, /^#\s*real_ip_recursive on;/m)
})

test('fail2ban filter catches status floods and scanner paths', async () => {
  const filter = await read('deploy/fail2ban/filter.d/cof-board.conf')

  assert.match(filter, /\[Definition\]/)
  assert.match(filter, /failregex\s*=[\s\S]*?429\|403\|401/)
  assert.match(filter, /failregex\s*=[\s\S]*?<HOST>/)
  assert.match(filter, /ignoreregex/)

  for (const path of ['\\.env', 'wp-\\(\\?:admin', '\\.git', 'phpmyadmin']) {
    assert.match(filter, new RegExp(path), `scanner path ${path} must be caught`)
  }
})

test('fail2ban jail enables the board and ssh jails with growing bans', async () => {
  const jail = await read('deploy/fail2ban/jail.local')

  assert.match(jail, /\[cof-board\]/)
  assert.match(jail, /filter = cof-board/)
  assert.match(jail, /logpath = \/var\/log\/nginx\/access\.log/)
  assert.match(jail, /\[sshd\]/)
  assert.match(jail, /bantime\.increment = true/)
  assert.match(jail, /bantime\.factor = \d+/)
  assert.match(jail, /maxretry = \d+/)
})

test('systemd drop-in caps memory and sandboxes the service', async () => {
  const dropin = await read('deploy/systemd/cof-board.service.d/10-hardening.conf')
  const high = Number(dropin.match(/^MemoryHigh=(\d+)M$/m)?.[1])
  const max = Number(dropin.match(/^MemoryMax=(\d+)M$/m)?.[1])

  assert.ok(Number.isFinite(high) && Number.isFinite(max), 'memory caps must be set in MiB')
  assert.ok(max > high, 'MemoryMax must sit above MemoryHigh')
  assert.match(dropin, /^NoNewPrivileges=yes$/m)
  assert.match(dropin, /^ProtectSystem=full$/m)
  assert.match(dropin, /^PrivateTmp=yes$/m)
  assert.match(dropin, /^ProtectHome=read-only$/m)
})

test('harden script backs up configs, tests nginx before reload and health-checks', async () => {
  const script = await read('deploy/harden-server.sh')

  assert.match(script, /^set -euo pipefail$/m)
  assert.match(script, /BACKUP_DIR="\/root\/cof-backup-/)
  assert.match(script, /backup_path\(\)/)
  assert.match(script, /cp -a "\$src" "\$dst"/)

  const testIndex = script.indexOf('if ! nginx -t;')
  const reloadIndex = script.indexOf('systemctl reload nginx')
  assert.ok(testIndex > -1, 'the script must validate the config with nginx -t')
  assert.ok(reloadIndex > testIndex, 'nginx -t must run before systemctl reload nginx')
  assert.match(script, /nginx -t \|\| warn/)

  assert.match(script, /HEALTH_URL="http:\/\/127\.0\.0\.1:3000\/api\/health"/)
  assert.match(script, /curl -fsS --max-time 5 "\$HEALTH_URL"/)
})

test('deploy readme documents the load and attack protection', async () => {
  const readme = await read('deploy/README.md')

  assert.match(readme, /^#{2,3}\s+Защита от нагрузки и атак\s*$/m)
  assert.match(readme, /harden-server\.sh/)
  assert.match(readme, /fail2ban/)
  assert.match(readme, /nginx -t/)
})

test('env examples document the trusted proxy, rate limits and body caps', async () => {
  const names = [
    'TRUSTED_PROXY',
    'RATE_LIMIT_SHELL_PER_MIN',
    'RATE_LIMIT_API_PER_MIN',
    'RATE_LIMIT_AUTH_PER_MIN',
    'RATE_LIMIT_REALTIME_PER_MIN',
    'BODY_LIMIT_BYTES',
    'BODY_LIMIT_LARGE_BYTES',
    'SECURITY_ALLOWED_ORIGINS',
    'NUXT_SECURITY_CSP_ENFORCE',
  ]

  for (const relativePath of ['.env.example', 'deploy/.env.production.example']) {
    const env = await read(relativePath)
    for (const name of names) {
      assert.match(
        env,
        new RegExp(`^${name}=`, 'm'),
        `${relativePath} must document ${name}`
      )
    }
  }
})
