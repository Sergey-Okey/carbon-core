const DEFAULT_TARGET = 'http://127.0.0.1:3005'
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * E2E specs exercise writes and should never target a public deployment by
 * accident. Remote test environments require a deliberate opt-in.
 * @param {string | undefined} configured
 * @param {string | undefined} allowRemote
 * @returns {string}
 */
export function resolveE2ETarget(configured, allowRemote) {
  const target = configured?.trim() || DEFAULT_TARGET
  let url
  try {
    url = new URL(target)
  } catch {
    throw new Error('COF_E2E_BASE_URL must be an absolute HTTP(S) URL')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('COF_E2E_BASE_URL must be an HTTP(S) URL without credentials')
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase()) && allowRemote !== '1') {
    throw new Error('E2E tests require a loopback target by default; set COF_E2E_ALLOW_TARGET=1 only for an explicitly authorized test environment')
  }
  return target
}

/**
 * Return a local development launch specification for the validated target.
 * HTTPS or deliberately authorized non-local fixtures must already be running;
 * never create or reuse an unrelated HTTP dev process for those targets.
 * @param {string} target
 * @param {Record<string, string | undefined>} env
 */
export function resolveE2EWebServer(target, env = {}) {
  const url = new URL(target)
  const host = url.hostname.toLowerCase()
  if (!LOOPBACK_HOSTS.has(host) || url.protocol !== 'http:') return undefined
  const port = url.port || '80'
  const loopback = host === '[::1]' ? '::1' : host
  return {
    command: 'npm run dev -- ' + port + ' --host ' + loopback,
    reuseExistingServer: !env.CI && env.COF_E2E_REUSE_SERVER === '1',
  }
}
