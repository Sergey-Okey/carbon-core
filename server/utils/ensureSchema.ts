import { getDatabase, isDatabaseConfigured } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { ensureAiSchema } from './aiMemory'


export async function ensureAllSchemas() {
  if (!isDatabaseConfigured()) {
    return { ok: false as const, reason: 'not-configured' as const }
  }

  const sql = getDatabase()
  if (!sql) {
    return { ok: false as const, reason: 'unavailable' as const }
  }

  await ensureSchemaOnce('all-core', async () => {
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
        invite_status TEXT NOT NULL DEFAULT 'accepted',
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (board_id, user_id)
      )
    `
    await sql`ALTER TABLE cof_shared_board_members ADD COLUMN IF NOT EXISTS invite_status TEXT NOT NULL DEFAULT 'accepted'`

    await sql`
      CREATE INDEX IF NOT EXISTS cof_shared_board_members_user_idx
      ON cof_shared_board_members (user_id)
    `

    await sql`
      CREATE INDEX IF NOT EXISTS cof_shared_boards_invite_idx
      ON cof_shared_boards (invite_code)
    `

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

    
    
    
    await sql`
      CREATE TABLE IF NOT EXISTS cof_reviews (
        id TEXT PRIMARY KEY,
        author_name TEXT NOT NULL DEFAULT '',
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reviews_status_idx
      ON cof_reviews (status, created_at DESC)
    `

    
    await sql`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'cof_users'
        ) THEN
          ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS public_code TEXT;
          ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
          CREATE UNIQUE INDEX IF NOT EXISTS cof_users_public_code_uidx
            ON cof_users(public_code)
            WHERE public_code IS NOT NULL;
        END IF;
      END $$;
    `
  })

  // Память и история агента: отдельные таблицы, создаются идемпотентно.
  await ensureAiSchema()

  return { ok: true as const, reason: 'ready' as const }
}
