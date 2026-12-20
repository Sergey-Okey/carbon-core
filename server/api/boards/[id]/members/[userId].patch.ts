import { requireActorSubscription } from '../../../../utils/subscriptionEntitlement'
import { createError, getRouterParam, readBody } from 'h3'
import { enforceRateLimit } from '../../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../../utils/boardAuth'
import { updateBoardMemberRole } from '../../../../utils/collabStorage'
import { isValidUserIdParam } from '../../../../utils/friendStorage'
import { publishBoardLive } from '../../../../utils/boardLive'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const boardId = getRouterParam(event, 'id') || ''
  const memberId = getRouterParam(event, 'userId') || ''
  const body = await readBody(event)
  const role = body?.role
  if (!isValidUserIdParam(boardId) || !isValidUserIdParam(memberId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id' })
  }
  if (role !== 'editor' && role !== 'viewer' && role !== 'copy') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid role' })
  }

  await enforceRateLimit(event, `boards:member-role:${session.id}`, 40, 60_000)
  await requireActorSubscription(session.id)
  try {
    const result = await updateBoardMemberRole(session.id, boardId, memberId, role)
    publishBoardLive(boardId, {
      type: 'role_changed',
      userId: memberId,
      boardId,
      role,
    })
    return { ok: true, userId: memberId, role: result.role }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden' || message === 'Self') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    if (message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'Member not found' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not update member role' })
  }
})