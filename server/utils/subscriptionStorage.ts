import { createHash, timingSafeEqual } from 'node:crypto'
import { getDatabase } from './database'

type PaymentPayload = {
  email: string
  invoiceId: string
  outSum: string
  subscriptionId?: string
  paymentMethod?: string
  raw: Record<string, unknown>
}

async function ensureSubscriptionsTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS cof_subscriptions (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      invoice_id TEXT UNIQUE NOT NULL,
      subscription_id TEXT,
      amount NUMERIC(12, 6),
      payment_method TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      raw JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS cof_subscriptions_email_idx ON cof_subscriptions(email)`
  await sql`CREATE INDEX IF NOT EXISTS cof_subscriptions_active_idx ON cof_subscriptions(email, expires_at) WHERE status = 'active'`
}

export function normalizeSubscriptionEmail(email: string) {
  return email.trim().toLowerCase()
}

export function isSubscriptionDatabaseConfigured() {
  return Boolean(getDatabase())
}

export async function getActiveSubscription(email: string) {
  const sql = getDatabase()
  if (!sql) return { active: false, expiresAt: '' }
  await ensureSubscriptionsTable(sql)

  const normalizedEmail = normalizeSubscriptionEmail(email)
  if (!normalizedEmail.includes('@')) return { active: false, expiresAt: '' }

  const rows = await sql`
    SELECT expires_at
    FROM cof_subscriptions
    WHERE email = ${normalizedEmail}
      AND status = 'active'
      AND expires_at > NOW()
      AND EXISTS (
        SELECT 1 FROM cof_users
        WHERE email = ${normalizedEmail} AND email_verified_at IS NOT NULL
      )
    ORDER BY expires_at DESC
    LIMIT 1
  `

  const row = rows[0] as Record<string, unknown> | undefined
  return row
    ? { active: true, expiresAt: new Date(String(row.expires_at)).toISOString() }
    : { active: false, expiresAt: '' }
}

export async function hasActiveSubscription(email: string) {
  return (await getActiveSubscription(email)).active
}

export async function recordRobokassaPayment(payload: PaymentPayload) {
  const sql = getDatabase()
  if (!sql) throw createError({ statusCode: 503, statusMessage: 'Subscription database is not configured' })
  await ensureSubscriptionsTable(sql)

  const config = useRuntimeConfig() as unknown as { subscriptionDays?: number }
  const days = Math.max(1, Number(config.subscriptionDays) || 31)
  const normalizedEmail = normalizeSubscriptionEmail(payload.email)
  if (!normalizedEmail.includes('@')) {
    throw createError({ statusCode: 400, statusMessage: 'Payment email is required' })
  }

  await sql`
    INSERT INTO cof_subscriptions (
      email, invoice_id, subscription_id, amount, payment_method, status, paid_at, expires_at, raw
    )
    VALUES (
      ${normalizedEmail},
      ${payload.invoiceId},
      ${payload.subscriptionId || null},
      ${payload.outSum || null},
      ${payload.paymentMethod || null},
      'active',
      NOW(),
      NOW() + (${days} || ' days')::interval,
      ${payload.raw}
    )
    ON CONFLICT (invoice_id) DO NOTHING
  `
  const existing = await sql`
    SELECT email, amount FROM cof_subscriptions WHERE invoice_id = ${payload.invoiceId}
  `
  if (existing.length !== 1 || existing[0]?.email !== normalizedEmail ||
      Number(existing[0]?.amount) !== Number(payload.outSum)) {
    throw createError({ statusCode: 409, statusMessage: 'Payment invoice mismatch' })
  }
}

export function verifyRobokassaSignature(params: Record<string, string>) {
  const config = useRuntimeConfig() as unknown as {
    robokassaPassword2?: string
    robokassaHashAlgorithm?: string
  }
  const password2 = String(config.robokassaPassword2 || process.env.ROBOKASSA_PASSWORD_2 || '').trim()
  if (!password2) throw createError({ statusCode: 503, statusMessage: 'Robokassa password #2 is not configured' })

  const outSum = params.OutSum || params.outsum || ''
  const invoiceId = params.InvId || params.InvID || params.InvoiceID || params.invoiceId || ''
  const signature = params.SignatureValue || params.signaturevalue || ''
  if (!outSum || !invoiceId || !signature) return false

  const shpParams = Object.entries(params)
    .filter(([key]) => key.toLowerCase().startsWith('shp_'))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)

  const base = [outSum, invoiceId, password2, ...shpParams].join(':')
  const algorithm = String(
    config.robokassaHashAlgorithm || process.env.ROBOKASSA_HASH_ALGORITHM || 'md5'
  ).toLowerCase()
  const expected = createHash(algorithm).update(base).digest('hex')

  const expectedBuffer = Buffer.from(expected.toLowerCase())
  const actualBuffer = Buffer.from(signature.toLowerCase())
  return expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer)
}

// Hosted subscriptions use the payer email supplied by Robokassa. Unlike Shp_*,
// EMail is not part of the ResultURL signature. Require the documented provider
// source IP as well as that signature. Enable only for the existing dedicated
// store/plan after its live settings and callback have been verified.
export function isHostedCheckoutAvailable() {
  const config = useRuntimeConfig()
  const enabled = String(config.robokassaHostedEnabled || '').trim() === '1'
  const password = String(config.robokassaPassword2 || process.env.ROBOKASSA_PASSWORD_2 || '').trim()
  return enabled && Boolean(password) && isSubscriptionDatabaseConfigured()
}

function readPaymentParams(...sources: unknown[]) {
  const params: Record<string, string> = Object.create(null)
  const names = new Set<string>()
  for (const source of sources) {
    if (source == null) continue
    const entries = typeof source === 'string'
      ? Array.from(new URLSearchParams(source).entries())
      : typeof source === 'object' && !Array.isArray(source)
        ? Object.entries(source as Record<string, unknown>)
        : []
    for (const [key, value] of entries) {
      const lower = key.toLowerCase()
      if (names.has(lower) || typeof value !== 'string' || value.length > 4096) {
        throw createError({ statusCode: 400, statusMessage: 'Ambiguous payment parameters' })
      }
      names.add(lower)
      params[key] = value
    }
  }
  return params
}

export function parseHostedRobokassaPayment(ip: string, query: unknown, body?: unknown): PaymentPayload {
  if (!['185.59.216.65', '185.59.217.65'].includes(ip)) {
    throw createError({ statusCode: 403, statusMessage: 'Untrusted payment sender' })
  }
  const params = readPaymentParams(query, body)
  const byName = Object.fromEntries(Object.entries(params).map(([key, value]) => [key.toLowerCase(), value]))
  if (byName.istest && byName.istest !== '0') {
    throw createError({ statusCode: 400, statusMessage: 'Test payment cannot grant live access' })
  }
  if (!verifyRobokassaSignature(params)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid Robokassa signature' })
  }
  const invoiceId = byName.invid || ''
  const outSum = byName.outsum || ''
  const email = normalizeSubscriptionEmail(byName.email || '')
  const subscriptionId = byName.subscriptionid || byName.shp_subscriptionid || ''
  if (!/^[1-9][0-9]{0,18}$/.test(invoiceId) ||
      !/^250(?:\.0{1,6})?$/.test(outSum) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320 ||
      (subscriptionId && subscriptionId !== 'f1624c7a-3c92-4c9f-a3a7-0b705f3d37a8')) {
    throw createError({ statusCode: 400, statusMessage: 'Unexpected subscription payment' })
  }
  // Do not store signatures or unrelated personal/payment metadata.
  return { invoiceId, outSum, email, subscriptionId, raw: {} }
}
