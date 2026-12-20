import { requireActorSubscription } from '../../../utils/subscriptionEntitlement'
import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { acceptBoardInvite, toClientBoardDoc } from '../../../utils/boardStorage'
import { isValidUserIdParam } from '../../../utils/friendStorage'
import { buildDedupeKey } from '../../../utils/notificationPolicy'
import { notifyWithPush } from '../../../utils/notificationsStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!isValidUserIdParam(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid board id' })
  }
  await enforceRateLimit(event, `boards:invite-accept:${session.id}`, 30, 60_000)
  await requireActorSubscription(session.id)
  try {
    const board = await acceptBoardInvite(session.id, id)
    if (board && board.ownerId !== session.id) {
      await notifyWithPush({
        userId: board.ownerId,
        kind: 'board_member_joined',
        title: 'Новый участник доски',
        body: `${session.name || 'Кто-то'} принял приглашение и присоединился к доске «${board.name}».`,
        actionKind: 'open-board',
        actionId: board.id,
        dedupeKey: buildDedupeKey(`board_member_joined:${board.id}:${session.id}`),
        priority: 'normal',
        timeZone: null,
      }).catch(() => undefined)
    }
    return { board: toClientBoardDoc(board) }
  } catch (error) {
    if (error instanceof Error && error.message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'Invite not found' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not accept board invite' })
  }
})
