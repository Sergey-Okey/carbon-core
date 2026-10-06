import { createError, getRouterParam, readBody } from 'h3'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { publishBoardLive } from '../../../utils/boardLive'
import { getSharedBoardForUser } from '../../../utils/boardStorage'
import { enforceRateLimit } from '../../../utils/rateLimit'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:cursor:${session.id}`, 1200, 60_000)

  const board = await getSharedBoardForUser(id, session.id)
  if (!board) throw createError({ statusCode: 403, statusMessage: 'Forbidden' })

  const body: { x?: unknown; y?: unknown; accentColor?: unknown } =
    await readBody<{ x?: unknown; y?: unknown; accentColor?: unknown }>(event).catch(() => ({}))
  const x = typeof body?.x === 'number' && Number.isFinite(body.x) ? body.x : null
  const y = typeof body?.y === 'number' && Number.isFinite(body.y) ? body.y : null
  const accentColor =
    typeof body?.accentColor === 'string' ? body.accentColor.trim().slice(0, 32) : ''
  if (x == null || y == null) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid cursor' })
  }

  publishBoardLive(id, {
    type: 'cursor',
    userId: session.id,
    name: (session.name || 'Участник').slice(0, 80),
    avatar: (session.avatar || '').slice(0, 500),
    accentColor,
    x,
    y,
    at: Date.now(),
  })

  return { ok: true }
})
