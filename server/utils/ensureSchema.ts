import { getDatabase, isDatabaseConfigured } from './database'

/**
 * Idempotent DDL for shared boards and core cloud sync/backup tables.
 * Auth + subscriptions keep their own richer schemas in dedicated modules.
 */
export async function ensureAllSchemas() {
  if (!isDatabaseConfigured()) {
    return { ok: false as const, reason: 'not-configured' as const }
  }

  const sql = getDatabase()
  if (!sql) {
    return { ok: false as const, reason: 'unavailable' as const }
  }

  await sql`
    CREATE TABLE IF NOT EXISTS cof_sync_state (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `

  await sql`
    CREATE TABLE IF NOT EXISTS cof_user_backups (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      exported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `

  await sql`
    CREATE TABLE IF NOT EXISTS cof_shared_boards (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      invite_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'folder-kanban',
      marker_color TEXT NOT NULL DEFAULT '#d6d6d6',
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `

  await sql`
    CREATE TABLE IF NOT EXISTS cof_shared_board_members (
      board_id TEXT NOT NULL REFERENCES cof_shared_boards(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (board_id, user_id)
    )
  `

  await sql`
    CREATE INDEX IF NOT EXISTS cof_shared_board_members_user_idx
    ON cof_shared_board_members (user_id)
  `

  await sql`
    CREATE INDEX IF NOT EXISTS cof_shared_boards_invite_idx
    ON cof_shared_boards (invite_code)
  `

  return { ok: true as const, reason: 'ready' as const }
}
