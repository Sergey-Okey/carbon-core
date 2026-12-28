import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { getActorSubscription } from '../../utils/subscriptionEntitlement'
import { createError, defineEventHandler, setResponseHeader } from 'h3'
import { readTimiAiConfig } from '../../utils/aiConfig'
import { readTimiSpeechConfig } from '../../utils/timiSpeech'
import { readOAuthSession } from '../../utils/oauth'
import { timiTranscriptionConfig } from '../../utils/timiVoice'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Войди, чтобы поговорить с Тими.' })
  if (!(await getActorSubscription(session.id)).active) return { available: false }
  return { available: Boolean(timiTranscriptionConfig() && readTimiAiConfig() && readTimiSpeechConfig()) }
})
