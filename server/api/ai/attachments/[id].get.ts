import { defineEventHandler, getRouterParam } from 'h3'
import { attachmentActor, attachmentFailure } from '../../../utils/timiAttachmentAccess'
import { timiAttachmentStore } from '../../../utils/timiAttachmentStore'

export default defineEventHandler(async event => {
  const actor = await attachmentActor(event)
  try { return timiAttachmentStore.status(actor, getRouterParam(event, 'id') || '') } catch (error) { attachmentFailure(error) }
})
