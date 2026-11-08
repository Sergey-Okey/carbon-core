import { defineEventHandler } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { isDatabaseConfigured } from '../../utils/database'
import { ensureAiSchema, listChats } from '../../utils/aiMemory'
import { enforceRateLimit } from '../../utils/rateLimit'

/** Список чатов аккаунта. Без сессии или базы — пусто: история тогда локальная. */
export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'ai-chats', 60, 60_000)
  const session = readOAuthSession(event)
  if (!session || !isDatabaseConfigured()) {
    return { chats: [], persisted: false }
  }

  await ensureAiSchema()
  const chats = await listChats(session.id)
  return { chats, persisted: true }
})
