import { createError, defineEventHandler, getHeader, getRouterParam, getRequestWebStream } from 'h3'
import { attachmentActor, attachmentFailure, reserveChunkReader } from '../../../utils/timiAttachmentAccess'
import { TIMI_ATTACHMENT_CHUNK_BYTES } from '../../../utils/timiAttachmentPolicy'
import { timiAttachmentStore } from '../../../utils/timiAttachmentStore'

export default defineEventHandler(async event => {
  const actor = await attachmentActor(event)
  const id = getRouterParam(event, 'id') || ''
  const rawOffset = getHeader(event, 'x-attachment-offset')
  if (!rawOffset || !/^\d+$/.test(rawOffset) || !Number.isSafeInteger(Number(rawOffset)))
    throw createError({ statusCode: 400, statusMessage: 'Invalid attachment offset' })
  try { timiAttachmentStore.status(actor, id) } catch (error) { attachmentFailure(error) }
  const release = reserveChunkReader(actor)
  try {
  const reader = getRequestWebStream(event)?.getReader()
  if (!reader) throw createError({ statusCode: 400, statusMessage: 'Missing chunk body' })
  const bytes = Buffer.alloc(TIMI_ATTACHMENT_CHUNK_BYTES)
  let length = 0
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}) }, 30_000)
  timer.unref()
  try {
    for (;;) {
      const row = await reader.read()
      if (row.done) break
      if (length + row.value.byteLength > bytes.length) {
        await reader.cancel().catch(() => {})
        throw createError({ statusCode: 413, statusMessage: 'Chunk too large' })
      }
      bytes.set(row.value, length)
      length += row.value.byteLength
    }
    if (timedOut) throw createError({ statusCode: 408, statusMessage: 'Chunk timeout' })
  } finally { clearTimeout(timer); reader.releaseLock() }
  try { return await timiAttachmentStore.append(actor, id, Number(rawOffset), bytes.subarray(0, length)) } catch (error) { attachmentFailure(error) }
  } finally { release() }
})
