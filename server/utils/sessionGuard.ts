import { getAccountSessionVersion } from './authStorage'
import type { SessionProfile } from './oauth'

const CACHE_TTL_MS = 60_000
const versions = new Map<string, { value: number | null; at: number }>()

/**
 * Сверяет версию сессии из куки с полем `session_version` в базе.
 *
 * Кэш на минуту обязателен: доска шлёт обновления курсора каждые 32 мс, и поход
 * в базу на каждый такой запрос недопустим. Плата — гашение сессии доезжает до
 * остальных устройств в пределах минуты.
 */
export async function isSessionCurrent(session: SessionProfile) {
  const now = Date.now()
  const cached = versions.get(session.id)
  let current: number | null

  if (cached && now - cached.at < CACHE_TTL_MS) {
    current = cached.value
  } else {
    current = await getAccountSessionVersion(session.id)
    versions.set(session.id, { value: current, at: now })
  }

  // Пользователя больше нет — все выданные ему куки недействительны.
  if (current === null) return false
  return Number(session.sv) === current
}

export function forgetSessionVersion(userId: string) {
  versions.delete(userId)
}

export function resetSessionVersionCache() {
  versions.clear()
}
