import { randomUUID } from 'node:crypto'
import { getDatabase, isDatabaseConfigured } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { isSupportApproach, type SupportApproach } from './timiSupportFeedback'
import { GUIDE_FIELDS, safeGuideValue, type GuideField, type GuideProfile } from './timiGuide'


export interface ChatSummary {
  id: string
  title: string
  updatedAt: string
  messages?: MessageRow[]
}

export interface MessageRow {
  widget?: unknown
  role: 'user' | 'assistant'
  text: string
  createdAt: string
}

export function aiMemoryAvailable(): boolean {
  return isDatabaseConfigured()
}

function db() {
  return getDatabase()
}

export async function ensureAiSchema(): Promise<void> {
  const sql = db()
  if (!sql) return

  await ensureSchemaOnce('ai-agent', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_chats (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_ai_chats_user_idx
        ON cof_ai_chats (user_id, updated_at DESC)
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_messages (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL REFERENCES cof_ai_chats(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_ai_messages_user_idx ON cof_ai_messages (user_id, created_at DESC)
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_ai_messages_chat_idx
        ON cof_ai_messages (chat_id, created_at)
    `
    await sql`
      ALTER TABLE cof_ai_messages ADD COLUMN IF NOT EXISTS widget JSONB
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_memory (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        fact TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_guide_profile (
        user_id TEXT NOT NULL,
        field TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, field),
        CHECK (field IN ('city','time','budget','experience','preference'))
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_pending_actions (
        user_id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        actions JSONB NOT NULL,
        summary TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_life_consent (
        user_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('wellbeing','finances')),
        granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, category)
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_life_private (
        user_id TEXT NOT NULL,
        category TEXT NOT NULL,
        field TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, field),
        FOREIGN KEY (user_id, category) REFERENCES cof_ai_life_consent(user_id, category) ON DELETE CASCADE
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_support_feedback (
        user_id TEXT PRIMARY KEY,
        approach TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS cof_ai_memory_user_idx
        ON cof_ai_memory (user_id, created_at DESC)
    `
    await sql`
      DELETE FROM cof_ai_memory older
      USING cof_ai_memory newer
      WHERE older.user_id = newer.user_id
        AND older.fact = newer.fact
        AND (older.created_at < newer.created_at
          OR (older.created_at = newer.created_at AND older.id < newer.id))
    `
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cof_ai_memory_fact_uidx
        ON cof_ai_memory (user_id, fact)
    `
  })
}

export async function loadMemoryFacts(userId: string, limit = 20): Promise<string[]> {
  const sql = db()
  if (!sql) return []
  const rows = (await sql`
    SELECT fact FROM cof_ai_memory
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as Array<{ fact: string }>
  return rows.map((row) => row.fact)
}

export async function saveMemoryFacts(userId: string, facts: string[]): Promise<void> {
  const sql = db()
  if (!sql || !facts.length) return
  for (const fact of facts) {
    await sql`
      INSERT INTO cof_ai_memory (id, user_id, fact)
      SELECT ${randomUUID()}, ${userId}, ${fact}
      WHERE NOT EXISTS (
        SELECT 1 FROM cof_ai_memory
        WHERE user_id = ${userId} AND fact = ${fact}
      )
      ON CONFLICT (user_id, fact) DO NOTHING
    `
  }
}

export async function loadGuideProfile(userId: string): Promise<GuideProfile> {
  const sql = db()
  if (!sql) return {}
  const rows = (await sql`SELECT field, value FROM cof_ai_guide_profile WHERE user_id = ${userId}`) as Array<{ field: GuideField; value: string }>
  const profile: GuideProfile = {}
  for (const { field, value } of rows) {
    if (!Object.hasOwn(GUIDE_FIELDS, field)) continue
    const safe = safeGuideValue(field, value)
    if (safe) profile[field] = safe
  }
  return profile
}

export async function saveGuideField(userId: string, field: GuideField, value: string, replace: boolean) {
  const sql = db()
  const safe = safeGuideValue(field, value)
  if (!sql || !safe) throw new Error('Guide memory is unavailable or invalid')
  if (replace) {
    await sql`
      INSERT INTO cof_ai_guide_profile (user_id, field, value)
      VALUES (${userId}, ${field}, ${safe})
      ON CONFLICT (user_id, field) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `
  } else {
    await sql`
      INSERT INTO cof_ai_guide_profile (user_id, field, value)
      VALUES (${userId}, ${field}, ${safe})
      ON CONFLICT (user_id, field) DO NOTHING
    `
  }
}

export async function forgetGuideField(userId: string, field: GuideField) {
  const sql = db()
  if (!sql) throw new Error('Guide memory is unavailable')
  await sql`DELETE FROM cof_ai_guide_profile WHERE user_id = ${userId} AND field = ${field}`
}

export async function loadSupportApproach(userId: string): Promise<SupportApproach | null> {
  const sql = db()
  if (!sql) return null
  const rows = await sql`SELECT approach FROM cof_ai_support_feedback WHERE user_id = ${userId}`
  return isSupportApproach(rows[0]?.approach) ? rows[0].approach : null
}

export async function saveSupportApproach(userId: string, approach: SupportApproach | null) {
  const sql = db()
  if (!sql) throw new Error('Support preferences unavailable')
  if (approach === null) {
    await sql`DELETE FROM cof_ai_support_feedback WHERE user_id = ${userId}`
  } else {
    await sql`INSERT INTO cof_ai_support_feedback (user_id, approach) VALUES (${userId}, ${approach})
      ON CONFLICT (user_id) DO UPDATE SET approach = EXCLUDED.approach, updated_at = NOW()`
  }
}

export async function chatOwnedBy(userId: string, chatId: string): Promise<boolean> {
  const sql = db()
  if (!sql) return false
  const rows = (await sql`
    SELECT id FROM cof_ai_chats
    WHERE id = ${chatId} AND user_id = ${userId}
    LIMIT 1
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function appendExchange(
  userId: string,
  chatId: string,
  userText: string,
  assistantText: string,
  widget?: unknown,
): Promise<boolean> {
  const sql = db()
  if (!sql) return false

  const owner = (await sql`
    SELECT user_id FROM cof_ai_chats WHERE id = ${chatId} LIMIT 1
  `) as Array<{ user_id: string }>
  if (owner.length && owner[0].user_id !== userId) return false

  await sql`
    INSERT INTO cof_ai_chats (id, user_id, title)
    VALUES (${chatId}, ${userId}, ${userText.slice(0, 80)})
    ON CONFLICT (id) DO UPDATE
      SET updated_at = NOW()
      WHERE cof_ai_chats.user_id = EXCLUDED.user_id
  `
  await sql`
    INSERT INTO cof_ai_messages (id, chat_id, user_id, role, text)
    VALUES (${randomUUID()}, ${chatId}, ${userId}, 'user', ${userText})
  `
  await sql`
    INSERT INTO cof_ai_messages (id, chat_id, user_id, role, text, widget)
    VALUES (
      ${randomUUID()}, ${chatId}, ${userId}, 'assistant', ${assistantText},
      ${widget ? JSON.stringify(widget) : null}::jsonb
    )
  `
  return true
}

export type AiSnapshot = {
  chats: Array<{ title: string; messages: Array<{ role: string; text: string }> }>
  memory: string[]
}

export async function exportAiSnapshot(userId: string): Promise<AiSnapshot> {
  const sql = db()
  if (!sql) return { chats: [], memory: [] }

  await ensureAiSchema()

  const chats = await listChats(userId, 30)
  const memory = await loadMemoryFacts(userId, 50)

  const out: AiSnapshot['chats'] = []
  for (const chat of chats) {
    const messages = await loadMessages(userId, chat.id, 200)
    out.push({
      title: chat.title,
      messages: messages.map((message) => ({ role: message.role, text: message.text })),
    })
  }

  return { chats: out, memory }
}

export async function listChats(userId: string, limit = 30): Promise<ChatSummary[]> {
  const sql = db()
  if (!sql) return []
  const rows = (await sql`
    SELECT id, title, updated_at
    FROM cof_ai_chats
    WHERE user_id = ${userId}
    ORDER BY updated_at DESC
    LIMIT ${limit}
  `) as Array<{ id: string; title: string; updated_at: string }>
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    updatedAt: new Date(row.updated_at).toISOString(),
  }))
}

export async function loadMessages(userId: string, chatId: string, limit = 60): Promise<MessageRow[]> {
  const sql = db()
  if (!sql) return []
  const rows = (await sql`
    SELECT role, text, widget, created_at
    FROM cof_ai_messages
    WHERE user_id = ${userId} AND chat_id = ${chatId}
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as Array<{ role: string; text: string; widget: unknown; created_at: string }>
  return rows
    .filter((row) => row.role === 'user' || row.role === 'assistant')
    .reverse()
    .map((row) => ({
      role: row.role as 'user' | 'assistant',
      text: row.text,
      ...(row.widget && typeof row.widget === 'object' ? { widget: row.widget } : {}),
      createdAt: new Date(row.created_at).toISOString(),
    }))
}

export async function deleteChat(userId: string, chatId: string): Promise<boolean> {
  const sql = db()
  if (!sql) return false
  const rows = (await sql`
    DELETE FROM cof_ai_chats
    WHERE id = ${chatId} AND user_id = ${userId}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function deleteAllAiData(userId: string): Promise<void> {
  const sql = db()
  if (!sql) return
  await sql`DELETE FROM cof_ai_messages WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_chats WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_memory WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_guide_profile WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_life_consent WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_pending_actions WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_support_feedback WHERE user_id = ${userId}`
  // The notification schema may be absent on installations that never enabled scheduling.
  const tables = await sql`SELECT to_regclass('cof_notification_rules') AS available`
  if (tables[0]?.available) {
    await sql`DELETE FROM cof_notification_rules WHERE user_id = ${userId} AND kind = 'timi-guide-check-in'`
  }
}
