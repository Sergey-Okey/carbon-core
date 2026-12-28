import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { requireActorSubscription } from '../../utils/subscriptionEntitlement'
import { createError, defineEventHandler, getHeader, setResponseHeader } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readTimiSpeechConfig, synthesizeTimiSpeech, verifyTimiSpeech } from '../../utils/timiSpeech'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  if (!session) throw createError({ statusCode: 401, message: 'Войди, чтобы услышать Тими.' })
  enforceRateLimit(event, 'timi-speech:' + session.id, 12, 15 * 60 * 1000)
  await requireActorSubscription(session.id)
  const settings = readTimiSpeechConfig()
  if (!settings) throw createError({ statusCode: 503, message: 'Голос Тими ещё не подключён.' })
  const maxBytes = 10_000
  const tooLarge = () => createError({ statusCode: 413, message: 'Ответ слишком длинный для озвучивания.' })
  if (Number(getHeader(event, 'content-length') ?? 0) > maxBytes) throw tooLarge()
  const request = event.node.req
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part)
    bytes += chunk.length
    if (bytes > maxBytes) { request.resume(); throw tooLarge() }
    chunks.push(chunk)
  }
  let body: { text?: unknown; grant?: unknown } | null
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {
    throw createError({ statusCode: 400, message: 'Не удалось прочитать ответ для озвучки.' })
  }
  if (!verifyTimiSpeech(session.id, body?.text, body?.grant)) {
    throw createError({ statusCode: 403, message: 'Озвучить можно только свежий ответ Тими из твоего аккаунта.' })
  }
  try {
    return await synthesizeTimiSpeech(settings, body!.text as string)
  } catch {
    throw createError({ statusCode: 502, message: 'Фирменный голос сейчас недоступен. Ответ остался в чате.' })
  }
})
