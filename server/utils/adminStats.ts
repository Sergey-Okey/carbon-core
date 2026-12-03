import { getDatabase } from './database'

// Статистика продукта для админки: только агрегаты, без персональных данных.

export type DayPoint = { date: string; count: number }

export type UserStats = {
  days: number
  total: number
  verified: number
  new7: number
  new30: number
  active7: number
  byProvider: Array<{ provider: string; count: number }>
  signups: DayPoint[]
  activity: DayPoint[]
}

function toCount(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0
}

export async function readUserStats(days = 30): Promise<UserStats | null> {
  const sql = getDatabase()
  if (!sql) return null
  const span = Math.min(90, Math.max(7, Math.trunc(days)))

  try {
    const totals = (await sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(email_verified_at)::int AS verified,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS new7,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '30 days')::int AS new30
      FROM cof_users
    `) as Array<Record<string, unknown>>

    const active = (await sql`
      SELECT COUNT(*)::int AS active
      FROM cof_sync_state
      WHERE updated_at > NOW() - INTERVAL '7 days'
    `) as Array<Record<string, unknown>>

    const providers = (await sql`
      SELECT provider, COUNT(*)::int AS count
      FROM cof_users
      GROUP BY provider
      ORDER BY COUNT(*) DESC
      LIMIT 6
    `) as Array<{ provider: string; count: unknown }>

    const signups = (await sql`
      SELECT to_char(d.day::date, 'YYYY-MM-DD') AS date, COUNT(u.id)::int AS count
      FROM generate_series(
        CURRENT_DATE - (${span}::int - 1),
        CURRENT_DATE,
        '1 day'
      ) AS d(day)
      LEFT JOIN cof_users u ON u.created_at::date = d.day::date
      GROUP BY d.day
      ORDER BY d.day
    `) as Array<{ date: string; count: unknown }>

    // Активность по дням — у кого последняя синхронизация попала в этот день.
    // Истории событий у нас нет, поэтому честнее назвать это именно так.
    const activity = (await sql`
      SELECT to_char(d.day::date, 'YYYY-MM-DD') AS date, COUNT(s.user_id)::int AS count
      FROM generate_series(
        CURRENT_DATE - (${span}::int - 1),
        CURRENT_DATE,
        '1 day'
      ) AS d(day)
      LEFT JOIN cof_sync_state s ON s.updated_at::date = d.day::date
      GROUP BY d.day
      ORDER BY d.day
    `) as Array<{ date: string; count: unknown }>

    const row = totals[0] ?? {}
    return {
      days: span,
      total: toCount(row.total),
      verified: toCount(row.verified),
      new7: toCount(row.new7),
      new30: toCount(row.new30),
      active7: toCount(active[0]?.active),
      byProvider: providers.map((item) => ({
        provider: String(item.provider || 'unknown'),
        count: toCount(item.count),
      })),
      signups: signups.map((item) => ({ date: String(item.date), count: toCount(item.count) })),
      activity: activity.map((item) => ({ date: String(item.date), count: toCount(item.count) })),
    }
  } catch {
    return null
  }
}