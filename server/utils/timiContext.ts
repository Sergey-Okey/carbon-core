import { getDatabase } from './database'
import { isTimiMemoryUtterance } from './timiLongTermMemory'
import { looksLikeSecret } from './aiProtocol'
import { containsPrivateLifeText, parseLifeCommand } from './timiLifeProfile'
import { parseGuideCommand, safeGuideValue, type GuideProfile } from './timiGuide'
import { collectTimiSearch, isExplicitOwnCityWeather } from './aiSearch'

const STOP_WORDS = new Set(['хочу','можно','нужно','надо','пожалуйста','помоги','сделай','теперь','почему','когда','который','которая','этого','этой','такое','просто','чтобы','тими','what','with','please','should','could','would','need','want','that','this','make','help'])

export function memoryQuery(input: string): string {
  if (containsPrivateLifeText(input) || looksLikeSecret(input)) return ''
  return [...new Set((input.toLocaleLowerCase().match(/[\p{L}]{4,30}/gu) ?? [])
    .filter(term => !STOP_WORDS.has(term)))].slice(0, 8).join(' | ')
}

/** Account-scoped local retrieval: no chat data is sent to a vector provider. */
export async function readRelevantMemory(userId: string, input: string, recent: string[]): Promise<string[]> {
  const sql = getDatabase()
  const query = memoryQuery(input)
  if (!sql || !query) return []
  const rows = await sql`
    SELECT text FROM cof_ai_messages
    WHERE user_id = ${userId} AND role = 'user'
      AND created_at > COALESCE(GREATEST((SELECT MAX(forgotten_at) FROM cof_ai_user_facts WHERE user_id = ${userId}), (SELECT MAX(forgotten_at) FROM cof_ai_memory_privacy WHERE user_id = ${userId})), '-infinity'::timestamptz)
      AND to_tsvector('russian', left(text, 4000)) @@ to_tsquery('russian', ${query})
    ORDER BY ts_rank(to_tsvector('russian', left(text, 4000)), to_tsquery('russian', ${query})) DESC, created_at DESC
    LIMIT 16
  `
  const seen = new Set(recent.map(value => value.trim()))
  const out: string[] = []
  for (const row of rows) {
    if (typeof row.text !== 'string') continue
    const text = row.text.trim()
    if (!text || seen.has(text) || containsPrivateLifeText(text) || looksLikeSecret(text) || parseGuideCommand(text) || parseLifeCommand(text) || isTimiMemoryUtterance(text)) continue
    seen.add(text)
    out.push(text.slice(0, 380))
    if (out.length === 4) break
  }
  return out
}

export function relevantPublicContextQuery(input: string, profile: GuideProfile, day?: string): string | null {
  const city = safeGuideValue('city', profile.city || '')
  if (!city) return null
  const date = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day.slice(0, 10)) ? day.slice(0, 10) : ''
  if (isExplicitOwnCityWeather(input)) {
    const forecastDay = /завтра/iu.test(input) ? 'завтра' : date || 'сегодня'
    return ['погода прогноз', city, forecastDay].join(' ')
  }
  if (/(?:погод|прогноз дожд|температур[аыуе] на|снегопад|дождь|ветер)/iu.test(input)) {
    // Don't override a place or trip explicitly supplied in the current request.
    if (/(?:погод\p{L}*|прогноз\p{L}*)\s+(?:в|для)\s+\p{L}/iu.test(input)) return null
    return ['погода прогноз', city, date].filter(Boolean).join(' ')
  }
  if (/(?:курс валют|ключев\p{L}* ставк|инфляци|экономическ\p{L}* (?:ситуаци|показател))/iu.test(input)) {
    if (/(?:России|Казахстане|Беларуси|Европе|США|Китае|Турции|регионе|стране)/iu.test(input)) return null
    return ['официальные ключевая ставка инфляция курсы валют', city, date].filter(Boolean).join(' ')
  }
  return null
}

export async function readPublicContext(input: string, profile: GuideProfile, day?: string) {
  const query = relevantPublicContextQuery(input, profile, day)
  if (!query) return null
  // A stored city may be used for a public local forecast only when the user
  // explicitly asks about their own city. Never send profile/board contents.
  if (!isExplicitOwnCityWeather(input)) return null
  return collectTimiSearch(query).catch(() => null)
}
