import { createHash, timingSafeEqual } from 'node:crypto'
import { getDatabase } from './database'

export type FriendshipStatus = 'pending' | 'accepted' | 'blocked'
export type PublicUser = {
  id: string
  code: string
  name: string
  avatar: string
}

export type FriendshipView = {
  id: string
  status: FriendshipStatus
  direction: 'outgoing' | 'incoming' | 'mutual'
  user: PublicUser
  createdAt: string
  updatedAt: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mapPublicUser(row: Record<string, unknown>): PublicUser {
  const id = String(row.id || '')
  const code = String(row.public_code || '').trim() || (/^\d{6,12}$/.test(id) ? id : '')
  return {
    id,
    code,
    name: String(row.name || 'Пользователь').slice(0, 80),
    avatar: String(row.avatar || ''),
  }
}

/** Escape % _ \ for ILIKE ... ESCAPE '\' */
export function escapeLikePattern(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

export function normalizeSearchQuery(raw: unknown) {
  if (typeof raw !== 'string') return ''
  return raw.trim().slice(0, 128)
}

export function isValidUserIdParam(value: unknown): value is string {
  // Short digit codes (6–12), legacy provider:subject, and alnum device ids.
  return typeof value === 'string' && /^(\d{6,12}|[a-zA-Z0-9_.:-]{8,128})$/.test(value)
}

async function ensureFriendTables(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS cof_friendships (
      id TEXT PRIMARY KEY,
      requester_id TEXT NOT NULL,
      addressee_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT cof_friendships_not_self CHECK (requester_id <> addressee_id),
      CONSTRAINT cof_friendships_status_chk CHECK (status IN ('pending', 'accepted', 'blocked'))
    )
  `
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS cof_friendships_pair_uidx
    ON cof_friendships (
      LEAST(requester_id, addressee_id),
      GREATEST(requester_id, addressee_id)
    )
  `
  await sql`
    CREATE INDEX IF NOT EXISTS cof_friendships_requester_idx
    ON cof_friendships (requester_id, status)
  `
  await sql`
    CREATE INDEX IF NOT EXISTS cof_friendships_addressee_idx
    ON cof_friendships (addressee_id, status)
  `
  // Best-effort: public digit codes live on cof_users (created by auth schema).
  await sql`ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS public_code TEXT`.catch(() => [])
}

function friendshipId(a: string, b: string) {
  const [left, right] = a < b ? [a, b] : [b, a]
  return createHash('sha256').update(`friend:${left}:${right}`).digest('hex').slice(0, 32)
}

function mapFriendship(
  row: Record<string, unknown>,
  viewerId: string
): FriendshipView {
  const requesterId = String(row.requester_id)
  const addresseeId = String(row.addressee_id)
  const other =
    requesterId === viewerId
      ? {
          id: addresseeId,
          code: String(row.addressee_code || '').trim() || (/^\d{6,12}$/.test(addresseeId) ? addresseeId : ''),
          name: String(row.addressee_name || 'Пользователь'),
          avatar: String(row.addressee_avatar || ''),
        }
      : {
          id: requesterId,
          code: String(row.requester_code || '').trim() || (/^\d{6,12}$/.test(requesterId) ? requesterId : ''),
          name: String(row.requester_name || 'Пользователь'),
          avatar: String(row.requester_avatar || ''),
        }

  let direction: FriendshipView['direction'] = 'mutual'
  const status = String(row.status) as FriendshipStatus
  if (status === 'pending') {
    direction = requesterId === viewerId ? 'outgoing' : 'incoming'
  }

  return {
    id: String(row.id),
    status,
    direction,
    user: {
      id: other.id,
      code: other.code,
      name: other.name.slice(0, 80),
      avatar: other.avatar,
    },
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at || ''),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at || ''),
  }
}

export async function searchUsers(viewerId: string, rawQuery: unknown): Promise<PublicUser[]> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureFriendTables(sql)

  const query = normalizeSearchQuery(rawQuery)
  if (query.length < 2) return []

  const digitsOnly = query.replace(/\D/g, '')
  const looksLikeEmail = query.includes('@') && query.length <= 254
  const looksLikeCode = /^\d{6,12}$/.test(digitsOnly)
  const looksLikeId = !looksLikeCode && isValidUserIdParam(query)
  const like = `%${escapeLikePattern(query)}%`
  const idLookup = looksLikeCode ? digitsOnly : query

  const rows = looksLikeEmail
    ? await sql`
        SELECT id, name, avatar, public_code
        FROM cof_users
        WHERE id <> ${viewerId}
          AND email_verified_at IS NOT NULL
          AND lower(email) = ${query.toLowerCase()}
        LIMIT 10
      `
    : looksLikeCode || looksLikeId
      ? await sql`
          SELECT id, name, avatar, public_code
          FROM cof_users
          WHERE id <> ${viewerId}
            AND email_verified_at IS NOT NULL
            AND (id = ${idLookup} OR public_code = ${idLookup})
          LIMIT 1
        `
      : await sql`
          SELECT id, name, avatar, public_code
          FROM cof_users
          WHERE id <> ${viewerId}
            AND email_verified_at IS NOT NULL
            AND name ILIKE ${like} ESCAPE '\'
          ORDER BY name ASC
          LIMIT 20
        `

  return rows.map((row) => mapPublicUser(row as Record<string, unknown>))
}

export async function listFriendships(viewerId: string): Promise<FriendshipView[]> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureFriendTables(sql)

  const rows = await sql`
    SELECT
      f.id,
      f.requester_id,
      f.addressee_id,
      f.status,
      f.created_at,
      f.updated_at,
      req.name AS requester_name,
      req.avatar AS requester_avatar,
      req.public_code AS requester_code,
      adr.name AS addressee_name,
      adr.avatar AS addressee_avatar,
      adr.public_code AS addressee_code
    FROM cof_friendships f
    INNER JOIN cof_users req ON req.id = f.requester_id
    INNER JOIN cof_users adr ON adr.id = f.addressee_id
    WHERE (f.requester_id = ${viewerId} OR f.addressee_id = ${viewerId})
      AND f.status IN ('pending', 'accepted')
    ORDER BY f.updated_at DESC
    LIMIT 200
  `

  return rows.map((row) => mapFriendship(row as Record<string, unknown>, viewerId))
}

export async function requestFriendship(viewerId: string, targetUserId: string) {
  if (!isValidUserIdParam(targetUserId)) throw new TypeError('Invalid user id')
  if (targetUserId === viewerId) throw new Error('Self')

  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureFriendTables(sql)

  const target = await sql`
    SELECT id FROM cof_users
    WHERE id = ${targetUserId} AND email_verified_at IS NOT NULL
    LIMIT 1
  `
  if (!target[0]) throw new Error('Not found')

  const existing = await sql`
    SELECT id, requester_id, addressee_id, status
    FROM cof_friendships
    WHERE LEAST(requester_id, addressee_id) = LEAST(${viewerId}, ${targetUserId})
      AND GREATEST(requester_id, addressee_id) = GREATEST(${viewerId}, ${targetUserId})
    LIMIT 1
  `
  const row = existing[0] as Record<string, unknown> | undefined
  if (row) {
    const status = String(row.status)
    if (status === 'blocked') throw new Error('Blocked')
    if (status === 'accepted') throw new Error('Already friends')
    if (status === 'pending') {
      // If the other person already requested us, accept instead of duplicating.
      if (String(row.addressee_id) === viewerId) {
        return acceptFriendship(viewerId, String(row.id))
      }
      throw new Error('Pending')
    }
  }

  const id = friendshipId(viewerId, targetUserId)
  await sql`
    INSERT INTO cof_friendships (id, requester_id, addressee_id, status)
    VALUES (${id}, ${viewerId}, ${targetUserId}, 'pending')
  `

  const listed = await listFriendships(viewerId)
  return listed.find((item) => item.id === id) || null
}

export async function acceptFriendship(viewerId: string, friendshipIdValue: string) {
  if (!isValidUserIdParam(friendshipIdValue) && !/^[a-f0-9]{16,64}$/i.test(friendshipIdValue)) {
    throw new TypeError('Invalid friendship id')
  }

  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureFriendTables(sql)

  const rows = await sql`
    UPDATE cof_friendships
    SET status = 'accepted', updated_at = NOW()
    WHERE id = ${friendshipIdValue}
      AND addressee_id = ${viewerId}
      AND status = 'pending'
    RETURNING id
  `
  if (!rows[0]) throw new Error('Forbidden')

  const listed = await listFriendships(viewerId)
  return listed.find((item) => item.id === friendshipIdValue) || null
}

export async function declineOrRemoveFriendship(viewerId: string, friendshipIdValue: string) {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureFriendTables(sql)

  const rows = await sql`
    DELETE FROM cof_friendships
    WHERE id = ${friendshipIdValue}
      AND (requester_id = ${viewerId} OR addressee_id = ${viewerId})
    RETURNING id
  `
  if (!rows[0]) throw new Error('Forbidden')
  return { ok: true as const }
}

export async function areAcceptedFriends(userA: string, userB: string) {
  const sql = getDatabase()
  if (!sql) return false
  await ensureFriendTables(sql)
  const rows = await sql`
    SELECT 1
    FROM cof_friendships
    WHERE status = 'accepted'
      AND LEAST(requester_id, addressee_id) = LEAST(${userA}, ${userB})
      AND GREATEST(requester_id, addressee_id) = GREATEST(${userA}, ${userB})
    LIMIT 1
  `
  return rows.length > 0
}

/** Constant-time compare for opaque tokens if needed later. */
export function safeEqualText(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export async function ensureFriendsSchema() {
  const sql = getDatabase()
  if (!sql) return
  await ensureFriendTables(sql)
}
