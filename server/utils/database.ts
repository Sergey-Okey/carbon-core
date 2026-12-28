import { Pool } from 'pg'
import { resetSchemaOnceCache } from './schemaOnce'

type SqlValue = unknown
export type SqlClient = (
  strings: TemplateStringsArray,
  ...values: SqlValue[]
) => Promise<Record<string, unknown>[]>

let pool: Pool | null = null
let poolUrl = ''
let schemaDatabaseUrl = ''

function getDatabaseUrl() {
  const databaseUrl = useRuntimeConfig().databaseUrl.trim()
  if (!databaseUrl) return ''
  if (databaseUrl.includes('user:password@host/database')) return ''
  if (databaseUrl.includes('replace-me')) return ''

  if (databaseUrl.startsWith('prisma+')) return ''
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) return ''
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

function getPool(): Pool | null {
  const databaseUrl = getDatabaseUrl()
  if (!databaseUrl) return null

  if (!pool || poolUrl !== databaseUrl) {
    resetDatabasePool()
    if (schemaDatabaseUrl !== databaseUrl) {
      resetSchemaOnceCache()
      schemaDatabaseUrl = databaseUrl
    }
    const wantSsl =
      /(?:[?&]sslmode=)(require|verify-full|verify-ca)/i.test(databaseUrl) ||
      process.env.DATABASE_SSL === 'require' ||
      process.env.PGSSLMODE === 'require'
    const rejectUnauthorized = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== '0'
    const created = new Pool({
      connectionString: databaseUrl,
      max: Number(process.env.DATABASE_POOL_MAX || 16),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: 'cof-board',
      // Set at connection startup; never queue these as fire-and-forget queries.
      statement_timeout: 15_000,
      idle_in_transaction_session_timeout: 20_000,
      ...(wantSsl ? { ssl: { rejectUnauthorized } } : {}),
    })
    created.on('error', () => {
      // An error from an already-replaced pool must not close the new one.
      if (pool === created) resetDatabasePool()
    })
    pool = created
    poolUrl = databaseUrl
  }
  return pool
}

function queryText(strings: TemplateStringsArray): string {
  return strings.reduce(
    (query, part, index) => query + part + (index < strings.length - 1 ? `$${index + 1}` : ''),
    ''
  )
}

function resetPoolOnConnectionError(error: unknown, current: Pool) {
  const code =
    typeof error === 'object' && error && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : ''
  // SQLSTATE class 08 denotes connection exceptions. Ordinary constraint,
  // validation and statement errors must never retire a healthy shared pool.
  const connectionFailure = code.startsWith('08') ||
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', '57P01', '57P02', '57P03'].includes(code)
  if (pool === current && connectionFailure) {
    resetDatabasePool()
  }
}

export function getDatabase(): SqlClient | null {
  const current = getPool()
  if (!current) return null
  // Keep the client bound to its original pool, even after a reset or URL change.
  return async (strings, ...values) => {
    try {
      return (await current.query(queryText(strings), values)).rows as Record<string, unknown>[]
    } catch (error) {
      resetPoolOnConnectionError(error, current)
      throw error
    }
  }
}

/** Execute related writes on a single PostgreSQL client with rollback on error. */
export async function withDatabaseTransaction<T>(run: (sql: SqlClient) => Promise<T>): Promise<T> {
  const current = getPool()
  if (!current) throw new Error('Database unavailable')
  const client = await current.connect().catch((error: unknown) => {
    resetPoolOnConnectionError(error, current)
    throw error
  })
  let discard = false
  try {
    await client.query('BEGIN')
    const sql: SqlClient = async (strings, ...values) =>
      (await client.query(queryText(strings), values)).rows as Record<string, unknown>[]
    const result = await run(sql)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      discard = true
    }
    resetPoolOnConnectionError(error, current)
    throw error
  } finally {
    client.release(discard)
  }
}
