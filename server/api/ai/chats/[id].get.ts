import { requireOptionalAccountBinding } from '../../../utils/accountMutationBinding'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { readOAuthSession } from '../../../utils/oauth'
import { isDatabaseConfigured } from '../../../utils/database'
import { ensureAiSchema, loadMessages } from '../../../utils/aiMemory'
import { enforceRateLimit } from '../../../utils/rateLimit'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  enforceRateLimit(event, 'ai-chats', 60, 60_000)
  if (!session || !isDatabaseConfigured()) {
    throw createError({ statusCode: 401, statusMessage: 'История доступна после входа.' })
  }

  const chatId = getRouterParam(event, 'id')
  if (!chatId) throw createError({ statusCode: 400, statusMessage: 'Нет идентификатора чата.' })

  await ensureAiSchema()
  const messages = await loadMessages(session.id, chatId)
  return { messages }
})
