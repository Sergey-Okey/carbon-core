import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { isValidUserIdParam, requestFriendship } from '../../utils/friendStorage'
import { buildDedupeKey } from '../../utils/notificationPolicy'
import { notifyWithPush } from '../../utils/notificationsStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `friends:request:${session.id}`, 20, 60_000)

  const body = await readBody(event)
  const userId = body?.userId
  if (!isValidUserIdParam(userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid user id' })
  }

  try {
    const friendship = await requestFriendship(session.id, userId)
    if (friendship) {
      if (friendship.status === 'accepted') {
        await notifyWithPush({
          userId: friendship.user.id,
          kind: 'friend_accepted',
          title: 'Заявка принята',
          body: `Ты и ${friendship.user.name} теперь друзья.`,
          dedupeKey: buildDedupeKey(`friend_accepted:${friendship.id}`),
          priority: 'normal',
          timeZone: null,
        }).catch(() => undefined)
      } else {
        await notifyWithPush({
          userId,
          kind: 'friend_request',
          title: 'Запрос дружбы',
          body: `${session.name || 'Кто-то'} хочет добавить тебя в друзья.`,
          actionKind: 'accept-friend',
          actionId: friendship.id,
          dedupeKey: buildDedupeKey(`friend_request:${friendship.id}`),
          priority: 'normal',
          timeZone: null,
        }).catch(() => undefined)
      }
    }
    return { friendship }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Self') {
      throw createError({ statusCode: 400, statusMessage: 'Cannot friend yourself' })
    }
    if (message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'User not found' })
    }
    if (message === 'Already friends' || message === 'Pending') {
      throw createError({ statusCode: 409, statusMessage: message })
    }
    if (message === 'Blocked') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not send request' })
  }
})
