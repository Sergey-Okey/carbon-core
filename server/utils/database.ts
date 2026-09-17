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

export function resetDatabasePool() {
  const ending = pool
  pool = null
  poolUrl = ''
  void ending?.end().catch(() => undefined)
}

export function getDatabase(): SqlClient | null {
  const databaseUrl = getDatabaseUrl()
  if (!databaseUrl) return null

  if (!pool || poolUrl !== databaseUrl) {
    resetDatabasePool()
    pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    })
    pool.on('error', () => {
      resetDatabasePool()
    })
    poolUrl = databaseUrl
  }

  return async (strings, ...values) => {
    const text = strings.reduce(
      (query, part, index) => query + part + (index < values.length ? `$${index + 1}` : ''),
      ''
    )
    try {
      const result = await pool!.query(text, values)
      return result.rows as Record<string, unknown>[]
    } catch (error) {
      const code =
        typeof error === 'object' && error && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : ''
      // Drop dead pool so the next call reconnects.
      if (
        code === 'ECONNREFUSED' ||
        code === 'ETIMEDOUT' ||
        code === '57P01' ||
        code === '57P02' ||
        code === '57P03'
      ) {
        resetDatabasePool()
      }
      throw error
    }
  }
}
