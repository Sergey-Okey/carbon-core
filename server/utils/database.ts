import { Pool } from 'pg'

type SqlValue = unknown
export type SqlClient = (
  strings: TemplateStringsArray,
  ...values: SqlValue[]
) => Promise<Record<string, unknown>[]>

let pool: Pool | null = null
let poolUrl = ''

function getDatabaseUrl() {
  const databaseUrl = useRuntimeConfig().databaseUrl.trim()
  if (!databaseUrl) return ''
  if (databaseUrl.includes('user:password@host/database')) return ''
  if (databaseUrl.includes('replace-me')) return ''
  // Local Prisma Postgres proxy is not compatible with node-pg.
  if (databaseUrl.startsWith('prisma+')) return ''
  if (!/^postgres(ql)?:\/\//i.test(databaseUrl)) return ''
  return databaseUrl
}

export function isDatabaseConfigured() {
  return Boolean(getDatabaseUrl())
}

export function getDatabase(): SqlClient | null {
  const databaseUrl = getDatabaseUrl()
  if (!databaseUrl) return null

  if (!pool || poolUrl !== databaseUrl) {
    void pool?.end()
    pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    })
    poolUrl = databaseUrl
  }

  return async (strings, ...values) => {
    const text = strings.reduce(
      (query, part, index) => query + part + (index < values.length ? `$${index + 1}` : ''),
      ''
    )
    const result = await pool!.query(text, values)
    return result.rows as Record<string, unknown>[]
  }
}
