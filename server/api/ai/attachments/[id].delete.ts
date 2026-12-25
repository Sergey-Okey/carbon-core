import { defineEventHandler, getRouterParam } from 'h3'
import { attachmentActor, attachmentFailure } from '../../../utils/timiAttachmentAccess'
import { timiAttachmentStore } from '../../../utils/timiAttachmentStore'

export default defineEventHandler(async event => {
  const actor = await attachmentActor(event)
  try {
    await timiAttachmentStore.discard(actor, getRouterParam(event, 'id') || '')
    return { deleted: true }
  } catch (error) { attachmentFailure(error) }
})
