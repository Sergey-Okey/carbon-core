import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { getActorSubscription } from '../../utils/subscriptionEntitlement'
import { defineEventHandler, setResponseHeader } from 'h3'
import { readAiVisionConfig } from '../../utils/aiConfig'
import { readOAuthSession } from '../../utils/oauth'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  if (!session) return { available: false }
  if (!(await getActorSubscription(session.id)).active) return { available: false }
  return { available: Boolean(readAiVisionConfig()) }
})
