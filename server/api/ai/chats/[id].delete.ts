import { createError, defineEventHandler, getRouterParam } from 'h3'
import { readOAuthSession } from '../../../utils/oauth'
import { isDatabaseConfigured } from '../../../utils/database'
import { deleteChat, ensureAiSchema } from '../../../utils/aiMemory'
import { enforceRateLimit } from '../../../utils/rateLimit'

/** Удаление чата: каскадом уходят его сообщения. Чужой чат не удаляется. */
export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'ai-chats', 60, 60_000)
  const session = readOAuthSession(event)
  if (!session || !isDatabaseConfigured()) {
    throw createError({ statusCode: 401, statusMessage: 'Удаление доступно после входа.' })
  }

  const chatId = getRouterParam(event, 'id')
  if (!chatId) throw createError({ statusCode: 400, statusMessage: 'Нет идентификатора чата.' })

  await ensureAiSchema()
  const removed = await deleteChat(session.id, chatId)
  if (!removed) throw createError({ statusCode: 404, statusMessage: 'Чат не найден.' })
  return { ok: true }
})
