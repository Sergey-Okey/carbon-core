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
        revision BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`ALTER TABLE cof_shared_boards ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0`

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
      CREATE TABLE IF NOT EXISTS cof_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        action_kind TEXT,
        action_id TEXT,
        dedupe_key TEXT,
        priority TEXT NOT NULL DEFAULT 'normal',
        read_at TIMESTAMPTZ,
        push_sent_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_notifications_user_created_idx
      ON cof_notifications (user_id, created_at DESC)
    `
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cof_notifications_dedupe_uidx
      ON cof_notifications (user_id, dedupe_key)
      WHERE dedupe_key IS NOT NULL
    `

    await sql`
      CREATE TABLE IF NOT EXISTS cof_push_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_error_at TIMESTAMPTZ
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_push_subscriptions_user_idx
      ON cof_push_subscriptions (user_id)
    `

    await sql`
      CREATE TABLE IF NOT EXISTS cof_notification_rules (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        at_time TEXT NOT NULL,
        weekday_mask INTEGER NOT NULL DEFAULT 127,
        timezone TEXT,
        last_fired_at TIMESTAMPTZ,
        dedupe_key TEXT,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        CONSTRAINT cof_notification_rules_at_time_chk CHECK (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
      )
    `
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cof_notification_rules_user_kind_time_uidx
      ON cof_notification_rules (user_id, kind, at_time)
    `

    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cof_timi_guide_checkin_owner_uidx
      ON cof_notification_rules (user_id) WHERE kind = 'timi-guide-check-in'
    `

    await sql`
      CREATE TABLE IF NOT EXISTS cof_notification_preferences (
        user_id TEXT PRIMARY KEY,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        revision BIGINT NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 9007199254740991),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_reminder_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        scope TEXT NOT NULL CHECK (scope IN ('personal', 'shared')),
        board_id TEXT NOT NULL DEFAULT '',
        task_id TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT FALSE,
        revision BIGINT NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 9007199254740991),
        schedule_fingerprint TEXT,
        schedule_revision BIGINT NOT NULL DEFAULT 0 CHECK (schedule_revision BETWEEN 0 AND 9007199254740991),
        membership_joined_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK ((scope = 'personal' AND board_id = '' AND membership_joined_at IS NULL)
          OR (scope = 'shared' AND board_id <> '')),
        CHECK (NOT enabled OR (schedule_fingerprint IS NOT NULL AND schedule_revision > 0)),
        UNIQUE (user_id, scope, board_id, task_id),
        UNIQUE (id, user_id, scope, board_id, task_id)
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminder_subscriptions_enabled_idx
      ON cof_reminder_subscriptions (user_id, id) WHERE enabled
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminder_subscriptions_board_idx
      ON cof_reminder_subscriptions (board_id, task_id) WHERE scope = 'shared'
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_reminder_events (
        id TEXT PRIMARY KEY,
        subscription_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        scope TEXT NOT NULL CHECK (scope IN ('personal', 'shared')),
        board_id TEXT NOT NULL DEFAULT '',
        task_id TEXT NOT NULL,
        occurrence_date DATE NOT NULL,
        stage TEXT NOT NULL CHECK (stage IN ('before', 'due')),
        fire_at TIMESTAMPTZ NOT NULL,
        schedule_fingerprint TEXT NOT NULL,
        schedule_revision BIGINT NOT NULL CHECK (schedule_revision BETWEEN 1 AND 9007199254740991),
        subscription_revision BIGINT NOT NULL CHECK (subscription_revision BETWEEN 1 AND 9007199254740991),
        preference_revision BIGINT NOT NULL CHECK (preference_revision BETWEEN 1 AND 9007199254740991),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'leased', 'retry', 'delivered', 'cancelled', 'expired', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        next_retry_at TIMESTAMPTZ,
        lease_until TIMESTAMPTZ,
        lease_token TEXT,
        delivered_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK ((scope = 'personal' AND board_id = '') OR (scope = 'shared' AND board_id <> '')),
        CHECK ((status = 'delivered') = (delivered_at IS NOT NULL)),
        CHECK (status <> 'leased' OR (lease_until IS NOT NULL AND lease_token IS NOT NULL)),
        FOREIGN KEY (subscription_id, user_id, scope, board_id, task_id)
          REFERENCES cof_reminder_subscriptions (id, user_id, scope, board_id, task_id) ON DELETE CASCADE,
        UNIQUE (user_id, scope, board_id, task_id, occurrence_date, stage)
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminder_events_due_idx
      ON cof_reminder_events (fire_at, next_retry_at) WHERE status IN ('pending', 'retry')
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminder_events_lease_idx
      ON cof_reminder_events (lease_until) WHERE status = 'leased'
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminder_events_subscription_idx
      ON cof_reminder_events (subscription_id, occurrence_date)
    `

    await sql`
      CREATE TABLE IF NOT EXISTS cof_reminders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        body TEXT NOT NULL,
        fire_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        delivered_at TIMESTAMPTZ
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminders_due_idx
      ON cof_reminders (fire_at)
      WHERE delivered_at IS NULL
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_reminders_user_idx
      ON cof_reminders (user_id, created_at DESC)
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

  await ensureAiSchema()

  return { ok: true as const, reason: 'ready' as const }
}
