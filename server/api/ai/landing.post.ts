import { createError, defineEventHandler, getHeader, readBody, setResponseHeader } from 'h3'
import { readTimiAiConfig } from '../../utils/aiConfig'
import { requestOnce } from '../../utils/aiProvider'
import { humanizeText, looksLikeSecret } from '../../utils/aiProtocol'
import { enforceRateLimit } from '../../utils/rateLimit'

const WINDOW_MS = 15 * 60_000
let quota = { used: 0, resetAt: 0 }
let inFlight = 0

const PROMPT = [
  'Ты Тими, помощник по планированию в COF Board. Это публичное знакомство с продуктом.',
  'Отвечай на языке вопроса, одним конкретным советом до 140 символов, без Markdown, ссылок и эмодзи.',
  'Помогай с целями, задачами, привычками и фокусом. Не обещай действия: доступа к доске, данным и инструментам нет.',
  'Если вопрос не связан с планированием, предложи задать вопрос по теме. Верни только JSON: {"message":"ответ"}.',
].join(' ')

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  enforceRateLimit(event, 'ai-landing', 5, WINDOW_MS)
  if (getHeader(event, 'content-type')?.split(';')[0].trim() !== 'application/json') {
    throw createError({ statusCode: 415, statusMessage: 'JSON required' })
  }

  const body: unknown = await readBody(event)
  const question = body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).length === 1 && 'text' in body && typeof body.text === 'string'
    ? body.text.trim() : ''
  if (!question || question.length > 240 || looksLikeSecret(question)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid question' })
  }

  const config = readTimiAiConfig()
  if (!config) throw createError({ statusCode: 503, statusMessage: 'Timi unavailable' })

  const now = Date.now()
  if (quota.resetAt <= now) quota = { used: 0, resetAt: now + WINDOW_MS }
  if (quota.used >= 45 || inFlight >= 3) {
    setResponseHeader(event, 'retry-after', quota.used >= 45 ? Math.ceil((quota.resetAt - now) / 1000) : 5)
    throw createError({ statusCode: 429, statusMessage: 'Try again later' })
  }
  quota.used += 1
  inFlight += 1

  try {
    const raw = await requestOnce({ ...config, timeoutMs: Math.min(config.timeoutMs, 9000) }, [
      { role: 'system', content: PROMPT },
      { role: 'user', content: question },
    ], 180)
    const parsed: unknown = JSON.parse(raw)
    const message = parsed && typeof parsed === 'object' && 'message' in parsed && typeof parsed.message === 'string'
      ? humanizeText(parsed.message).replace(/\s+/gu, ' ') : ''
    if (!message || looksLikeSecret(message)) throw new Error('Empty reply')
    if (message.length <= 160) return { message }
    const cut = message.slice(0, 159)
    const space = cut.lastIndexOf(' ')
    return { message: (space >= 100 ? cut.slice(0, space) : cut) + '…' }
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Timi unavailable' })
  } finally {
    inFlight -= 1
  }
})
