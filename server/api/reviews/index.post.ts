import { createError, readBody } from 'h3'
import { randomUUID } from 'node:crypto'
import { getDatabase, isDatabaseConfigured } from '../../utils/database'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isLocalRuntime, LOCAL_MODE_MESSAGE } from '../../utils/runtimeMode'

const NAME_MAX = 60
const BODY_MIN = 10
const BODY_MAX = 600


function cleanText(value: unknown, max: number) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}


export default defineEventHandler(async (event) => {
  
  await enforceRateLimit(event, 'reviews:create', 3, 60_000)

  if (isLocalRuntime()) {
    throw createError({ statusCode: 503, statusMessage: LOCAL_MODE_MESSAGE })
  }
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database is not configured' })
  }

  let payload: Record<string, unknown>
  try {
    payload = (await readBody(event)) ?? {}
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid payload' })
  }

  const body = cleanText(payload.body ?? payload.text, BODY_MAX)
  const name = cleanText(payload.name, NAME_MAX)
  const rating = 5

  if (body.length < BODY_MIN) {
    throw createError({ statusCode: 400, statusMessage: 'Review is too short' })
  }

  const sql = getDatabase()
  if (!sql) {
    throw createError({ statusCode: 503, statusMessage: 'Database is not available' })
  }

  try {
    await sql`
      INSERT INTO cof_reviews (id, author_name, rating, body, status)
      VALUES (${randomUUID()}, ${name || 'Гость'}, ${rating}, ${body}, 'pending')
    `
    return { ok: true }
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Could not save review' })
  }
})
