import { randomBytes } from 'node:crypto'
import { getDatabase } from './database'
import { sharedBoardContentFingerprint } from '../../shared/sharedBoardSyncPolicy.ts'
import type { BoardDoc } from '~/types/branch.types'

export type SharedBoardRole = 'owner' | 'editor' | 'viewer' | 'copy' | 'member'

export type SharedBoardRecord = {
  id: string
  ownerId: string
  inviteCode: string
  name: string
  icon: string
  markerColor: string
  branches: unknown[]
  edges: unknown[]
  tasks?: unknown[]
  updatedAt: string
  revision: number
  role?: SharedBoardRole
}

export type SharedBoardSummary = {
  id: string
  name: string
  icon: string
  markerColor: string
  inviteCode?: string
  updatedAt: string
  revision: number
  role: SharedBoardRole
  ownerId: string
  ownerName: string
  inviteStatus?: 'pending' | 'accepted'
}

function normalizeMemberRole(raw: unknown): SharedBoardRole {
  const role = String(raw || '')
  if (role === 'owner') return 'owner'
  if (role === 'viewer') return 'viewer'
  if (role === 'copy') return 'copy'
  if (role === 'editor') return 'editor'
  
  return 'editor'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createInviteCode() {
  return randomBytes(16).toString('hex').toUpperCase().slice(0, 32)
}

export function normalizeBoardPayload(value: unknown): Pick<
  BoardDoc,
  | 'id'
  | 'name'
  | 'icon'
  | 'markerColor'
  | 'branches'
  | 'edges'
  | 'tasks'
  | 'updatedAt'
  | 'revision'
> {
  if (!isRecord(value)) throw new TypeError('Invalid board')
  const id = typeof value.id === 'string' ? value.id.trim() : ''
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  if (!id || id.length > 80) throw new TypeError('Invalid board id')
  if (!name || name.length > 48) throw new TypeError('Invalid board name')

  return {
    id,
    name,
    icon: typeof value.icon === 'string' && value.icon ? value.icon : 'folder-kanban',
    markerColor:
      typeof value.markerColor === 'string' && value.markerColor
        ? value.markerColor
        : '#d6d6d6',
    branches: Array.isArray(value.branches) ? value.branches : [],
    edges: Array.isArray(value.edges) ? value.edges : [],
    tasks: Array.isArray(value.tasks) ? (value.tasks as BoardDoc['tasks']) : [],
    updatedAt:
      typeof value.updatedAt === 'string' && value.updatedAt
        ? value.updatedAt
        : new Date().toISOString(),
    revision:
      typeof value.revision === 'number' && Number.isInteger(value.revision)
        ? value.revision
        : undefined,
  }
}

async function ensureBoardTables(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  const { ensureSchemaOnce } = await import('./schemaOnce')
  await ensureSchemaOnce('cof_shared_boards', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_shared_boards (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        invite_code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT 'folder-kanban',
        marker_color TEXT NOT NULL DEFAULT '#d6d6d6',
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        revision BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      ALTER TABLE cof_shared_boards
      ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_shared_board_members (
        board_id TEXT NOT NULL REFERENCES cof_shared_boards(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        invite_status TEXT NOT NULL DEFAULT 'accepted',
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (board_id, user_id)
      )
    `
    await sql`
      ALTER TABLE cof_shared_board_members
      ADD COLUMN IF NOT EXISTS invite_status TEXT NOT NULL DEFAULT 'accepted'
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_shared_board_members_user_idx
      ON cof_shared_board_members (user_id)
    `
  })
}

function rowToRecord(
  row: Record<string, unknown>,
  role?: SharedBoardRole
): SharedBoardRecord {
  const payload = isRecord(row.payload) ? row.payload : {}
  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at || new Date().toISOString())

  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    inviteCode: String(row.invite_code),
    name: String(row.name),
    icon: String(row.icon || 'folder-kanban'),
    markerColor: String(row.marker_color || '#d6d6d6'),
    branches: Array.isArray(payload.branches) ? payload.branches : [],
    edges: Array.isArray(payload.edges) ? payload.edges : [],
    tasks: Array.isArray(payload.tasks) ? payload.tasks : [],
    updatedAt,
    revision: Number(row.revision || 0),
    role,
  }
}

export async function listSharedBoardsForUser(userId: string): Promise<SharedBoardSummary[]> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  await ensureBoardTables(sql)
  const rows = await sql`
    SELECT
      b.id,
      b.owner_id,
      b.invite_code,
      b.name,
      b.icon,
      b.marker_color,
      b.revision,
      b.updated_at,
      m.role,
      COALESCE(u.name, '') AS owner_name
    FROM cof_shared_board_members m
    INNER JOIN cof_shared_boards b ON b.id = m.board_id
    LEFT JOIN cof_users u ON u.id = b.owner_id
    WHERE m.user_id = ${userId}
      AND m.invite_status = 'accepted'
    ORDER BY b.updated_at DESC
  `

  return rows.map((row) => {
    const role = normalizeMemberRole(row.role)
    return {
      id: String(row.id),
      name: String(row.name),
      icon: String(row.icon || 'folder-kanban'),
      markerColor: String(row.marker_color || '#d6d6d6'),
      inviteCode: role === 'owner' ? String(row.invite_code) : undefined,
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : String(row.updated_at || ''),
      revision: Number(row.revision || 0),
      role,
      ownerId: String(row.owner_id),
      ownerName: String(row.owner_name || '').slice(0, 80),
      inviteStatus: 'accepted',
    }
  })
}

export async function listPendingBoardInvitesForUser(
  userId: string
): Promise<SharedBoardSummary[]> {
  const sql = getDatabase()
  if (!sql) return []

  await ensureBoardTables(sql)
  const rows = await sql`
    SELECT
      b.id,
      b.owner_id,
      b.name,
      b.icon,
      b.marker_color,
      b.revision,
      b.updated_at,
      m.role,
      COALESCE(u.name, '') AS owner_name
    FROM cof_shared_board_members m
    INNER JOIN cof_shared_boards b ON b.id = m.board_id
    LEFT JOIN cof_users u ON u.id = b.owner_id
    WHERE m.user_id = ${userId}
      AND m.invite_status = 'pending'
    ORDER BY m.joined_at DESC
  `

  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    icon: String(row.icon || 'folder-kanban'),
    markerColor: String(row.marker_color || '#d6d6d6'),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at || ''),
    revision: Number(row.revision || 0),
    role: normalizeMemberRole(row.role),
    ownerId: String(row.owner_id),
    ownerName: String(row.owner_name || '').slice(0, 80),
    inviteStatus: 'pending',
  }))
}

export async function acceptBoardInvite(userId: string, boardId: string) {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureBoardTables(sql)

  const updated = await sql`
    UPDATE cof_shared_board_members
    SET invite_status = 'accepted', joined_at = NOW()
    WHERE board_id = ${boardId}
      AND user_id = ${userId}
      AND invite_status = 'pending'
    RETURNING board_id
  `
  if (!updated[0]) throw new Error('Not found')

  const board = await getSharedBoardForUser(boardId, userId)
  if (!board) throw new Error('Not found')
  return board
}

export async function declineBoardInvite(userId: string, boardId: string) {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')
  await ensureBoardTables(sql)

  const removed = await sql`
    DELETE FROM cof_shared_board_members
    WHERE board_id = ${boardId}
      AND user_id = ${userId}
      AND invite_status = 'pending'
    RETURNING board_id
  `
  if (!removed[0]) throw new Error('Not found')
}

export async function getSharedBoardForUser(
  boardId: string,
  userId: string
): Promise<SharedBoardRecord | null> {
  const sql = getDatabase()
  if (!sql) return null

  await ensureBoardTables(sql)
  const rows = await sql`
    SELECT
      b.*,
      m.role
    FROM cof_shared_boards b
    INNER JOIN cof_shared_board_members m
      ON m.board_id = b.id AND m.user_id = ${userId}
      AND m.invite_status = 'accepted'
    WHERE b.id = ${boardId}
    LIMIT 1
  `
  if (!rows[0]) return null
  const role = normalizeMemberRole(rows[0].role)
  const record = rowToRecord(rows[0], role)
  if (role !== 'owner') {
    return { ...record, inviteCode: '' }
  }
  return record
}

export async function createSharedBoard(
  userId: string,
  board: ReturnType<typeof normalizeBoardPayload>
): Promise<SharedBoardRecord> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  await ensureBoardTables(sql)
  const inviteCode = createInviteCode()
  const payload = JSON.stringify({
    branches: board.branches,
    edges: board.edges,
    tasks: board.tasks || [],
  })
  const inserted = await sql`
    WITH created AS (
      INSERT INTO cof_shared_boards (
        id, owner_id, invite_code, name, icon, marker_color, payload, updated_at
      )
      VALUES (
        ${board.id},
        ${userId},
        ${inviteCode},
        ${board.name},
        ${board.icon},
        ${board.markerColor || '#d6d6d6'},
        ${payload}::jsonb,
        NOW()
      )
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    )
    INSERT INTO cof_shared_board_members (board_id, user_id, role)
    SELECT id, ${userId}, 'owner' FROM created
    RETURNING board_id
  `

  if (inserted[0]) {
    const created = await getSharedBoardForUser(board.id, userId)
    if (!created) throw new Error('Failed to create shared board')
    return { ...created, inviteCode }
  }

  
  const existing = await sql`
    SELECT owner_id, invite_code,
      (name = ${board.name} AND icon = ${board.icon}
        AND marker_color = ${board.markerColor || '#d6d6d6'}
        AND payload = ${payload}::jsonb) AS matches
    FROM cof_shared_boards
    WHERE id = ${board.id}
    LIMIT 1
  `
  if (!existing[0] || String(existing[0].owner_id) !== userId) {
    throw new Error('Forbidden')
  }

  // Creation retries must be idempotent and never replace a newer graph.
  if (existing[0].matches !== true) throw new Error('Conflict')

  const current = await getSharedBoardForUser(board.id, userId)
  if (!current || current.role !== 'owner') throw new Error('Forbidden')
  return {
    ...current,
    inviteCode: String(existing[0].invite_code || current.inviteCode || ''),
  }
}

export async function updateSharedBoardLww(
  userId: string,
  board: ReturnType<typeof normalizeBoardPayload>
): Promise<{ ok: true; board: SharedBoardRecord } | { ok: false; board: SharedBoardRecord }> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const current = await getSharedBoardForUser(board.id, userId)
  if (!current) throw new Error('Forbidden')
  if (current.role === 'viewer' || current.role === 'copy') {
    throw new Error('Forbidden')
  }

  const expectedRevision = board.revision
  // A client that did not supply the revision has not established a baseline.
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision! < 0) {
    return { ok: false, board: current }
  }
  if (expectedRevision !== current.revision) {
    // A previous response may have been lost. Treat a replay of the exact
    // already-saved snapshot at the next revision as an acknowledgment,
    // not another write or a blind rebase.
    if (expectedRevision! + 1 === current.revision &&
        sharedBoardContentFingerprint(board) === sharedBoardContentFingerprint(current)) {
      return { ok: true, board: current }
    }
    return { ok: false, board: current }
  }

  const payload = JSON.stringify({
    branches: board.branches,
    edges: board.edges,
    tasks: board.tasks || [],
  })
  const updated = await sql`
    UPDATE cof_shared_boards
    SET
      name = ${board.name},
      icon = ${board.icon},
      marker_color = ${board.markerColor || '#d6d6d6'},
      payload = ${payload}::jsonb,
      revision = revision + 1,
      updated_at = NOW()
    WHERE id = ${board.id} AND revision = ${expectedRevision}
      AND EXISTS (
        SELECT 1 FROM cof_shared_board_members m
        WHERE m.board_id = cof_shared_boards.id
          AND m.user_id = ${userId}
          AND m.invite_status = 'accepted'
          AND m.role IN ('owner', 'editor', 'member')
        FOR SHARE
      )
    RETURNING cof_shared_boards.*
  `

  if (!updated[0]) {
    const latest = await getSharedBoardForUser(board.id, userId)
    if (!latest || latest.role === 'viewer' || latest.role === 'copy') throw new Error('Forbidden')
    return { ok: false, board: latest }
  }

  // A second SELECT can observe a different writer's revision after our
  // successful update. Acknowledge only the exact row returned by our CAS.
  return { ok: true, board: rowToRecord(updated[0], current.role) }
}

export async function joinSharedBoardByCode(
  userId: string,
  rawCode: string
): Promise<SharedBoardRecord> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const inviteCode = rawCode.trim().toUpperCase()
  if (!inviteCode || inviteCode.length > 40) throw new TypeError('Invalid invite code')

  await ensureBoardTables(sql)
  // Lock the matching invite until the membership write commits; rotation and
  // joining cannot use a code checked in a separate, stale statement.
  // An existing member's owner-assigned role must never be upgraded by rejoining.
  const rows = await sql`
    WITH valid_invite AS MATERIALIZED (
      SELECT id FROM cof_shared_boards
      WHERE invite_code = ${inviteCode}
      FOR SHARE
    )
    INSERT INTO cof_shared_board_members (board_id, user_id, role)
    SELECT id, ${userId}, 'member' FROM valid_invite WHERE true
    ON CONFLICT (board_id, user_id) DO UPDATE
    SET invite_status = 'accepted'
    RETURNING board_id
  `
  if (!rows[0]) throw new Error('Not found')
  const boardId = String(rows[0].board_id)

  const joined = await getSharedBoardForUser(boardId, userId)
  if (!joined) throw new Error('Join failed')
  return joined
}

export async function regenerateInviteCode(
  userId: string,
  boardId: string
): Promise<SharedBoardRecord> {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const current = await getSharedBoardForUser(boardId, userId)
  if (!current || current.role !== 'owner') throw new Error('Forbidden')

  const inviteCode = createInviteCode()
  await sql`
    UPDATE cof_shared_boards
    SET invite_code = ${inviteCode}
    WHERE id = ${boardId} AND owner_id = ${userId}
  `

  const next = await getSharedBoardForUser(boardId, userId)
  if (!next) throw new Error('Board missing')
  return { ...next, inviteCode }
}

export async function leaveOrDeleteSharedBoard(userId: string, boardId: string) {
  const sql = getDatabase()
  if (!sql) throw new Error('Database unavailable')

  const current = await getSharedBoardForUser(boardId, userId)
  if (!current) throw new Error('Forbidden')

  if (current.role === 'owner' || current.ownerId === userId) {
    await sql`DELETE FROM cof_shared_boards WHERE id = ${boardId} AND owner_id = ${userId}`
    return { deleted: true as const }
  }

  await sql`
    DELETE FROM cof_shared_board_members
    WHERE board_id = ${boardId} AND user_id = ${userId}
  `
  return { deleted: false as const, left: true as const }
}

export function toClientBoardDoc(record: SharedBoardRecord): BoardDoc {
  return {
    id: record.id,
    name: record.name,
    icon: record.icon,
    markerColor: record.markerColor,
    branches: (record.branches as BoardDoc['branches']) || [],
    edges: record.edges || [],
    tasks: (record.tasks as BoardDoc['tasks']) || [],
    updatedAt: record.updatedAt,
    revision: record.revision,
    shared: true,
    inviteCode: record.role === 'owner' ? record.inviteCode : undefined,
    role: record.role || 'member',
  }
}
