import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { getSharedBoardForUser, toClientBoardDoc } from '../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:get:${session.id}`, 120, 60_000)

  const board = await getSharedBoardForUser(id, session.id)
  if (!board) {
    throw createError({ statusCode: 404, statusMessage: 'Board not found' })
  }

  return { board: toClientBoardDoc(board) }
})
