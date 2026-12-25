import { defineEventHandler } from 'h3'
import { attachmentActor } from '../../utils/timiAttachmentAccess'
import { verifiedVideoExecutables } from '../../utils/timiVideoAttachment'
import { readAiConfig, readAiVisionConfig } from '../../utils/aiConfig'
import { MAX_TIMI_ATTACHMENT_BYTES, TIMI_ATTACHMENT_CHUNK_BYTES, TIMI_TEXT_MIMES, TIMI_VIDEO_MIMES } from '../../utils/timiAttachmentPolicy'

export default defineEventHandler(async event => {
  await attachmentActor(event)
  const text = Boolean(readAiConfig())
  const video = Boolean(readAiVisionConfig() && await verifiedVideoExecutables())
  return { available: text || video, maxBytes: MAX_TIMI_ATTACHMENT_BYTES, chunkBytes: TIMI_ATTACHMENT_CHUNK_BYTES, protocol: 'chunked-v1', kinds: [...(text ? ["text"] : []), ...(video ? ["video"] : [])],
    supportedMimeTypes: [...(text ? TIMI_TEXT_MIMES : []), ...(video ? TIMI_VIDEO_MIMES : [])], analysis: { text, video } }
})
