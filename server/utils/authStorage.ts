import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'
import { getDatabase } from './database'
import { deleteAllAiData, ensureAiSchema } from './aiMemory'
import { ensurePushDevicesTable } from './ensureSchema'
import { ensureAllSchemas } from './ensureSchema'
import { ensureSubscriptionsTable } from './subscriptionStorage'
import type { OAuthProfile } from './oauth'

export type AccountProfile = OAuthProfile & {
  
  code: string
  bio: string
  createdAt: string
}

const PUBLIC_CODE_LENGTH = 8
const LOCAL_ID_LENGTH = 8

function createDigitCode(length: number) {
  let out = String(randomInt(1, 10))
  for (let index = 1; index < length; index += 1) {
    out += String(randomInt(0, 10))
  }
  return out
}

async function allocateDigitCode(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  length: number,
  column: 'id' | 'public_code' = 'public_code'
) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = createDigitCode(length)
    const rows =
      column === 'id'
        ? await sql`SELECT 1 FROM cof_users WHERE id = ${code} LIMIT 1`
        : await sql`SELECT 1 FROM cof_users WHERE public_code = ${code} LIMIT 1`
    if (!rows.length) return code
  }
  throw createError({ statusCode: 503, statusMessage: 'Could not allocate user code' })
}

function friendshipHash(a: string, b: string) {
  const [left, right] = a < b ? [a, b] : [b, a]
  return createHash('sha256').update(`friend:${left}:${right}`).digest('hex').slice(0, 32)
}

export function isAuthDatabaseConfigured() {
  return Boolean(getDatabase()) && useRuntimeConfig().authSessionSecret.trim().length >= 32
}

async function ensureUsersTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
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
}

async function ensureEmailVerificationTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureUsersTable(sql)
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
}

async function ensurePasswordResetTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureUsersTable(sql)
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
    SELECT id, email, password_hash, name, avatar, bio, provider, public_code, email_verified_at, created_at
    FROM cof_users
    WHERE email = ${email.trim().toLowerCase()}
    LIMIT 1
  `
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row?.password_hash || !verifyPassword(password, String(row.password_hash))) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
  }
  if (!row.email_verified_at) {
    throw createError({ statusCode: 403, statusMessage: 'Email verification is required' })
  }
  await sql`
    UPDATE cof_users SET last_login_at = NOW() WHERE id = ${String(row.id)}
  `.catch(() => undefined)
  const resolvedId = await resolveLegacyLocalUserId(sql, String(row.id))
  if (resolvedId !== String(row.id)) {
    return getAccountById(resolvedId)
  }
  return mapAccount(await ensureUserPublicCode(sql, row))
}

export async function createEmailVerificationCode(email: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureEmailVerificationTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  const pending = await sql`
    SELECT email, name
    FROM cof_pending_registrations
    WHERE email = ${normalizedEmail}
      AND expires_at > NOW()
    LIMIT 1
  `
  const registration = pending[0] as Record<string, unknown> | undefined
  if (!registration) return null

  const code = String(randomInt(100000, 1000000))
  const codeHash = hashToken(`${normalizedEmail}:${code}`)
  await sql`
    UPDATE cof_pending_registrations
    SET
      code_hash = ${codeHash},
      attempts = 0,
      expires_at = NOW() + INTERVAL '15 minutes',
      created_at = NOW()
    WHERE email = ${normalizedEmail}
  `

  return {
    code,
    email: String(registration.email),
    name: String(registration.name),
  }
}

export async function verifyEmailCode(email: string, code: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureEmailVerificationTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  const rows = await sql`
    SELECT email, password_hash, name, terms_version, code_hash, attempts, expires_at
    FROM cof_pending_registrations
    WHERE email = ${normalizedEmail}
    LIMIT 1
  `
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Pending registration not found' })
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    throw createError({ statusCode: 400, statusMessage: 'Verification code is expired' })
  }
  if (Number(row.attempts || 0) >= 5) {
    throw createError({ statusCode: 429, statusMessage: 'Too many verification attempts' })
  }

  const expected = String(row.code_hash)
  const actual = hashToken(`${normalizedEmail}:${code.trim()}`)
  if (expected !== actual) {
    await sql`
      UPDATE cof_pending_registrations
      SET attempts = attempts + 1
      WHERE email = ${normalizedEmail}
    `
    throw createError({ statusCode: 400, statusMessage: 'Verification code is invalid' })
  }

  const existing = await sql`SELECT id FROM cof_users WHERE email = ${normalizedEmail} LIMIT 1`
  if (existing.length) {
    await sql`DELETE FROM cof_pending_registrations WHERE email = ${normalizedEmail}`
    throw createError({ statusCode: 409, statusMessage: 'Email is already registered' })
  }
  const id = await allocateDigitCode(sql, LOCAL_ID_LENGTH, 'id')
  const verified = await sql`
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
  await sql`DELETE FROM cof_pending_registrations WHERE email = ${normalizedEmail}`
  return mapAccount(verified[0])
}

export async function createPasswordResetToken(email: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensurePasswordResetTable(sql)

  const normalizedEmail = email.trim().toLowerCase()
  const users = await sql`
    SELECT id, email, name
    FROM cof_users
    WHERE email = ${normalizedEmail}
    LIMIT 1
  `
  const user = users[0] as Record<string, unknown> | undefined
  if (!user) return null

  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  await sql`
    UPDATE cof_password_reset_tokens
    SET used_at = NOW()
    WHERE user_id = ${String(user.id)} AND used_at IS NULL
  `
  await sql`
    INSERT INTO cof_password_reset_tokens (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${String(user.id)}, NOW() + INTERVAL '30 minutes')
  `
  return {
    token,
    email: String(user.email),
    name: String(user.name),
  }
}

export async function resetAccountPassword(token: string, password: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensurePasswordResetTable(sql)

  const tokenHash = hashToken(token)
  const rows = await sql`
    SELECT token_hash, user_id
    FROM cof_password_reset_tokens
    WHERE token_hash = ${tokenHash}
      AND used_at IS NULL
      AND expires_at > NOW()
    LIMIT 1
  `
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row) throw createError({ statusCode: 400, statusMessage: 'Password reset link is invalid or expired' })

  await sql`
    UPDATE cof_users
    SET password_hash = ${hashPassword(password)},
        email_verified_at = COALESCE(email_verified_at, NOW()),
        session_version = session_version + 1,
        updated_at = NOW()
    WHERE id = ${String(row.user_id)}
  `
  await sql`
    UPDATE cof_password_reset_tokens
    SET used_at = NOW()
    WHERE token_hash = ${tokenHash}
  `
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


export async function bumpAccountSessionVersion(userId: string) {
  const sql = getDatabase()
  if (!sql) {
    throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  }
  const rows = await sql`
    UPDATE cof_users
    SET session_version = session_version + 1,
        updated_at = NOW()
    WHERE id = ${userId}
    RETURNING session_version
  `
  const row = rows[0] as Record<string, unknown> | undefined
  return Number(row?.session_version || 0)
}

export async function upsertOAuthAccount(profile: OAuthProfile, termsVersion = '') {
  const sql = getDatabase()
  if (!sql) {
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
    const rows = await sql`
      UPDATE cof_users
      SET
        email = ${email},
        name = ${profile.name},
        avatar = CASE WHEN avatar_customized THEN avatar ELSE ${profile.avatar} END,
        email_verified_at = COALESCE(email_verified_at, NOW()),
        updated_at = NOW()
      WHERE id = ${String(byProvider[0].id)}
      RETURNING id, email, name, avatar, bio, provider, public_code, created_at
    `
    return { user: mapAccount(await ensureUserPublicCode(sql, rows[0] as Record<string, unknown>)), created: false }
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
      WHERE id = ${String(byEmail[0].id)}
      RETURNING id, email, name, avatar, bio, provider, public_code, created_at
    `
    return { user: mapAccount(await ensureUserPublicCode(sql, rows[0] as Record<string, unknown>)), created: false }
  }

  if (termsVersion !== '2026-06-07') {
    throw createError({ statusCode: 403, statusMessage: 'Terms consent is required' })
  }

  const id = await allocateDigitCode(sql, LOCAL_ID_LENGTH, 'id')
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
  updates: { name?: string; email?: string; avatar?: string; bio?: string }
) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })
  await ensureUsersTable(sql)
  const currentRows = await sql`
    SELECT id, email, name, avatar, bio, provider, public_code, created_at FROM cof_users WHERE id = ${id} LIMIT 1
  `
  const current = currentRows[0] as Record<string, unknown> | undefined
  if (!current) throw createError({ statusCode: 404, statusMessage: 'Account not found' })

  const email = updates.email?.trim().toLowerCase() || String(current.email)
  const name = updates.name?.trim() || String(current.name)
  const avatar = updates.avatar ?? String(current.avatar || '')
  const bio = updates.bio ?? String(current.bio || '')
  try {
    const rows = await sql`
      UPDATE cof_users
      SET
        email = ${email},
        name = ${name},
        avatar = ${avatar},
        avatar_customized = CASE WHEN ${typeof updates.avatar === 'string'} THEN TRUE ELSE avatar_customized END,
        bio = ${bio},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, email, name, avatar, bio, provider, public_code, created_at
    `
    return mapAccount(await ensureUserPublicCode(sql, rows[0] as Record<string, unknown>))
  } catch {
    throw createError({ statusCode: 409, statusMessage: 'Email is already in use' })
  }
}

export async function deleteAccount(id: string) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Account database is not configured' })

  // GDPR: стираем все следы пользователя. Таблицы создаются лениво,
  // поэтому перед удалением гарантируем полную схему, а не только cof_users.
  await ensureUsersTable(sql)
  await ensureAllSchemas()
  await ensureEmailVerificationTable(sql)
  await ensurePasswordResetTable(sql)
  await ensureSubscriptionsTable(sql)
  // Отдельный ensure устройств закреплён контрактом push.expo.schema.
  await ensurePushDevicesTable(sql)

  const rows = await sql`SELECT email FROM cof_users WHERE id = ${id} LIMIT 1`
  const email = String(rows[0]?.email ?? '').trim().toLowerCase()

  // Дочерние записи раньше родительских. cof_users удаляется последним:
  // при сбое посередине повторный вызов дочистит остаток.
  await sql`DELETE FROM cof_board_presence WHERE user_id = ${id}`
  await sql`
    DELETE FROM cof_board_presence
    WHERE board_id IN (SELECT id FROM cof_shared_boards WHERE owner_id = ${id})
  `
  await sql`DELETE FROM cof_shared_board_members WHERE user_id = ${id}`
  await sql`
    DELETE FROM cof_shared_board_members
    WHERE board_id IN (SELECT id FROM cof_shared_boards WHERE owner_id = ${id})
  `
  await sql`DELETE FROM cof_shared_boards WHERE owner_id = ${id}`
  await sql`DELETE FROM cof_friendships WHERE requester_id = ${id} OR addressee_id = ${id}`
  await sql`DELETE FROM cof_notifications WHERE user_id = ${id}`
  await sql`DELETE FROM cof_push_subscriptions WHERE user_id = ${id}`
  await sql`DELETE FROM cof_push_devices WHERE user_id = ${id}`
  await sql`DELETE FROM cof_notification_rules WHERE user_id = ${id}`
  await sql`DELETE FROM cof_reminders WHERE user_id = ${id}`
  await sql`DELETE FROM cof_sync_state WHERE user_id = ${id}`
  await sql`DELETE FROM cof_user_backups WHERE user_id = ${id}`
  await sql`DELETE FROM cof_password_reset_tokens WHERE user_id = ${id}`
  // Явный ensure AI-схемы закреплён контрактом ai.security.
  await ensureAiSchema()
  await deleteAllAiData(id)
  if (email) {
    await sql`DELETE FROM cof_pending_registrations WHERE email = ${email}`
    await sql`DELETE FROM cof_subscriptions WHERE email = ${email}`
  }
  await sql`DELETE FROM cof_users WHERE id = ${id}`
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
  const code = /^\d{6,10}$/.test(id)
    ? id
    : await allocateDigitCode(sql, PUBLIC_CODE_LENGTH, 'public_code')
  await sql`UPDATE cof_users SET public_code = ${code}, updated_at = NOW() WHERE id = ${id}`
  return { ...row, public_code: code }
}

async function rewriteUserReferences(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  oldId: string,
  newId: string
) {
  await sql`UPDATE cof_sync_state SET user_id = ${newId} WHERE user_id = ${oldId}`
  await sql`UPDATE cof_user_backups SET user_id = ${newId} WHERE user_id = ${oldId}`
  await sql`UPDATE cof_shared_boards SET owner_id = ${newId} WHERE owner_id = ${oldId}`
  await sql`UPDATE cof_shared_board_members SET user_id = ${newId} WHERE user_id = ${oldId}`
  await sql`UPDATE cof_board_presence SET user_id = ${newId} WHERE user_id = ${oldId}`
  await sql`UPDATE cof_password_reset_tokens SET user_id = ${newId} WHERE user_id = ${oldId}`

  const friendships = await sql`
    SELECT id, requester_id, addressee_id, status, created_at, updated_at
    FROM cof_friendships
    WHERE requester_id = ${oldId} OR addressee_id = ${oldId}
  `
  for (const row of friendships) {
    const requester = String(row.requester_id) === oldId ? newId : String(row.requester_id)
    const addressee = String(row.addressee_id) === oldId ? newId : String(row.addressee_id)
    const nextId = friendshipHash(requester, addressee)
    const prevId = String(row.id)
    if (prevId === nextId && requester === String(row.requester_id) && addressee === String(row.addressee_id)) {
      continue
    }
    await sql`DELETE FROM cof_friendships WHERE id = ${prevId}`
    await sql`
      INSERT INTO cof_friendships (id, requester_id, addressee_id, status, created_at, updated_at)
      VALUES (
        ${nextId}, ${requester}, ${addressee}, ${String(row.status)},
        ${row.created_at as string}, ${row.updated_at as string}
      )
      ON CONFLICT (id) DO UPDATE SET
        requester_id = EXCLUDED.requester_id,
        addressee_id = EXCLUDED.addressee_id,
        status = EXCLUDED.status,
        updated_at = NOW()
    `
  }
}


async function resolveLegacyLocalUserId(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  id: string
) {
  if (!id.startsWith('local:')) return id

  const existing = await sql`
    SELECT id, email, name, avatar, bio, provider, public_code, created_at
    FROM cof_users
    WHERE id = ${id}
    LIMIT 1
  `
  const row = existing[0] as Record<string, unknown> | undefined
  if (!row) return id

  const newId = await allocateDigitCode(sql, LOCAL_ID_LENGTH, 'id')
  const email = String(row.email)
  const parkedEmail = `${email}.__mig__.${Date.now()}`

  
  await sql`UPDATE cof_users SET email = ${parkedEmail}, updated_at = NOW() WHERE id = ${id}`
  await sql`
    INSERT INTO cof_users (
      id, email, password_hash, name, avatar, bio, phone, provider, provider_id,
      public_code, terms_accepted_at, terms_version, email_verified_at, created_at, updated_at
    )
    SELECT
      ${newId}, ${email}, password_hash, name, avatar, bio, phone, provider, provider_id,
      ${newId}, terms_accepted_at, terms_version, email_verified_at, created_at, NOW()
    FROM cof_users
    WHERE id = ${id}
  `
  await rewriteUserReferences(sql, id, newId)
  await sql`DELETE FROM cof_users WHERE id = ${id}`
  return newId
}

