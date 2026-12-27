import { createHash, randomUUID } from 'node:crypto'
import { getDatabase, withDatabaseTransaction } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { createError } from 'h3'
import { hashPassword, isAuthDatabaseConfigured, verifyPassword } from './authStorage'

export type AdminRecord = {
  id: string
  login: string
  createdAt: string
  lastLoginAt: string | null
}

function db() {
  return getDatabase()
}

async function ensureAdminsTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureSchemaOnce('cof_admins', async () => {
    await sql`
    CREATE TABLE IF NOT EXISTS cof_admins (
      id TEXT PRIMARY KEY,
      login TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    )
    `
  })
}

export async function countAdmins(): Promise<number> {
  const sql = db()
  if (!sql) return 0
  await ensureAdminsTable(sql)
  const rows = (await sql`SELECT COUNT(*)::int AS count FROM cof_admins`) as Array<{ count: number }>
  return Number(rows[0]?.count) || 0
}

export async function createAdmin(login: string, password: string): Promise<AdminRecord | null> {
  const sql = db()
  if (!sql) return null
  await ensureAdminsTable(sql)
  const passwordHash = hashPassword(password)
  const rows = await withDatabaseTransaction(async (tx) => {
    // Serialize bootstrap across processes. Lock and recheck in separate SQL
    // statements so READ COMMITTED observes the first transaction's commit.
    await tx`SELECT pg_advisory_xact_lock(18372649, 1)`
    const existing = await tx`SELECT 1 FROM cof_admins LIMIT 1`
    if (existing.length) {
      throw createError({ statusCode: 409, statusMessage: 'Admin already exists' })
    }
    return await tx`
      INSERT INTO cof_admins (id, login, password_hash)
      VALUES (${randomUUID()}, ${login}, ${passwordHash})
      RETURNING id, login, created_at, last_login_at
    `
  })
  const row = rows[0]
  if (!row) return null
  return {
    id: String(row.id),
    login: String(row.login),
    createdAt: new Date(String(row.created_at)).toISOString(),
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : null,
  }
}

const DUMMY_PASSWORD_HASH = hashPassword('dummy-password-for-timing')

export async function verifyAdminPassword(login: string, password: string): Promise<AdminRecord | null> {
  const sql = db()
  if (!sql) return null
  await ensureAdminsTable(sql)
  const rows = (await sql`
    SELECT id, login, password_hash, created_at, last_login_at
    FROM cof_admins
    WHERE login = ${login}
    LIMIT 1
  `) as Array<Record<string, unknown>>
  const row = rows[0]
  if (!row) {
    verifyPassword(password, DUMMY_PASSWORD_HASH)
    return null
  }
  if (!verifyPassword(password, String(row.password_hash))) return null
  await sql`UPDATE cof_admins SET last_login_at = NOW() WHERE id = ${String(row.id)}`
  return {
    id: String(row.id),
    login: String(row.login),
    createdAt: new Date(String(row.created_at)).toISOString(),
    lastLoginAt: new Date().toISOString(),
  }
}

export async function getAdminSessionVersion(login: string): Promise<number | null> {
  if (!isAuthDatabaseConfigured()) return null
  const sql = db()
  if (!sql) return null
  await ensureAdminsTable(sql)
  const rows = (await sql`
    SELECT password_hash FROM cof_admins WHERE login = ${login} LIMIT 1
  `) as Array<Record<string, unknown>>
  const row = rows[0]
  if (!row) return null
  const passwordHash = String(row.password_hash || '')
  if (!passwordHash) return null
  return Number.parseInt(createHash('sha256').update(passwordHash).digest('hex').slice(0, 12), 16)
}

export async function getAdminByLogin(login: string): Promise<AdminRecord | null> {
  const sql = db()
  if (!sql) return null
  await ensureAdminsTable(sql)
  const rows = (await sql`
    SELECT id, login, created_at, last_login_at FROM cof_admins WHERE login = ${login} LIMIT 1
  `) as Array<Record<string, unknown>>
  const row = rows[0]
  if (!row) return null
  return {
    id: String(row.id),
    login: String(row.login),
    createdAt: new Date(String(row.created_at)).toISOString(),
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : null,
  }
}

export type AdminUserRow = {
  id: string
  email: string
  name: string
  provider: string
  createdAt: string
  lastLoginAt: string | null
}

export async function listUsers(limit = 100): Promise<AdminUserRow[]> {
  const sql = db()
  if (!sql) return []
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)))
  await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`.catch(
    () => undefined,
  )
  let rows: Array<Record<string, unknown>> = []
  try {
    rows = (await sql`
      SELECT id, email, name, provider, created_at, last_login_at
      FROM cof_users
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `) as Array<Record<string, unknown>>
  } catch {
    rows = (await sql`
      SELECT id, email, name, provider, created_at
      FROM cof_users
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `) as Array<Record<string, unknown>>
  }
  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    provider: String(row.provider),
    createdAt: new Date(String(row.created_at)).toISOString(),
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : null,
  }))
}

async function tableCount(kind: 'users' | 'sync' | 'notifications' | 'push' | 'reminders' | 'admins'): Promise<number> {
  const sql = db()
  if (!sql) return 0
  try {
    const rows = (await (() => {
      if (kind === 'users') return sql`SELECT COUNT(*)::int AS count FROM cof_users`
      if (kind === 'sync') return sql`SELECT COUNT(*)::int AS count FROM cof_sync_state`
      if (kind === 'notifications') return sql`SELECT COUNT(*)::int AS count FROM cof_notifications`
      if (kind === 'push') return sql`SELECT COUNT(*)::int AS count FROM cof_push_subscriptions`
      if (kind === 'reminders') return sql`SELECT COUNT(*)::int AS count FROM cof_reminders`
      return sql`SELECT COUNT(*)::int AS count FROM cof_admins`
    })()) as Array<{ count: number }>
    return Number(rows[0]?.count) || 0
  } catch {
    return 0
  }
}

export async function adminDataCounts() {
  const [users, syncStates, notifications, pushSubscriptions, reminders, admins] = await Promise.all([
    tableCount('users'),
    tableCount('sync'),
    tableCount('notifications'),
    tableCount('push'),
    tableCount('reminders'),
    tableCount('admins'),
  ])
  return { users, syncStates, notifications, pushSubscriptions, reminders, admins }
}

export async function databaseLatencyMs(): Promise<number | null> {
  const sql = db()
  if (!sql) return null
  const started = Date.now()
  try {
    await sql`SELECT 1`
    return Date.now() - started
  } catch {
    return null
  }
}
