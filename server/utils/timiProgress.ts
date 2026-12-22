import { AsyncLocalStorage } from 'node:async_hooks'
import type { H3Event } from 'h3'
import { getClientIp } from './clientIp'

export type TimiWorkPhase = 'context' | 'model' | 'search' | 'sources' | 'tools' | 'plan'
type Entry = { phase: TimiWorkPhase; expires: number }
const ttl = 5 * 60_000
const maxEntries = 1000
const entries = new Map<string, Entry>()
const current = new AsyncLocalStorage<Entry>()
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
function key(event: H3Event, actorId: string | undefined, id: string) {
  return JSON.stringify([actorId ? 'account' : 'guest', actorId ?? getClientIp(event), id])
}
export async function withTimiProgress<T>(event: H3Event, actorId: string | undefined, id: unknown, task: () => Promise<T>): Promise<T> {
  if (!validId(id)) return task()
  const now = Date.now()
  for (const [k, item] of entries) if (item.expires <= now) entries.delete(k)
  const k = key(event, actorId, id)
  if (entries.has(k) || entries.size >= maxEntries) return task()
  const item: Entry = { phase: 'context', expires: now + ttl }
  entries.set(k, item)
  try { return await current.run(item, task) }
  finally { if (entries.get(k) === item) entries.delete(k) }
}
export function markTimiProgress(phase: TimiWorkPhase) {
  const entry = current.getStore()
  if (entry && entry.expires > Date.now()) entry.phase = phase
}
export function readTimiProgress(event: H3Event, actorId: string | undefined, id: unknown): TimiWorkPhase | null {
  if (!validId(id)) return null
  const entry = entries.get(key(event, actorId, id))
  return entry && entry.expires > Date.now() ? entry.phase : null
}
