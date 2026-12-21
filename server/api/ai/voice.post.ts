import { requireActorSubscription } from '../../utils/subscriptionEntitlement'
import { createError, defineEventHandler, getHeader, setResponseHeader } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { MAX_TIMI_VOICE_BODY, parseTimiVoice, timiTranscriptionConfig, timiVoiceContainer } from '../../utils/timiVoice'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Войди, чтобы поговорить с Тими.' })
  enforceRateLimit(event, 'ai-voice:' + session.id, 12, 15 * 60 * 1000)
  await requireActorSubscription(session.id)
  const config = timiTranscriptionConfig()
  if (!config) throw createError({ statusCode: 503, statusMessage: 'Голосовой режим ещё не подключён на сервере.' })
  const tooLarge = () => createError({ statusCode: 413, statusMessage: 'Запись слишком большая. Попробуй сказать короче.' })
  if (Number(getHeader(event, 'content-length') ?? 0) > MAX_TIMI_VOICE_BODY) throw tooLarge()
  const request = event.node.req
  const chunks: Buffer[] = []
  let length = 0
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part)
    length += chunk.byteLength
    if (length > MAX_TIMI_VOICE_BODY) {
      request.resume()
      throw tooLarge()
    }
    chunks.push(chunk)
  }

  let audio: Buffer | null = null
  try {
    audio = parseTimiVoice(JSON.parse(Buffer.concat(chunks).toString('utf8'))?.audio)
  } catch { /* malformed input */ }
  if (!audio) throw createError({ statusCode: 400, statusMessage: 'Не удалось прочитать запись.' })

  const form = new FormData()
  const container = timiVoiceContainer(audio)
  const type = container === 'webm' ? 'audio/webm' : 'audio/mp4'
  form.set('model', config.model)
  form.set('file', new Blob([Uint8Array.from(audio)], { type }), `voice.${container}`)
  form.set('response_format', 'json')
  const timer = new AbortController()
  const stop = setTimeout(() => timer.abort(), 20_000)
  let result: unknown
  try {
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + config.key },
      redirect: 'error',
      signal: timer.signal,
      body: form,
    })
    if (!response.ok) throw new Error('Transcription unavailable')
    result = await response.json()
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Не удалось распознать запись. Попробуй снова.' })
  } finally { clearTimeout(stop) }

  const text = result && typeof result === 'object' && 'text' in result && typeof result.text === 'string'
    ? result.text.trim() : ''
  if (!text) throw createError({ statusCode: 422, statusMessage: 'Не разобрал слова. Подержи микрофон и попробуй ещё раз.' })
  if (text.length > 2000) throw createError({ statusCode: 422, statusMessage: 'Сообщение вышло слишком длинным. Разбей его на две части.' })
  return { text }
})
