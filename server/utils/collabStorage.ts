import { getDatabase } from './database'
import { areAcceptedFriends, isValidUserIdParam } from './friendStorage'
import {
  getSharedBoardForUser,
  toClientBoardDoc,
} from './boardStorage'

export type BoardPresenceUser = {
  userId: string
  name: string
  avatar: string
  lastSeen: string
  cursorX: number | null
  cursorY: number | null
  accentColor?: string
}

async function ensurePresenceTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  const { ensureSchemaOnce } = await import('./schemaOnce')
  await ensureSchemaOnce('cof_board_presence', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_board_presence (
        board_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        avatar TEXT NOT NULL DEFAULT '',
        cursor_x DOUBLE PRECISION,
        cursor_y DOUBLE PRECISION,
        accent_color TEXT NOT NULL DEFAULT '',
        last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (board_id, user_id)
      )
    `
    await sql`ALTER TABLE cof_board_presence ADD COLUMN IF NOT EXISTS cursor_x DOUBLE PRECISION`
    await sql`ALTER TABLE cof_board_presence ADD COLUMN IF NOT EXISTS cursor_y DOUBLE PRECISION`
    await sql`ALTER TABLE cof_board_presence ADD COLUMN IF NOT EXISTS accent_color TEXT NOT NULL DEFAULT ''`
    await sql`
      CREATE INDEX IF NOT EXISTS cof_board_presence_seen_idx
      ON cof_board_presence (board_id, last_seen DESC)
    `
  })
}

export async function inviteFriendToBoard(
  ownerId: string,
  boardId: string,
  friendUserId: string
) {
  if (!isValidUserIdParam(boardId) || !isValidUserIdParam(friendUserId)) {
    throw new TypeError('Invalid id')
  }
  if (friendUserId === ownerId) throw new Error('Self')

  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const board = await getSharedBoardForUser(boardId, ownerId)
  if (!board || board.role !== 'owner') throw new Error('Forbidden')

  const friends = await areAcceptedFriends(ownerId, friendUserId)
  if (!friends) throw new Error('Not friends')

  const userRows = await sql`
    SELECT id FROM cof_users
    WHERE id = ${friendUserId} AND email_verified_at IS NOT NULL
    LIMIT 1
  `
  if (!userRows[0]) throw new Error('Not found')

  await sql`
    INSERT INTO cof_shared_board_members (board_id, user_id, role)
    VALUES (${boardId}, ${friendUserId}, 'editor')
    ON CONFLICT (board_id, user_id) DO UPDATE
    SET role = CASE
          WHEN cof_shared_board_members.role = 'owner' THEN 'owner'
          ELSE 'editor'
        END,
        invite_status = 'pending'
  `

  return getSharedBoardForUser(boardId, ownerId)
}

export async function removeBoardMember(
  ownerId: string,
  boardId: string,
  memberId: string
) {
  if (!isValidUserIdParam(boardId) || !isValidUserIdParam(memberId)) {
    throw new TypeError('Invalid id')
  }
  if (memberId === ownerId) throw new Error('Self')

  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const board = await getSharedBoardForUser(boardId, ownerId)
  if (!board || board.role !== 'owner') throw new Error('Forbidden')

  const removed = await sql`
    DELETE FROM cof_shared_board_members
    WHERE board_id = ${boardId}
      AND user_id = ${memberId}
      AND role <> 'owner'
    RETURNING user_id
  `
  if (!removed[0]) throw new Error('Not found')

  await sql`
    DELETE FROM cof_board_presence
    WHERE board_id = ${boardId} AND user_id = ${memberId}
  `

  return {
    board,
    memberId,
  }
}

export async function updateBoardMemberRole(
  ownerId: string,
  boardId: string,
  memberId: string,
  role: 'editor' | 'viewer' | 'copy'
) {
  if (!isValidUserIdParam(boardId) || !isValidUserIdParam(memberId)) {
    throw new TypeError('Invalid id')
  }
  if (memberId === ownerId) throw new Error('Self')

  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  const board = await getSharedBoardForUser(boardId, ownerId)
  if (!board || board.role !== 'owner') throw new Error('Forbidden')

  const updated = await sql`
    UPDATE cof_shared_board_members
    SET role = ${role}
    WHERE board_id = ${boardId}
      AND user_id = ${memberId}
      AND invite_status = 'accepted'
      AND role <> 'owner'
    RETURNING user_id
  `
  if (!updated[0]) throw new Error('Not found')
  return { board, memberId, role }
}

export async function listBoardMembers(userId: string, boardId: string) {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const board = await getSharedBoardForUser(boardId, userId)
  if (!board) throw new Error('Forbidden')

  const rows = await sql`
    SELECT
      m.user_id,
      m.role,
      m.joined_at,
      u.name,
      u.avatar
    FROM cof_shared_board_members m
    INNER JOIN cof_users u ON u.id = m.user_id
    WHERE m.board_id = ${boardId}
      AND m.invite_status = 'accepted'
    ORDER BY
      CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END,
      m.joined_at ASC
    LIMIT 50
  `

  return {
    board: toClientBoardDoc(board),
    members: rows.map((row) => ({
      userId: String(row.user_id),
      role: row.role === 'owner' ? 'owner' : row.role === 'viewer' ? 'viewer' : row.role === 'copy' ? 'copy' : 'editor',
      name: String(row.name || 'Пользователь').slice(0, 80),
      avatar: String(row.avatar || ''),
      joinedAt:
        row.joined_at instanceof Date
          ? row.joined_at.toISOString()
          : String(row.joined_at || ''),
    })),
  }
}

export async function touchBoardPresence(
  userId: string,
  boardId: string,
  name: string,
  avatar: string,
  cursor?: { x: number | null; y: number | null },
  accentColor?: string
) {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const board = await getSharedBoardForUser(boardId, userId)
  if (!board) throw new Error('Forbidden')

  await ensurePresenceTable(sql)
  const safeName = (name || 'Участник').trim().slice(0, 80) || 'Участник'
  const safeAvatar = (avatar || '').slice(0, 500)
  const safeAccent = (accentColor || '').trim().slice(0, 32)
  const cursorX =
    typeof cursor?.x === 'number' && Number.isFinite(cursor.x) ? cursor.x : null
  const cursorY =
    typeof cursor?.y === 'number' && Number.isFinite(cursor.y) ? cursor.y : null

  const written = await sql`
    INSERT INTO cof_board_presence (board_id, user_id, name, avatar, cursor_x, cursor_y, accent_color, last_seen)
    SELECT ${boardId}, id, ${safeName}, ${safeAvatar}, ${cursorX}, ${cursorY}, ${safeAccent}, NOW()
    FROM cof_users WHERE id = ${userId} FOR KEY SHARE
    ON CONFLICT (board_id, user_id)
    DO UPDATE SET
      name = EXCLUDED.name,
      avatar = EXCLUDED.avatar,
      cursor_x = COALESCE(EXCLUDED.cursor_x, cof_board_presence.cursor_x),
      cursor_y = COALESCE(EXCLUDED.cursor_y, cof_board_presence.cursor_y),
      accent_color = CASE
        WHEN EXCLUDED.accent_color <> '' THEN EXCLUDED.accent_color
        ELSE cof_board_presence.accent_color
      END,
      last_seen = NOW()
    RETURNING user_id
  `
  if (!written.length) throw new Error('Forbidden')

  await sql`
    DELETE FROM cof_board_presence
    WHERE board_id = ${boardId}
      AND last_seen < NOW() - INTERVAL '20 seconds'
  `

  return listBoardPresence(userId, boardId)
}

export async function leaveBoardPresence(userId: string, boardId: string) {
  if (!isValidUserIdParam(boardId) || !isValidUserIdParam(userId)) {
    throw new TypeError('Invalid id')
  }
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  await ensurePresenceTable(sql)
  await sql`
    DELETE FROM cof_board_presence
    WHERE board_id = ${boardId} AND user_id = ${userId}
  `
}

export async function listBoardPresence(
  userId: string,
  boardId: string
): Promise<BoardPresenceUser[]> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const board = await getSharedBoardForUser(boardId, userId)
  if (!board) throw new Error('Forbidden')

  await ensurePresenceTable(sql)
  const rows = await sql`
    SELECT user_id, name, avatar, cursor_x, cursor_y, accent_color, last_seen
    FROM cof_board_presence
    WHERE board_id = ${boardId}
      AND last_seen > NOW() - INTERVAL '12 seconds'
    ORDER BY last_seen DESC
    LIMIT 20
  `

  return rows.map((row) => ({
    userId: String(row.user_id),
    name: String(row.name || 'Участник').slice(0, 80),
    avatar: String(row.avatar || ''),
    accentColor: String(row.accent_color || '').slice(0, 32),
    cursorX:
      row.cursor_x == null || !Number.isFinite(Number(row.cursor_x))
        ? null
        : Number(row.cursor_x),
    cursorY:
      row.cursor_y == null || !Number.isFinite(Number(row.cursor_y))
        ? null
        : Number(row.cursor_y),
    lastSeen:
      row.last_seen instanceof Date
        ? row.last_seen.toISOString()
        : String(row.last_seen || ''),
  }))
}

export async function ensureCollabSchema() {
  const sql = getDatabase()
  if (!sql) return
  await ensurePresenceTable(sql)
}

