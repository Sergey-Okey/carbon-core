import { getAccountSessionVersion } from './authStorage'
import type { SessionProfile } from './oauth'

const CACHE_TTL_MS = 60_000
const versions = new Map<string, { value: number | null; at: number }>()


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

  
  if (current === null) return false
  return Number(session.sv) === current
}

export function forgetSessionVersion(userId: string) {
  versions.delete(userId)
}

export function resetSessionVersionCache() {
  versions.clear()
}
