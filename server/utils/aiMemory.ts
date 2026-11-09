import { randomUUID } from 'node:crypto'
import { getDatabase, isDatabaseConfigured } from './database'
import { ensureSchemaOnce } from './schemaOnce'

/**
 * Память и история агента. Хранится только при настроенной базе; в demo-режиме
 * всё живёт на устройстве (владелец выбрал гибрид: сервер + локальный кэш).
 *
 * Изоляция: `chat_id` — серверный UUID, а не клиентский `chat-1`; вставка и
 * удаление всегда сверяются с `user_id`, поэтому чужой чат нельзя ни дописать,
 * ни удалить каскадом. Удалённый чат уносит свои сообщения.
 */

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

/** Схема создаётся один раз за процесс: DDL на каждый запрос — лишние локи. */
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
      CREATE INDEX IF NOT EXISTS cof_ai_messages_chat_idx
        ON cof_ai_messages (chat_id, created_at)
    `
    // Кастомная вёрстка ответа Тими: старые базы догоняются этой же строкой.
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
      CREATE INDEX IF NOT EXISTS cof_ai_memory_user_idx
        ON cof_ai_memory (user_id, created_at DESC)
    `
    // Уникальный индекс — ускоритель, а не условие корректности: на непустой
    // таблице со старыми дублями CREATE упадёт, и это не должно ронять схему.
    try {
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS cof_ai_memory_fact_uidx
          ON cof_ai_memory (user_id, fact)
      `
    } catch {
      // Дубли остались с прежней версии: дедуп — отдельная операция владельца.
    }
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
    // Дедуп без опоры на уникальный индекс: он может не создаться на старых
    // данных, а факт всё равно не должен задвоиться.
    await sql`
      INSERT INTO cof_ai_memory (id, user_id, fact)
      SELECT ${randomUUID()}, ${userId}, ${fact}
      WHERE NOT EXISTS (
        SELECT 1 FROM cof_ai_memory
        WHERE user_id = ${userId} AND fact = ${fact}
      )
    `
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
): Promise<void> {
  const sql = db()
  if (!sql) return

  // Защита в глубину: даже если chatId пришёл мимо act, чужую строку не
  // трогаем — ни обновлением, ни вложенными сообщениями.
  const owner = (await sql`
    SELECT user_id FROM cof_ai_chats WHERE id = ${chatId} LIMIT 1
  `) as Array<{ user_id: string }>
  if (owner.length && owner[0].user_id !== userId) return

  // Апсерт обновляет строку только своего пользователя (WHERE в DO UPDATE).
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
}

export type AiSnapshot = {
  chats: Array<{ title: string; messages: Array<{ role: string; text: string }> }>
  memory: string[]
}

/** История Тими для бэкапа: чаты с сообщениями и запомненные факты. */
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
  // Свежие сообщения, затем разворачиваем в хронологический порядок.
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

/** Удаление аккаунта: AI-данные уходят вместе с ним (152-ФЗ, GDPR). */
export async function deleteAllAiData(userId: string): Promise<void> {
  const sql = db()
  if (!sql) return
  await sql`DELETE FROM cof_ai_messages WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_chats WHERE user_id = ${userId}`
  await sql`DELETE FROM cof_ai_memory WHERE user_id = ${userId}`
}
