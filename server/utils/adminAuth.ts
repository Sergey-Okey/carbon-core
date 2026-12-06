import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import { deleteCookie, getCookie, getRequestHeader, setCookie } from 'h3'
import { assertStrongSessionSecret } from './authStorage'
import { getAdminSessionVersion } from './adminStorage'

const ADMIN_COOKIE = 'cof_admin_session'
const ADMIN_TTL_SECONDS = 4 * 60 * 60

export type AdminSession = {
  role: 'admin'
  login: string
  sv: number
  exp: number
}

function secret(): string {
  return assertStrongSessionSecret(useRuntimeConfig().authSessionSecret)
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url')
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

function cookieSecure(event: H3Event): boolean {
  const forwarded = String(getRequestHeader(event, 'x-forwarded-proto') || '')
  const site = useRuntimeConfig().public.webAppUrl.trim()
  return forwardToSecure(event) || forwarded.startsWith('https') || site.startsWith('https:')
}

function forwardToSecure(event: H3Event): boolean {
  try {
    return new URL(String(getRequestHeader(event, 'referer') || '')).protocol === 'https:'
  } catch {
    return false
  }
}

function cookieOptions(event: H3Event, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure(event),
    path: '/',
    maxAge,
  }
}

export function setAdminSession(event: H3Event, login: string, sessionVersion: number) {
  const session: AdminSession = {
    role: 'admin',
    login,
    sv: Math.max(0, Math.trunc(sessionVersion)),
    exp: Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS,
  }
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url')
  setCookie(event, ADMIN_COOKIE, `${payload}.${sign(payload)}`, cookieOptions(event, ADMIN_TTL_SECONDS))
}

export async function readAdminSession(event: H3Event): Promise<AdminSession | null> {
  const raw = getCookie(event, ADMIN_COOKIE)
  if (!raw) return null
  const [payload, signature] = raw.split('.')
  if (!payload || !signature) return null
  let expected: string
  try {
    expected = sign(payload)
  } catch {
    return null
  }
  if (!safeEqual(signature, expected)) return null
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as AdminSession
    if (session.role !== 'admin' || !session.login) return null
    if (!Number.isFinite(session.exp) || session.exp * 1000 <= Date.now()) return null
    if (!Number.isFinite(session.sv)) return null
    const version = await getAdminSessionVersion(session.login)
    if (version === null || version !== session.sv) return null
    return session
  } catch {
    return null
  }
}

export async function requireAdmin(event: H3Event): Promise<AdminSession> {
  const session = await readAdminSession(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Admin authentication required' })
  }
  return session
}

export function clearAdminSession(event: H3Event) {
  deleteCookie(event, ADMIN_COOKIE, cookieOptions(event, 0))
}
