import { createError, defineEventHandler } from 'h3'
import { attachmentActor, attachmentFailure, attachmentJson } from '../../../utils/timiAttachmentAccess'
import { readAiConfig, readAiVisionConfig } from '../../../utils/aiConfig'
import { verifiedVideoExecutables } from '../../../utils/timiVideoAttachment'
import { attachmentMeta, MAX_TIMI_ATTACHMENT_BYTES } from '../../../utils/timiAttachmentPolicy'
import { timiAttachmentStore } from '../../../utils/timiAttachmentStore'
import { reserveRateLimit } from '../../../utils/rateLimit'

export default defineEventHandler(async event => {
  const actor = await attachmentActor(event)
  reserveRateLimit(event, 'ai-attachment-upload', 6, 15 * 60_000, actor)
  const body = await attachmentJson<{ name?: unknown; size?: unknown; mimeType?: unknown }>(event)
  if (typeof body?.size === 'number' && body.size > MAX_TIMI_ATTACHMENT_BYTES) throw createError({ statusCode: 413, statusMessage: 'File exceeds 300 MB' })
  if (typeof body?.name !== 'string' || typeof body?.size !== 'number' || typeof body?.mimeType !== 'string')
    throw createError({ statusCode: 400, statusMessage: 'Invalid attachment metadata' })
  let encodedName: string
  try { encodedName = encodeURIComponent(body.name) } catch { throw createError({ statusCode: 400, statusMessage: 'Invalid attachment name' }) }
  const meta = attachmentMeta(encodedName, body.mimeType, String(body.size))
  if (!meta) throw createError({ statusCode: 415, statusMessage: 'Unsupported attachment' })
  if (meta.kind === 'video' ? !readAiVisionConfig() || !(await verifiedVideoExecutables()) : !readAiConfig())
    throw createError({ statusCode: 503, statusMessage: 'Attachment analysis unavailable' })
  try { return await timiAttachmentStore.init(actor, meta) } catch (error) { attachmentFailure(error) }
})
