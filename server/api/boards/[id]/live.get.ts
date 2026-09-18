import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { getSharedBoardForUser } from '../../../utils/boardStorage'
import { listLiveCursors, subscribeBoardLive } from '../../../utils/boardLive'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:live:${session.id}`, 30, 60_000)

  const board = await getSharedBoardForUser(id, session.id)
  if (!board) throw createError({ statusCode: 403, statusMessage: 'Forbidden' })

  const res = event.node.res
  const req = event.node.req

  setHeader(event, 'Content-Type', 'text/event-stream; charset=utf-8')
  setHeader(event, 'Cache-Control', 'no-cache, no-transform')
  setHeader(event, 'Connection', 'keep-alive')
  setHeader(event, 'X-Accel-Buffering', 'no')
  res.flushHeaders?.()

  const write = (eventName: string, data: unknown) => {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  write('hello', { ok: true, serverTime: Date.now() })
  for (const cursor of listLiveCursors(id)) {
    if (cursor.userId === session.id) continue
    write('cursor', cursor)
  }

  const unsubscribe = subscribeBoardLive(id, (message) => {
    if (message.type === 'cursor' && message.userId === session.id) return
    if (message.type === 'revoked' && message.userId !== session.id) return
    write(message.type, message)
  })

  const ping = setInterval(() => {
    res.write(`: ping ${Date.now()}\n\n`)
  }, 15_000)

  await new Promise<void>((resolve) => {
    const close = () => {
      clearInterval(ping)
      unsubscribe()
      resolve()
    }
    req.on('close', close)
    req.on('end', close)
  })
})
