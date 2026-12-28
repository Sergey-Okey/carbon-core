import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { defineEventHandler } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { isDatabaseConfigured } from '../../utils/database'
import { ensureAiSchema, listChats } from '../../utils/aiMemory'
import { enforceRateLimit } from '../../utils/rateLimit'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  enforceRateLimit(event, 'ai-chats', 60, 60_000)
  if (!session || !isDatabaseConfigured()) {
    return { chats: [], persisted: false }
  }

  await ensureAiSchema()
  const chats = await listChats(session.id)
  return { chats, persisted: true }
})
