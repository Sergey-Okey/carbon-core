import { getQuery, setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'
import { readUserStats } from '../../utils/adminStats'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')

  const query = getQuery(event)
  const requested = Number(query.days)
  const days = Number.isFinite(requested) && requested > 0 ? Math.min(90, Math.trunc(requested)) : 30

  const stats = await readUserStats(days)
  if (!stats) {
    throw createError({ statusCode: 503, statusMessage: 'Database is not configured for statistics' })
  }
  return stats
})