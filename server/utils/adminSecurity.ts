import { getDatabase } from './database'

// Безопасность аккаунтов: факты из базы и с собственных HTTP-заголовков.
// Секретов здесь нет — только счётчики и состояние защитных слоёв.

export type SecurityFacts = {
  accounts: {
    total: number
    unverified: number
    oauthOnly: number
    sessionsRevoked: number
    staleLogins: number
    neverLoggedIn: number
  }
  resets: {
    total: number
    used: number
    expired: number
    last30: number
  } | null
  headers: Array<{ name: string; present: boolean; value: string }> | null
  checkedAt: string
}

const SECURITY_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-content-type-options',
  'referrer-policy',
  'x-frame-options',
  'permissions-policy',
]

const STALE_LOGIN_DAYS = 90

function toCount(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0
}

async function readAccounts() {
  const sql = getDatabase()
  if (!sql) return null
  try {
    const rows = (await sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE email_verified_at IS NULL)::int AS unverified,
        COUNT(*) FILTER (WHERE password_hash IS NULL)::int AS oauth_only,
        COUNT(*) FILTER (WHERE session_version > 0)::int AS sessions_revoked,
        COUNT(*) FILTER (
          WHERE last_login_at IS NOT NULL
            AND last_login_at < NOW() - INTERVAL '90 days'
        )::int AS stale_logins,
        COUNT(*) FILTER (WHERE last_login_at IS NULL)::int AS never_logged_in
      FROM cof_users
    `) as Array<Record<string, unknown>>
    const row = rows[0] ?? {}
    return {
      total: toCount(row.total),
      unverified: toCount(row.unverified),
      oauthOnly: toCount(row.oauth_only),
      sessionsRevoked: toCount(row.sessions_revoked),
      staleLogins: toCount(row.stale_logins),
      neverLoggedIn: toCount(row.never_logged_in),
    }
  } catch {
    return null
  }
}

async function readResets() {
  const sql = getDatabase()
  if (!sql) return null
  try {
    const rows = (await sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(used_at)::int AS used,
        COUNT(*) FILTER (WHERE used_at IS NULL AND expires_at < NOW())::int AS expired,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '30 days')::int AS last30
      FROM cof_password_reset_tokens
    `) as Array<Record<string, unknown>>
    const row = rows[0] ?? {}
    return {
      total: toCount(row.total),
      used: toCount(row.used),
      expired: toCount(row.expired),
      last30: toCount(row.last30),
    }
  } catch {
    return null
  }
}

export async function readSecurityFacts(origin: string): Promise<SecurityFacts> {
  const accounts = await readAccounts()
  const resets = await readResets()

  let headers: SecurityFacts['headers'] = null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const response = await fetch(origin, {
      method: 'GET',
      signal: controller.signal,
      headers: { 'user-agent': 'cof-admin-security-check' },
    })
    headers = SECURITY_HEADERS.map((name) => {
      const value = response.headers.get(name) || ''
      return { name, present: Boolean(value), value: value.slice(0, 120) }
    })
  } catch {
    headers = null
  } finally {
    clearTimeout(timer)
  }

  return {
    accounts: accounts ?? {
      total: 0,
      unverified: 0,
      oauthOnly: 0,
      sessionsRevoked: 0,
      staleLogins: 0,
      neverLoggedIn: 0,
    },
    resets,
    headers,
    checkedAt: new Date().toISOString(),
  }
}

export const STALE_LOGIN_WINDOW_DAYS = STALE_LOGIN_DAYS