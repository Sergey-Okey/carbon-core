export type LoginMethod = 'google' | 'yandex' | 'email'
type OAuthMethod = Exclude<LoginMethod, 'email'>

const lastKey = 'cof-last-login-method'
const pendingKey = 'cof-pending-login-method'
const pendingLifetime = 15 * 60_000

export function lastLoginMethod(): LoginMethod | null {
  try {
    const value = localStorage.getItem(lastKey)
    if (value === 'google' || value === 'yandex' || value === 'email') return value
  } catch {
    // Login must still work when the browser denies storage access.
  }
  return null
}

export function rememberLoginMethod(method: LoginMethod) {
  try {
    localStorage.setItem(lastKey, method)
    localStorage.setItem('carbon-account-known', '1')
  } catch {
    // The hint is optional.
  }
}

export function beginLoginHint(method: OAuthMethod) {
  try {
    sessionStorage.setItem(pendingKey, JSON.stringify({ method, at: Date.now() }))
  } catch {
    // Without per-tab storage we cannot reliably infer the provider.
  }
}

// Account.provider is the original registration provider, which may be
// different from the one used for this particular login.
export function finishLoginHint(verified: boolean) {
  try {
    const raw = sessionStorage.getItem(pendingKey)
    sessionStorage.removeItem(pendingKey)
    if (!verified || !raw) return
    const { method, at } = JSON.parse(raw)
    const elapsed = Date.now() - at
    if (!Number.isFinite(at) || elapsed < 0 || elapsed > pendingLifetime) return
    if (method === 'google' || method === 'yandex') rememberLoginMethod(method)
  } catch {
    // Ignore unavailable or malformed local state.
  }
}
