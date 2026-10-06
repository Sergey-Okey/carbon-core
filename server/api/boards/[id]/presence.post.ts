import { createError, getRouterParam, readBody } from 'h3'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { publishBoardLive } from '../../../utils/boardLive'
import { listBoardPresence, touchBoardPresence } from '../../../utils/collabStorage'
import { enforceRateLimit } from '../../../utils/rateLimit'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  await enforceRateLimit(event, `boards:presence:${session.id}`, 180, 60_000)

  const body: {
    cursorX?: unknown
    cursorY?: unknown
    accentColor?: unknown
  } = await readBody<{
    cursorX?: unknown
    cursorY?: unknown
    accentColor?: unknown
  }>(event).catch(() => ({}))
  const cursorX =
    typeof body?.cursorX === 'number' && Number.isFinite(body.cursorX) ? body.cursorX : null
  const cursorY =
    typeof body?.cursorY === 'number' && Number.isFinite(body.cursorY) ? body.cursorY : null
  const accentColor =
    typeof body?.accentColor === 'string' ? body.accentColor.trim().slice(0, 32) : ''

  try {
    const presence = await touchBoardPresence(
      session.id,
      id,
      session.name || 'Участник',
      session.avatar || '',
      { x: cursorX, y: cursorY },
      accentColor
    )
    if (cursorX != null && cursorY != null) {
      publishBoardLive(id, {
        type: 'cursor',
        userId: session.id,
        name: (session.name || 'Участник').slice(0, 80),
        avatar: (session.avatar || '').slice(0, 500),
        accentColor,
        x: cursorX,
        y: cursorY,
        at: Date.now(),
      })
    }
    return { presence }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden') {
      try {
        return { presence: await listBoardPresence(session.id, id) }
      } catch {
        throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
      }
    }
    throw createError({ statusCode: 503, statusMessage: 'Presence unavailable' })
  }
})
