import { AsyncLocalStorage } from 'node:async_hooks'
import type { H3Event } from 'h3'
import { getClientIp } from './clientIp'
import { looksLikeSecret } from './aiProtocol'
import { normalizeTimiIconId, type TimiOptionIconId } from '../../shared/timiOptionIcons'

export type TimiWorkPhase = 'context' | 'model' | 'search' | 'sources' | 'tools' | 'plan'
type Presentation = { label?: string; icon?: TimiOptionIconId }
type Entry = { phase: TimiWorkPhase; expires: number; presentation?: Presentation }
// Only ongoing, phase-appropriate public descriptions. Never interpret hidden
// reasoning, arbitrary markup, completed-action claims or object IDs as status.
const verbs: Partial<Record<TimiWorkPhase, RegExp>> = {
  model: /^(?:Анализирую|Сравниваю|Уточняю|Подбираю|Готовлю|Разбираю|Продумываю|Оцениваю|Определяю)\s/iu,
  plan: /^(?:Планирую|Составляю|Готовлю|Продумываю|Разбиваю|Определяю|Подбираю|Распределяю|Уточняю)\s/iu,
  search: /^(?:Ищу|Подбираю|Проверяю|Уточняю|Собираю)\s/iu,
  tools: /^(?:Проверяю|Готовлю|Сверяю|Уточняю|Собираю|Подбираю|Определяю)\s/iu,
}
export function sanitizeTimiProgress(phase: TimiWorkPhase, label: unknown, icon: unknown): Presentation | undefined {
  if (typeof label !== 'string' || label.length > 80 || !verbs[phase]) return undefined
  const text = label.trim().replace(/[.…]+$/u, '').trim()
  if (text.length < 5 || !/^[\p{L}][\p{L} \-–—,]{4,74}$/u.test(text) || !verbs[phase]?.test(text) || looksLikeSecret(text) ||
    /(?:\b(?:https?|www)\b|(?:удалил|создал|записал|выполнил|готово|успешно|оплатил|отправил|переименовал|добавил|изменил)\p{L}*|(?:парол|секрет|токен|ключ|персональн|личн\p{L}* данн|промпт|нейросет|модел[ьи]))/iu.test(text)) return undefined
  const requested = normalizeTimiIconId(icon)
  // Success/check marks are reserved for confirmed outcomes, not work in progress.
  return { label: text + '…', ...(requested && requested !== 'check' && requested !== 'trophy' ? { icon: requested } : {}) }
}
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
export function markTimiProgress(phase: TimiWorkPhase, metadata?: { label?: unknown; icon?: unknown }) {
  const entry = current.getStore()
  if (entry && entry.expires > Date.now()) {
    if (entry.phase !== phase || metadata) entry.presentation = metadata ? sanitizeTimiProgress(phase, metadata.label, metadata.icon) : undefined
    entry.phase = phase
  }
}
export function readTimiProgress(event: H3Event, actorId: string | undefined, id: unknown): TimiWorkPhase | null {
  if (!validId(id)) return null
  const entry = entries.get(key(event, actorId, id))
  return entry && entry.expires > Date.now() ? entry.phase : null
}
export function readTimiProgressState(event: H3Event, actorId: string | undefined, id: unknown) {
  if (!validId(id)) return { phase: null }
  const entry = entries.get(key(event, actorId, id))
  return entry && entry.expires > Date.now() ? { phase: entry.phase, ...entry.presentation } : { phase: null }
}
