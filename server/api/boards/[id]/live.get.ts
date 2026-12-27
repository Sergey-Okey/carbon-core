import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { getSharedBoardForUser, toClientBoardDoc } from '../../../utils/boardStorage'
import { listLiveCursors, subscribeBoardLive } from '../../../utils/boardLive'
import { createBoardLiveStream } from '../../../utils/boardLiveStream'
import { readOAuthSession } from '../../../utils/oauth'
import { getAccountSessionVersion } from '../../../utils/authStorage'

const LIVE_RECHECK_MS = 15_000
const LIVE_DRAIN_TIMEOUT_MS = 10_000

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:live:${session.id}`, 30, 60_000)

  async function readBoard() {
    const currentSession = readOAuthSession(event)
    if (!currentSession || currentSession.id !== session.id) return null
    // Do not rely on the request-time session guard or its version cache for
    // a stream that can remain open long after logout-all/account revocation.
    const version = await getAccountSessionVersion(session.id)
    if (!Number.isSafeInteger(currentSession.sv) || currentSession.sv !== version) return null
    const board = await getSharedBoardForUser(id, session.id)
    return board ? toClientBoardDoc(board) : null
  }

  const board = await readBoard()
  if (!board) throw createError({ statusCode: 403, statusMessage: 'Forbidden' })

  const res = event.node.res

  setHeader(event, 'Content-Type', 'text/event-stream; charset=utf-8')
  setHeader(event, 'Cache-Control', 'no-cache, no-transform')
  setHeader(event, 'Connection', 'keep-alive')
  setHeader(event, 'X-Accel-Buffering', 'no')
  res.flushHeaders?.()

  await new Promise<void>((resolve) => {
    let drainTimer: ReturnType<typeof setTimeout> | undefined
    let waitingForDrain = false
    const onDrain = () => {
      waitingForDrain = false
      if (drainTimer) clearTimeout(drainTimer)
      drainTimer = undefined
    }
    function writeChunk(chunk: string) {
      if (res.destroyed || res.writableEnded || waitingForDrain) {
        stream.close()
        return
      }
      if (!res.write(chunk)) {
        // A single large snapshot is valid; only close when the slow client
        // cannot drain it, or another event would extend the send queue.
        waitingForDrain = true
        drainTimer = setTimeout(stream.close, LIVE_DRAIN_TIMEOUT_MS)
        res.once('drain', onDrain)
      }
    }
    const stream = createBoardLiveStream(session.id, {
      readBoard,
      write(eventName, data) {
        writeChunk(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
      },
      close() {
        if (ping) clearInterval(ping)
        if (drainTimer) clearTimeout(drainTimer)
        res.off('drain', onDrain)
        unsubscribe?.()
        res.off('close', stream.close)
        res.off('error', stream.close)
        if (!res.destroyed && !res.writableEnded) res.end()
        resolve()
      },
    })
    const unsubscribe = subscribeBoardLive(id, stream.onMessage)
    const ping = setInterval(() => {
      // Membership checks also close streams revoked by a different process.
      void stream.checkBoard()
      writeChunk(`: ping ${Date.now()}\n\n`)
    }, LIVE_RECHECK_MS)
    res.once('close', stream.close)
    res.once('error', stream.close)
    if (res.destroyed || res.writableEnded) {
      stream.close()
      return
    }
    writeChunk(`event: hello\ndata: ${JSON.stringify({ ok: true, serverTime: Date.now() })}\n\n`)
    for (const cursor of listLiveCursors(id)) {
      if (stream.isClosed()) break
      stream.onMessage(cursor)
    }
  })
})
