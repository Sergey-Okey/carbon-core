import { getQuery, setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'
import { listUsers } from '../../utils/adminStorage'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  const query = getQuery(event)
  const limit = Number(query.limit || 100)
  const users = await listUsers(Number.isFinite(limit) ? limit : 100)
  return { users }
})
