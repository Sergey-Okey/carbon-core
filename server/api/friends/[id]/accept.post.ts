import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { acceptFriendship } from '../../../utils/friendStorage'
import { buildDedupeKey } from '../../../utils/notificationPolicy'
import { notifyWithPush } from '../../../utils/notificationsStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  await enforceRateLimit(event, `friends:accept:${session.id}`, 40, 60_000)

  try {
    const friendship = await acceptFriendship(session.id, id)
    if (friendship) {
      await notifyWithPush({
        userId: friendship.user.id,
        kind: 'friend_accepted',
        title: 'Заявка принята',
        body: `Ты и ${friendship.user.name} теперь друзья.`,
        dedupeKey: buildDedupeKey(`friend_accepted:${friendship.id}`),
        priority: 'normal',
        timeZone: null,
      }).catch(() => undefined)
    }
    return { friendship }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden' || message.startsWith('Invalid')) {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not accept request' })
  }
})
