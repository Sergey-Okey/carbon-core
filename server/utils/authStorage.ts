import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'
import { TERMS_VERSION } from '../../shared/legal'
import { getDatabase, withDatabaseTransaction } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { verifyLoginPassword } from './loginPasswordPolicy'
import { deleteAllAiData, ensureAiSchema } from './aiMemory'
import { deleteAccountPersonalData } from './accountPersonalData'
import type { OAuthProfile } from './oauth'

export type AccountProfile = OAuthProfile & {
  
  code: string
  bio: string
  createdAt: string
}

const PUBLIC_CODE_LENGTH = 8
const LOCAL_ID_LENGTH = 8

const WEAK_SECRET_MARKERS = [
  'replace-with',
  'change-me',
  'changeme',
  'example',
  'placeholder',
  'secret-here',
  'your-secret',
  'todo',
]

export function assertStrongSessionSecret(value: string, label = 'AUTH_SESSION_SECRET'): string {
  const secret = value.trim()
  const lowered = secret.toLowerCase()
  const weakMarker = WEAK_SECRET_MARKERS.find((marker) => lowered.includes(marker))
  if (secret.length < 32 || weakMarker) {
    throw createError({
      statusCode: 503,
      statusMessage: `${label} is not configured: use a random value of at least 32 characters`,
    })
  }
  return secret
}

function createDigitCode(length: number) {
  let out = String(randomInt(1, 10))
  for (let index = 1; index < length; index += 1) {
    out += String(randomInt(0, 10))
  }
  return out
}

async function allocateDigitCode(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  length: number
) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = createDigitCode(length)
    const rows = await sql`SELECT 1 FROM cof_users WHERE id = ${code} OR public_code = ${code} LIMIT 1`
    if (!rows.length) return code
  }
  throw createError({ statusCode: 503, statusMessage: 'Could not allocate user code' })
}

export function isAuthDatabaseConfigured() {
  if (!getDatabase()) return false
  try {
    assertStrongSessionSecret(useRuntimeConfig().authSessionSecret)
    return true
  } catch {
    return false
  }
}

async function ensureUsersTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureSchemaOnce('auth-users', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT,
        name TEXT NOT NULL,
        avatar TEXT NOT NULL DEFAULT '',
        avatar_customized BOOLEAN NOT NULL DEFAULT FALSE,
        bio TEXT NOT NULL DEFAULT '',
        provider TEXT NOT NULL,
        provider_id TEXT,
        terms_accepted_at TIMESTAMPTZ,
        terms_version TEXT,
        email_verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT ''`
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS avatar_customized BOOLEAN NOT NULL DEFAULT FALSE`
    await sql`
      UPDATE cof_users
      SET avatar_customized = TRUE
      WHERE avatar_customized = FALSE AND avatar LIKE 'data:%'
    `
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ`
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS terms_version TEXT`
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ`
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS public_code TEXT`
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`
  
  
    await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0`
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cof_users_provider_identity
      ON cof_users(provider, provider_id)
      WHERE provider_id IS NOT NULL
    `
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cof_users_public_code_uidx
      ON cof_users(public_code)
      WHERE public_code IS NOT NULL
    `
  })
}

async function ensureEmailVerificationTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureUsersTable(sql)
  await ensureSchemaOnce('auth-pending-registrations', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_pending_registrations (
        email TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        terms_version TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`ALTER TABLE cof_pending_registrations ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`
    await sql`
      CREATE INDEX IF NOT EXISTS cof_pending_registrations_expires_idx
      ON cof_pending_registrations(expires_at)
    `
  })
}

async function ensurePasswordResetTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureUsersTable(sql)
  await ensureSchemaOnce('auth-reset-tokens', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_password_reset_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES cof_users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_password_reset_user_idx
      ON cof_password_reset_tokens(user_id, expires_at)
    `
  })
}

export async function createPendingRegistration(
  email: string,
  password: string,
  name: string,
  termsVersion: string,
  phone = ''
) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureEmailVerificationTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  const normalizedPhone = phone.trim()
  const existing = await sql`SELECT id FROM cof_users WHERE email = ${normalizedEmail} LIMIT 1`
  if (existing.length) throw createError({ statusCode: 409, statusMessage: 'Email is already registered' })

  const code = String(randomInt(100000, 1000000))
  const codeHash = hashToken(`${normalizedEmail}:${code}`)
  await sql`
    INSERT INTO cof_pending_registrations (
      email, password_hash, name, phone, terms_version, code_hash, attempts, expires_at
    )
    VALUES (
      ${normalizedEmail}, ${hashPassword(password)}, ${name.trim()}, ${normalizedPhone}, ${termsVersion},
      ${codeHash}, 0, NOW() + INTERVAL '15 minutes'
    )
    ON CONFLICT (email)
    DO UPDATE SET
      password_hash = EXCLUDED.password_hash,
      name = EXCLUDED.name,
      phone = EXCLUDED.phone,
      terms_version = EXCLUDED.terms_version,
      code_hash = EXCLUDED.code_hash,
      attempts = 0,
      expires_at = EXCLUDED.expires_at,
      created_at = NOW()
  `
  return { code, email: normalizedEmail, name: name.trim(), phone: normalizedPhone }
}

const lastLoginTouchAt = new Map<string, number>()
const LAST_LOGIN_TOUCH_MS = 10 * 60 * 1000

export async function touchAccountLastLogin(userId: string) {
  const sql = getDatabase()
  if (!sql || !userId) return
  const now = Date.now()
  const previous = lastLoginTouchAt.get(userId) || 0
  if (now - previous < LAST_LOGIN_TOUCH_MS) return
  lastLoginTouchAt.set(userId, now)
  await sql`UPDATE cof_users SET last_login_at = NOW() WHERE id = ${userId}`.catch(() => {
    lastLoginTouchAt.delete(userId)
  })
}

export async function loginAccount(email: string, password: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureUsersTable(sql)

  const rows = await sql`
    SELECT id, email, password_hash, name, avatar, bio, provider, public_code, email_verified_at, session_version, created_at
    FROM cof_users
    WHERE email = ${email.trim().toLowerCase()}
    LIMIT 1
  `
  async function verifiedLoginRow(row: Record<string, unknown> | undefined) {
    if (!(await verifyLoginPassword(password, row?.password_hash)) || !row) {
      throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
    }
    if (!row.email_verified_at) {
      throw createError({ statusCode: 403, statusMessage: 'Email verification is required' })
    }
    return row
  }
  let row = await verifiedLoginRow(rows[0])
  await sql`
    UPDATE cof_users SET last_login_at = NOW() WHERE id = ${String(row.id)}
  `.catch(() => undefined)
  const resolvedId = await resolveLegacyLocalUserId(sql, String(row.id))
  if (resolvedId !== String(row.id)) {
    // A legacy-id migration may have raced a password reset; verify the new row.
    const migrated = await sql`
      SELECT id, email, password_hash, name, avatar, bio, provider, public_code, email_verified_at, session_version, created_at
      FROM cof_users WHERE id = ${resolvedId} LIMIT 1
    `
    row = await verifiedLoginRow(migrated[0])
  }
  // Bind the new session to the version read with the verified password hash,
  // not a later session_version which could already represent a password reset.
  return { user: mapAccount(await ensureUserPublicCode(sql, row)), sessionVersion: Number(row.session_version ?? 0) }
}

export async function createEmailVerificationCode(email: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureEmailVerificationTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  const code = String(randomInt(100000, 1000000))
  const codeHash = hashToken(`${normalizedEmail}:${code}`)
  // The pending row can be consumed concurrently; only send a code actually stored.
  const pending = await sql`
    UPDATE cof_pending_registrations
    SET
      code_hash = ${codeHash},
      attempts = 0,
      expires_at = NOW() + INTERVAL '15 minutes',
      created_at = NOW()
    WHERE email = ${normalizedEmail} AND expires_at > NOW()
    RETURNING email, name
  `
  const registration = pending[0]
  if (!registration) return null

  return { code, email: String(registration.email), name: String(registration.name) }
}

export async function verifyEmailCode(email: string, code: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureEmailVerificationTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  const result = await withDatabaseTransaction(async (tx) => {
    // Serialize verification with resends and concurrent attempts. Never use a
    // password/code snapshot read before acquiring the pending row lock.
    const rows = await tx`
      SELECT email, password_hash, name, phone, terms_version, code_hash, attempts, expires_at
      FROM cof_pending_registrations
      WHERE email = ${normalizedEmail}
      FOR UPDATE
    `
    const row = rows[0]
    if (!row) return { error: { statusCode: 404, statusMessage: 'Pending registration not found' } }
    if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
      return { error: { statusCode: 400, statusMessage: 'Verification code is expired' } }
    }
    if (Number(row.attempts || 0) >= 5) {
      return { error: { statusCode: 429, statusMessage: 'Too many verification attempts' } }
    }

    const expected = String(row.code_hash)
    const actual = hashToken(`${normalizedEmail}:${code.trim()}`)
    if (expected !== actual) {
      await tx`
        UPDATE cof_pending_registrations
        SET attempts = attempts + 1
        WHERE email = ${normalizedEmail}
      `
      // Report only after COMMIT, otherwise the attempt counter would roll back.
      return { error: { statusCode: 400, statusMessage: 'Verification code is invalid' } }
    }

    const existing = await tx`SELECT id FROM cof_users WHERE email = ${normalizedEmail} LIMIT 1`
    if (existing.length) {
      await tx`DELETE FROM cof_pending_registrations WHERE email = ${normalizedEmail}`
      return { error: { statusCode: 409, statusMessage: 'Email is already registered' } }
    }
    const id = await allocateDigitCode(tx, LOCAL_ID_LENGTH)
    const verified = await tx`
      INSERT INTO cof_users (
        id, email, password_hash, name, phone, provider, public_code,
        terms_accepted_at, terms_version, email_verified_at
      )
      VALUES (
        ${id}, ${normalizedEmail}, ${String(row.password_hash)}, ${String(row.name)},
        ${String(row.phone || '')}, 'local', ${id},
        NOW(), ${String(row.terms_version)}, NOW()
      )
      RETURNING id, email, name, avatar, bio, phone, provider, public_code, created_at
    `
    await tx`DELETE FROM cof_pending_registrations WHERE email = ${normalizedEmail}`
    return { user: mapAccount(verified[0]) }
  })
  if (result.error) throw createError(result.error)
  return result.user!
}

export async function createPasswordResetToken(email: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensurePasswordResetTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  return withDatabaseTransaction(async (tx) => {
    // Both issuance and redemption lock the account before touching reset rows.
    // This serializes rotation even if two independent requests arrive together.
    const users = await tx`
      SELECT id, email, name
      FROM cof_users
      WHERE email = ${normalizedEmail}
      FOR UPDATE
    `
    const user = users[0]
    if (!user) return null

    const token = randomBytes(32).toString('base64url')
    const tokenHash = hashToken(token)
    await tx`
      UPDATE cof_password_reset_tokens
      SET used_at = NOW()
      WHERE user_id = ${String(user.id)} AND used_at IS NULL
    `
    await tx`
      INSERT INTO cof_password_reset_tokens (token_hash, user_id, expires_at)
      VALUES (${tokenHash}, ${String(user.id)}, NOW() + INTERVAL '30 minutes')
    `
    return { token, email: String(user.email), name: String(user.name) }
  })
}

export async function resetAccountPassword(token: string, password: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensurePasswordResetTable(sql)

  const tokenHash = hashToken(token)
  const invalid = () => createError({ statusCode: 400, statusMessage: 'Password reset link is invalid or expired' })
  return withDatabaseTransaction(async (tx) => {
    const candidate = (await tx`
      SELECT user_id FROM cof_password_reset_tokens
      WHERE token_hash = ${tokenHash} AND used_at IS NULL AND expires_at > statement_timestamp()
    `)[0]
    if (!candidate) throw invalid()
    const user = (await tx`
      SELECT id, email, name FROM cof_users WHERE id = ${String(candidate.user_id)} FOR UPDATE
    `)[0]
    if (!user) throw invalid()
    // Re-check validity after locking the account: a competing reset or rotation
    // may have invalidated this token while we were waiting for the lock.
    const claimed = await tx`
      UPDATE cof_password_reset_tokens SET used_at = NOW()
      WHERE token_hash = ${tokenHash} AND user_id = ${String(user.id)}
        AND used_at IS NULL AND expires_at > statement_timestamp()
      RETURNING user_id
    `
    if (!claimed.length) throw invalid()

    await tx`
      UPDATE cof_users
      SET password_hash = ${hashPassword(password)},
          email_verified_at = COALESCE(email_verified_at, NOW()),
          session_version = session_version + 1,
          updated_at = NOW()
      WHERE id = ${String(user.id)}
    `
    // Older versions could create multiple live tokens; revoke the remainder.
    await tx`UPDATE cof_password_reset_tokens SET used_at = NOW()
      WHERE user_id = ${String(user.id)} AND used_at IS NULL`
    return { email: String(user.email), name: String(user.name ?? '') }
  })
}


export async function getAccountSessionVersion(userId: string) {
  const sql = getDatabase()
  if (!sql) return null
  const rows = await sql`
    SELECT session_version
    FROM cof_users
    WHERE id = ${userId}
    LIMIT 1
  `
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row) return null
  return Number(row.session_version || 0)
}


export async function bumpAccountSessionVersion(userId: string, expectedVersion: number) {
  const sql = getDatabase()
  if (!sql) {
    throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  }
  const rows = await sql`
    UPDATE cof_users
    SET session_version = session_version + 1,
        updated_at = NOW()
    WHERE id = ${userId} AND session_version = ${expectedVersion}
    RETURNING session_version
  `
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row) throw createError({ statusCode: 401, statusMessage: 'Session expired. Sign in again.' })
  return Number(row.session_version)
}

function requireCurrentTerms(termsVersion: string) {
  if (termsVersion !== TERMS_VERSION) {
    throw createError({ statusCode: 403, statusMessage: 'Terms consent is required' })
  }
}

export async function upsertOAuthAccount(profile: OAuthProfile, termsVersion = '') {
  const sql = getDatabase()
  if (!sql) {
    requireCurrentTerms(termsVersion)
    return {
      user: {
        ...profile,
        code: profile.code || createDigitCode(PUBLIC_CODE_LENGTH),
        bio: '',
        createdAt: new Date().toISOString(),
      } satisfies AccountProfile,
      created: true,
    }
  }
  await ensureUsersTable(sql)

  const providerId = profile.id.slice(profile.provider.length + 1)
  const email = profile.email.trim().toLowerCase()
  const byProvider = await sql`
    SELECT id FROM cof_users
    WHERE id = ${profile.id}
       OR (provider = ${profile.provider} AND provider_id = ${providerId})
    LIMIT 1
  `

  if (byProvider.length) {
    // Email is verified by the provider. Rotate its authority under the same
    // account lock used for issuing/redeeming password-reset links. A link
    // sent to an old address must not survive the verified address change.
    await ensurePasswordResetTable(sql)
    const accountId = String(byProvider[0].id)
    const updated = await withDatabaseTransaction(async tx => {
      const current = (await tx`SELECT id, email FROM cof_users WHERE id = ${accountId} FOR UPDATE`)[0]
      if (!current) throw createError({ statusCode: 409, statusMessage: 'Account identity changed. Sign in again.' })
      const emailChanged = String(current.email).trim().toLowerCase() !== email
      const rows = await tx`
        UPDATE cof_users
        SET
          email = ${email},
          name = ${profile.name},
          avatar = CASE WHEN avatar_customized THEN avatar ELSE ${profile.avatar} END,
          email_verified_at = CASE WHEN ${emailChanged} THEN NOW() ELSE COALESCE(email_verified_at, NOW()) END,
          updated_at = NOW()
        WHERE id = ${accountId}
        RETURNING id, email, name, avatar, bio, provider, public_code, created_at
      `
      if (emailChanged) await tx`
        UPDATE cof_password_reset_tokens SET used_at = NOW()
        WHERE user_id = ${accountId} AND used_at IS NULL
      `
      return rows[0]
    })
    return { user: mapAccount(await ensureUserPublicCode(sql, updated)), created: false }
  }

  
  const byEmail = await sql`
    SELECT id FROM cof_users WHERE email = ${email} LIMIT 1
  `
  if (byEmail.length) {
    const rows = await sql`
      UPDATE cof_users
      SET
        name = COALESCE(NULLIF(${profile.name}, ''), name),
        avatar = CASE WHEN avatar_customized THEN avatar ELSE COALESCE(NULLIF(${profile.avatar}, ''), avatar) END,
        email_verified_at = COALESCE(email_verified_at, NOW()),
        updated_at = NOW()
      WHERE id = ${String(byEmail[0].id)} AND email = ${email}
      RETURNING id, email, name, avatar, bio, provider, public_code, created_at
    `
    if (!rows[0]) throw createError({ statusCode: 409, statusMessage: 'Account identity changed. Sign in again.' })
    return { user: mapAccount(await ensureUserPublicCode(sql, rows[0] as Record<string, unknown>)), created: false }
  }

  requireCurrentTerms(termsVersion)
  const id = await allocateDigitCode(sql, LOCAL_ID_LENGTH)
  const publicCode = id
  const rows = await sql`
    INSERT INTO cof_users (
      id, email, name, avatar, provider, provider_id, public_code,
      terms_accepted_at, terms_version, email_verified_at
    )
    VALUES (
      ${id}, ${email}, ${profile.name}, ${profile.avatar},
      ${profile.provider}, ${providerId}, ${publicCode}, NOW(), ${termsVersion}, NOW()
    )
    RETURNING id, email, name, avatar, bio, provider, public_code, created_at
  `
  return { user: mapAccount(rows[0] as Record<string, unknown>), created: true }
}

export async function getAccountById(id: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureUsersTable(sql)

  const resolvedId = await resolveLegacyLocalUserId(sql, id)
  const rows = await sql`
    SELECT id, email, name, avatar, bio, provider, public_code, created_at
    FROM cof_users
    WHERE id = ${resolvedId}
    LIMIT 1
  `
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  return mapAccount(await ensureUserPublicCode(sql, row))
}
export async function updateAccount(
  id: string,
  updates: { name?: string; expectedEmail?: string; avatar?: string; bio?: string }
) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureUsersTable(sql)
  const currentRows = await sql`
    SELECT id, email, name, avatar, bio, provider, public_code, created_at FROM cof_users WHERE id = ${id} LIMIT 1
  `
  const current = currentRows[0] as Record<string, unknown> | undefined
  if (!current) throw createError({ statusCode: 404, statusMessage: 'Account not found' })

  if (updates.expectedEmail && updates.expectedEmail !== String(current.email).trim().toLowerCase()) {
    throw createError({ statusCode: 400, statusMessage: 'Email changes require verification' })
  }
  const name = updates.name?.trim() || String(current.name)
  const avatar = updates.avatar ?? String(current.avatar || '')
  const bio = updates.bio ?? String(current.bio || '')
  try {
    const rows = await sql`
      UPDATE cof_users
      SET
        name = ${name},
        avatar = ${avatar},
        avatar_customized = CASE WHEN ${typeof updates.avatar === 'string'} THEN TRUE ELSE avatar_customized END,
        bio = ${bio},
        updated_at = NOW()
      WHERE id = ${id}
        AND (${updates.expectedEmail || null}::text IS NULL OR LOWER(email) = ${updates.expectedEmail || null})
      RETURNING id, email, name, avatar, bio, provider, public_code, created_at
    `
    if (!rows[0]) {
      throw createError({ statusCode: 409, statusMessage: 'Profile changed. Refresh and retry.' })
    }
    return mapAccount(await ensureUserPublicCode(sql, rows[0] as Record<string, unknown>))
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    throw createError({ statusCode: 503, statusMessage: 'Profile update unavailable' })
  }
}

export async function deleteAccount(id: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureUsersTable(sql)
  await sql`
    CREATE TABLE IF NOT EXISTS cof_sync_state (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await ensureAiSchema()
  // Lock the account first, so owner-scoped writes using FOR KEY SHARE
  // cannot recreate live personal rows after a successful deletion.
  await withDatabaseTransaction(async (tx) => {
    const account = (await tx`SELECT id, email FROM cof_users WHERE id = ${id} FOR UPDATE`)[0]
    if (!account) return // an already-completed concurrent deletion is idempotent
    await tx`DELETE FROM cof_sync_state WHERE user_id = ${id}`
    await deleteAllAiData(id, tx)
    await deleteAccountPersonalData(tx, id, String(account.email || ''))
    await tx`DELETE FROM cof_users WHERE id = ${id}`
  })
}

export function hashPassword(password: string) {
  const salt = randomBytes(16)
  const derived = scryptSync(password, salt, 64)
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function verifyPassword(password: string, stored: string) {
  const [algorithm, saltHex, hashHex] = stored.split(':')
  if (algorithm !== 'scrypt' || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, 'hex')
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function mapAccount(row: Record<string, unknown>): AccountProfile {
  const id = String(row.id)
  const code = String(row.public_code || '').trim() || (/^\d{6,10}$/.test(id) ? id : '')
  return {
    id,
    code,
    email: String(row.email),
    name: String(row.name),
    avatar: String(row.avatar || ''),
    bio: String(row.bio || ''),
    provider: String(row.provider) as AccountProfile['provider'],
    createdAt: new Date(String(row.created_at)).toISOString(),
  }
}

async function ensureUserPublicCode(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  row: Record<string, unknown>
) {
  const existing = String(row.public_code || '').trim()
  if (/^\d{6,10}$/.test(existing)) return row
  const id = String(row.id)
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = attempt === 0 && /^\d{6,10}$/.test(id)
      ? id
      : await allocateDigitCode(sql, PUBLIC_CODE_LENGTH)
    try {
      // Concurrent readers cannot replace a public code once another request
      // has allocated it. Return the committed winner, not a stale candidate.
      const updated = await sql`UPDATE cof_users SET public_code = ${code}, updated_at = NOW()
        WHERE id = ${id} AND (public_code IS NULL OR public_code !~ '^[0-9]{6,10}$')
        RETURNING public_code`
      if (updated.length) return { ...row, public_code: updated[0].public_code }
      const winner = (await sql`SELECT public_code FROM cof_users WHERE id = ${id}`)[0]
      if (!winner) throw createError({ statusCode: 404, statusMessage: 'Account not found' })
      if (/^\d{6,10}$/.test(String(winner.public_code || ''))) return { ...row, public_code: winner.public_code }
    } catch (error) {
      // Allocation pre-check is advisory; the unique index is authoritative.
      if ((error as { code?: string }).code !== '23505') throw error
    }
  }
  throw createError({ statusCode: 503, statusMessage: 'Could not allocate user code' })
}

// IDs are internal, immutable owner keys. A separate public_code is already
// used for numeric friend lookup. Rewriting local: IDs during login can lose
// AI state and other owner-scoped rows added since the original migration.
async function resolveLegacyLocalUserId(
  _sql: NonNullable<ReturnType<typeof getDatabase>>,
  id: string
) {
  return id
}
