import { defineEventHandler, getRouterParam } from 'h3'
import { attachmentActor, attachmentFailure } from '../../../../utils/timiAttachmentAccess'
import { timiAttachmentStore } from '../../../../utils/timiAttachmentStore'

export default defineEventHandler(async event => {
  const actor = await attachmentActor(event)
  try { return await timiAttachmentStore.finalize(actor, getRouterParam(event, 'id') || '') } catch (error) { attachmentFailure(error) }
})
