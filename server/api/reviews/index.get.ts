import { getDatabase, isDatabaseConfigured } from '../../utils/database'
import { enforceRateLimit } from '../../utils/rateLimit'

type ReviewRow = {
  id: string
  author_name: string
  body: string
  created_at: string
}


export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, 'reviews:list', 60, 60_000)

  if (!isDatabaseConfigured()) {
    return { reviews: [] }
  }

  const sql = getDatabase()
  if (!sql) {
    return { reviews: [] }
  }

  const rows = (await sql`
    SELECT id, author_name, body, created_at
    FROM cof_reviews
    WHERE status = 'approved'
    ORDER BY created_at DESC
    LIMIT 50
  `) as unknown as ReviewRow[]

  return {
    reviews: rows.map((row) => ({
      id: row.id,
      name: row.author_name,
      body: row.body,
      createdAt: row.created_at,
    })),
  }
})
