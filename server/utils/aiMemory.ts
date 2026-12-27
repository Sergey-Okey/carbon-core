import { createHash, randomUUID } from 'node:crypto'
import { ensureTimiUserMemorySchema, loadTimiMemoryPrivacyCutoff, loadTimiUserFacts, formatTimiUserFacts, saveTimiUserFact, forgetTimiUserFact, type TimiUserFact } from './timiLongTermMemory'
import { normalizeTimiInfoWidgets, type TimiInfoWidget } from '../../shared/timiNativeInfo'
import { parseContextWidget, type TimiContextWidget } from './timiContextWidget'
import { safeSourceUrl, publicSearchQuery, type TimiSource, type TimiSearchEvidence } from './aiSearch'
import { getDatabase, isDatabaseConfigured, withDatabaseTransaction, type SqlClient } from './database'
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
  infoWidgets?: TimiInfoWidget[]
  liveWidget?: TimiContextWidget
  sources?: TimiSource[]
  searched?: string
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
    await ensureTimiUserMemorySchema()
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_pending_actions (
        user_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        actions JSONB NOT NULL,
        summary TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (user_id, chat_id)
      )
    `
    await sql`DO $cof_pending_actions$ BEGIN
      LOCK TABLE cof_ai_pending_actions IN ACCESS EXCLUSIVE MODE;
      IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'cof_ai_pending_actions'::regclass
        AND conname = 'cof_ai_pending_actions_pkey' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (user_id)') THEN
        ALTER TABLE cof_ai_pending_actions DROP CONSTRAINT cof_ai_pending_actions_pkey;
        ALTER TABLE cof_ai_pending_actions ADD PRIMARY KEY (user_id, chat_id);
      END IF;
    END; $cof_pending_actions$`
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
      FROM cof_users WHERE id = ${userId}
      AND NOT EXISTS (
        SELECT 1 FROM cof_ai_memory
        WHERE user_id = ${userId} AND fact = ${fact}
      ) FOR KEY SHARE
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
    if (!Object.hasOwn(GUIDE_FIELDS, field) || field === 'city' || field === 'preference') continue
    const safe = safeGuideValue(field, value)
    if (safe) profile[field] = safe
  }
  for (const fact of await loadTimiUserFacts(userId)) if (fact.field === 'city' || fact.field === 'preference') profile[fact.field] = fact.value
  return profile
}

export async function saveGuideField(userId: string, field: GuideField, value: string, replace: boolean) {
  const sql = db()
  const safe = safeGuideValue(field, value)
  if (field === 'city' || field === 'preference') {
    if (!sql || !safe) throw new Error('Memory unavailable')
    if (!await saveTimiUserFact(userId, field, safe, replace ? 'explicit' : 'automatic') && replace) throw new Error('Memory write failed')
    return
  }
  if (!sql || !safe) throw new Error('Guide memory is unavailable or invalid')
  if (replace) {
    const rows = await sql`
      INSERT INTO cof_ai_guide_profile (user_id, field, value)
      SELECT ${userId}, ${field}, ${safe} FROM cof_users WHERE id = ${userId} FOR KEY SHARE
      ON CONFLICT (user_id, field) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW() RETURNING field
    `
    if (!rows.length) throw new Error('Guide memory write failed')
  } else {
    // The legacy guide table has no tombstone in its own unique key. Wait for
    // concurrent forget to commit before the separate privacy-table check.
    await withDatabaseTransaction(async tx => {
      await tx`SET TRANSACTION ISOLATION LEVEL READ COMMITTED`
      const owner = await tx`SELECT id FROM cof_users WHERE id = ${userId} FOR UPDATE`
      if (!owner.length) return
      await tx`
        INSERT INTO cof_ai_guide_profile (user_id, field, value)
        SELECT ${userId}, ${field}, ${safe}
        FROM cof_users WHERE id = ${userId}
        AND NOT EXISTS (SELECT 1 FROM cof_ai_memory_privacy WHERE user_id = ${userId} AND field = ${field}) FOR KEY SHARE
        ON CONFLICT (user_id, field) DO NOTHING
      `
    })
  }
}

export async function forgetGuideField(userId: string, field: GuideField) {
  const sql = db()
  if (!sql) throw new Error('Guide memory is unavailable')
  if (field === 'city' || field === 'preference') {
    if (!await forgetTimiUserFact(userId, field)) throw new Error('Memory deletion failed')
    return
  }
  const rows = await sql`WITH active_owner AS MATERIALIZED (SELECT id FROM cof_users WHERE id = ${userId} FOR UPDATE),
    forgotten AS (DELETE FROM cof_ai_guide_profile WHERE user_id IN (SELECT id FROM active_owner) AND field = ${field} RETURNING field)
    INSERT INTO cof_ai_memory_privacy (user_id, field, forgotten_at) SELECT id, ${field}, clock_timestamp() FROM active_owner
    ON CONFLICT (user_id, field) DO UPDATE SET forgotten_at = clock_timestamp() RETURNING field`
  if (!rows.length) throw new Error('Memory deletion failed')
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
    const rows = await sql`INSERT INTO cof_ai_support_feedback (user_id, approach)
      SELECT ${userId}, ${approach} FROM cof_users WHERE id = ${userId} FOR KEY SHARE
      ON CONFLICT (user_id) DO UPDATE SET approach = EXCLUDED.approach, updated_at = NOW() RETURNING user_id`
    if (!rows.length) throw new Error('Support preferences unavailable')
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

/** Versioned envelope in the existing JSONB widget field. Legacy widget rows are unchanged. */
export function unpackMessageAttachment(raw: unknown): Pick<MessageRow, 'widget' | 'infoWidgets' | 'liveWidget' | 'sources' | 'searched'> {
  if (!raw || typeof raw !== 'object') return {}
  const row = raw as { __cofTimiSearch?: unknown; widget?: unknown; infoWidgets?:unknown; liveWidget?:unknown; sources?: unknown; searched?: unknown }
  if (row.__cofTimiSearch !== 1) return { widget: raw }
  const sources: TimiSource[] = []
  if (Array.isArray(row.sources)) for (const item of row.sources.slice(0, 4)) {
    if (!item || typeof item !== 'object' || typeof item.title !== 'string' || typeof item.url !== 'string') continue
    const url = safeSourceUrl(item.url)
    if (!url || sources.some(source => source.url === url)) continue
    const imageUrl = typeof item.imageUrl === 'string' ? safeSourceUrl(item.imageUrl) : null
    const verifiedImage = imageUrl && ['commons.wikimedia.org','ru.wikipedia.org','en.wikipedia.org'].includes(new URL(url).hostname) && new URL(imageUrl).hostname === 'upload.wikimedia.org'
    const videoUrl = typeof item.videoUrl === 'string' ? safeSourceUrl(item.videoUrl) : null
    const verifiedVideo = videoUrl && new URL(url).hostname === 'commons.wikimedia.org' &&
      new URL(videoUrl).hostname === 'upload.wikimedia.org' && /\.(?:mp4|webm|ogv|m4v|mov)$/i.test(new URL(videoUrl).pathname)
    sources.push({ title: item.title.slice(0, 120), url, ...(verifiedImage && imageUrl ? { imageUrl } : {}), ...(verifiedVideo && videoUrl ? {videoUrl}: {}) })
  }
  const infoWidgets=normalizeTimiInfoWidgets(row.infoWidgets)
  const liveWidget=parseContextWidget(row.liveWidget)
  return {
    ...(row.widget && typeof row.widget === 'object' ? { widget: row.widget } : {}),
    ...(infoWidgets.length ? { infoWidgets } : {}),
    ...(liveWidget ? { liveWidget } : {}),
    ...(sources.length ? { sources, ...(typeof row.searched === 'string' && publicSearchQuery(row.searched) ? { searched: row.searched.slice(0, 160) } : {}) } : {}),
  }
}

type RichMessageAttachment = {infoWidgets?:unknown;liveWidget?:unknown}
export function packMessageAttachment(widget: unknown, evidence?: TimiSearchEvidence, rich?: RichMessageAttachment): unknown {
  const metadata = unpackMessageAttachment({ __cofTimiSearch: 1, widget, ...rich, sources: evidence?.sources, searched: evidence?.query })
  return metadata.sources?.length || metadata.infoWidgets?.length || metadata.liveWidget ? { __cofTimiSearch: 1, ...metadata } : widget
}

export async function appendExchange(
  userId: string,
  chatId: string,
  userText: string,
  assistantText: string,
  widget?: unknown,
  evidence?: TimiSearchEvidence,
  rich?: RichMessageAttachment,
  requestId?: string,
  expectedMemoryCutoff?: string | null,
): Promise<boolean> {
  const sql = db()
  if (!sql) return false
  const retryKey = requestId && /^[a-zA-Z0-9_-]{1,128}$/.test(requestId) ? requestId : null
  const messageId = (role: string) => retryKey
    ? createHash('sha256').update(JSON.stringify([userId, chatId, retryKey, role])).digest('hex')
    : randomUUID()
  const u = messageId('user'), a = messageId('assistant')
  const attachment = packMessageAttachment(widget, evidence, rich)
  const json = attachment ? JSON.stringify(attachment) : null
  const append = async (target: SqlClient, transactional = false) => {
    if (transactional) await target`SAVEPOINT timi_history_append`
    try {
      const rows = await target`
        WITH owned AS (
          INSERT INTO cof_ai_chats (id, user_id, title)
          SELECT ${chatId}, ${userId}, ${userText.slice(0, 80)}
          FROM cof_users WHERE id = ${userId} FOR KEY SHARE
          ON CONFLICT (id) DO UPDATE SET updated_at = NOW()
            WHERE cof_ai_chats.user_id = EXCLUDED.user_id
          RETURNING id, user_id
        ), inserted AS (
          INSERT INTO cof_ai_messages (id, chat_id, user_id, role, text, widget, created_at)
          SELECT input.id, owned.id, owned.user_id, input.role, input.text, input.widget,
            NOW() + CASE WHEN input.role = 'assistant' THEN INTERVAL '1 microsecond' ELSE INTERVAL '0' END
          FROM owned CROSS JOIN (VALUES
            (${u}::text, 'user', ${userText}::text, NULL::jsonb),
            (${a}::text, 'assistant', ${assistantText}::text, ${json}::jsonb)
          ) AS input(id, role, text, widget)
          RETURNING id
        ) SELECT count(*)::int AS persisted_count FROM inserted
      `
      if (transactional) await target`RELEASE SAVEPOINT timi_history_append`
      return Number(rows[0]?.persisted_count) === 2
    } catch (error) {
      if (!retryKey || (error as { code?: string }).code !== '23505') throw error
      if (transactional) {
        await target`ROLLBACK TO SAVEPOINT timi_history_append`
        await target`RELEASE SAVEPOINT timi_history_append`
      }
      const rows = await target`
        SELECT count(*)::int AS persisted_count FROM cof_ai_messages
        WHERE user_id = ${userId} AND chat_id = ${chatId} AND (
          (id = ${u} AND role = 'user' AND text = ${userText} AND widget IS NULL) OR
          (id = ${a} AND role = 'assistant' AND text = ${assistantText}
            AND widget IS NOT DISTINCT FROM ${json}::jsonb)
        )
      `
      return Number(rows[0]?.persisted_count) === 2
    }
  }
  if (expectedMemoryCutoff === undefined) return append(sql)
  return withDatabaseTransaction(async tx => {
    // Forget and account deletion acquire this owner lock before their writes.
    // Read the cutoff in a *separate* READ COMMITTED statement, after waiting,
    // so an uncommitted forget cannot leave us with an old SQL snapshot.
    await tx`SET TRANSACTION ISOLATION LEVEL READ COMMITTED`
    const owner = await tx`SELECT id FROM cof_users WHERE id = ${userId} FOR UPDATE`
    if (!owner.length || await loadTimiMemoryPrivacyCutoff(userId, tx) !== expectedMemoryCutoff) return false
    return append(tx, true)
  })
}

export type AiSnapshot = {
  chats: Array<{ title: string; messages: Array<{ role: string; text: string; sources?: TimiSource[]; searched?: string }> }>
  memory: string[]
  facts: TimiUserFact[]
}

export async function exportAiSnapshot(userId: string): Promise<AiSnapshot> {
  const sql = db()
  if (!sql) return { chats: [], memory: [], facts: [] }

  await ensureAiSchema()

  const chats = await listChats(userId, 30)
  const facts = await loadTimiUserFacts(userId)
  const memory = [...new Set([...await loadMemoryFacts(userId, 50), ...formatTimiUserFacts(facts)])]

  const out: AiSnapshot['chats'] = []
  for (const chat of chats) {
    const messages = await loadMessages(userId, chat.id, 200)
    out.push({
      title: chat.title,
      messages: messages.map((message) => ({ role: message.role, text: message.text, ...(message.sources ? { sources: message.sources } : {}), ...(message.searched ? { searched: message.searched } : {}) })),
    })
  }

  return { chats: out, memory, facts }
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
      ...(row.role === 'assistant' ? unpackMessageAttachment(row.widget) : {}),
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

// Optional tx allows account deletion to commit AI and workspace changes together.
export async function deleteAllAiData(userId: string, tx?: SqlClient): Promise<void> {
  if (tx) return deleteAiRows(tx, userId)
  if (!db()) return
  await withDatabaseTransaction(sql => deleteAiRows(sql, userId))
}

async function deleteAiRows(sql: SqlClient, userId: string): Promise<void> {
  await sql`DELETE FROM cof_ai_messages WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_chats WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_memory WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_user_facts WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_memory_privacy WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_guide_profile WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_life_consent WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_pending_actions WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_support_feedback WHERE user_id = ${userId}`
  // Optional schemas may be absent on installations not using these features.
  const tables = await sql`SELECT to_regclass('cof_notification_rules') AS available,
    to_regclass('cof_ai_action_receipts') AS receipts`
  if (tables[0]?.available) {
    await sql`DELETE FROM cof_notification_rules WHERE user_id = ${userId} AND kind = 'timi-guide-check-in'`
  }
  if (tables[0]?.receipts) {
    await sql`DELETE FROM cof_ai_action_receipts WHERE user_id = ${userId}`
  }
}
