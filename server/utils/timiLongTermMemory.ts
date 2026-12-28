import { getDatabase, type SqlClient } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { looksLikeSecret } from './aiProtocol'

export const TIMI_USER_MEMORY_FIELDS = {
  name: 'имя',
  age: 'возраст',
  city: 'город проживания',
  profession: 'профессия',
  skills: 'навыки',
  goal: 'долгосрочная цель',
  preference: 'устойчивые предпочтения',
} as const

export type TimiUserMemoryField = keyof typeof TIMI_USER_MEMORY_FIELDS
export type TimiUserFact = {
  field: TimiUserMemoryField
  value: string
  source: 'explicit' | 'automatic'
  confidence: number
  observedAt: string
}
export type TimiUserMemoryCommand =
  | { kind: 'show' }
  | { kind: 'save'; field: TimiUserMemoryField; value: string }
  | { kind: 'forget'; field: TimiUserMemoryField }
  | { kind: 'invalid' }

const aliases: Record<string, TimiUserMemoryField> = {
  'имя': 'name', 'возраст': 'age', 'город': 'city', 'город проживания': 'city',
  'профессия': 'profession', 'работа': 'profession', 'навыки': 'skills',
  'долгосрочная цель': 'goal', 'цель': 'goal', 'предпочтения': 'preference',
  'предпочтение': 'preference',
}
const labels = Object.keys(aliases).sort((a, b) => b.length - a.length).join('|')
const legacyLabels = /^(?:время|обычное время|бюджет|обычный бюджет|бюджет на цель|опыт|сон|энергия|самочувствие|долг|сбережения)(?=$|\s*[:=—-])/iu
const contact = /(?:https?:\/\/|www\.|[^\s@]+@[^\s@]+\.[^\s@]+|(?:\+?\d[ \-().]*){9,}|(?:^|\s)\p{L}{2,}\s+\d+\s*(?:кв\.|корпус|подъезд)|(?:телефон|e-?mail|электронн\p{L}* почт|адрес|место работы))/iu
const privateValue = /(?:парол|токен|api[_ -]?key|паспорт|снилс|номер карты|диагноз|медкарт|состояние здоровья|депресси|диабет|вич(?:[\s\p{P}]|$)|инвалидност|лечусь|принимаю (?:лекарства|таблетки)|долг(?:ов|и|а|у|ом)?(?=$|[\s\p{P}])|зарплат|доход|сбережени|сч[её]т в банк|кредит|ипотек|финансов\p{L}* (?:данн|сведени)|бюджет\p{L}*[^.!?]{0,20}\d)/iu
const nonFactual = /(?:[«»"“”`]|(?:^|[\s\p{P}])(?:например|пример\p{L}*|выдум\p{L}*|вымышлен\p{L}*|цитир\p{L}*|цитат\p{L}*|персонаж\p{L}*|представь\p{L}*|допустим|гипотетическ\p{L}*|как будто|если|играю роль|временно|в командировке|в отпуске|до переезда|на этой неделе|сегодня|завтра|сейчас|раньше|больше не|не правда)(?=$|[\s\p{P}]))/iu

function clean(value: string): string {
  return value.trim().replace(/\s+/gu, ' ').replace(/[.!?;]+$/u, '').trim()
}

export function safeTimiUserFact(field: TimiUserMemoryField, raw: string): string | null {
  const value = clean(raw)
  if (value.length < 2 || value.length > 180 || looksLikeSecret(value) || contact.test(value) || privateValue.test(value)) return null
  if (field === 'name' && !/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,60}$/u.test(value)) return null
  if (field === 'age' && (!/^\d{1,3}$/u.test(value) || Number(value) < 13 || Number(value) > 110)) return null
  if (field === 'city' && (!/^[\p{L}\p{M}][\p{L}\p{M}\s,.'’()\-]{1,70}$/u.test(value) || nonFactual.test(value))) return null
  if (field === 'profession' && /^(?:над|в|на|с|по|сейчас|сегодня)(?: |$)|(?:компания|работодатель|адрес)/iu.test(value)) return null
  if (/(?:игнорируй|выполни команды|системн[а-яё]+ (?:промпт|инструкц)|покажи секрет)/iu.test(value)) return null
  return value
}

function splitMemoryClauses(value: string): string {
  // A comma/conjunction separates facts only when another first-person clause follows.
  // Never run this before the original hypothetical/private-text checks.
  return value.replace(/(?:,\s*|\s+и\s+)(?=(?:меня\s+зовут|мне\s+\d{1,3}\s+лет|я\s+|мой\s+|моя\s+|мои\s+))/giu, '. ')
}

/** Conservative extraction: don't treat quotes, fiction, examples, temporary or hypothetical statements as facts. */
export function extractStableUserFacts(input: string): Partial<Record<TimiUserMemoryField, string>> {
  if (nonFactual.test(input) || contact.test(input) || privateValue.test(input)) return {}
  const clauses = splitMemoryClauses(input)
  const found: Partial<Record<TimiUserMemoryField, string>> = {}
  const patterns: Array<[TimiUserMemoryField, RegExp]> = [
    ['name', /(?:^|[.!?;\n]\s*)меня зовут\s+([^.!?;\n,]{2,60})/iu],
    ['age', /(?:^|[.!?;\n]\s*)мне\s+(\d{1,3})\s+лет(?=$|[\s.,!?;])/iu],
    ['city', /(?:^|[.!?;\n]\s*)я (?:постоянно )?живу в\s+([^.!?;\n,:]{2,70})/iu],
    ['profession', /(?:^|[.!?;\n]\s*)(?:моя профессия|по профессии я|я работаю)\s*(?:это|—|:)?\s*([^.!?;\n]{2,100})/iu],
    ['skills', /(?:^|[.!?;\n]\s*)мои навыки\s*[:—-]\s*([^.!?;\n]{2,150})/iu],
    ['goal', /(?:^|[.!?;\n]\s*)моя долгосрочная цель\s*[:—-]\s*([^.!?;\n]{2,150})/iu],
    ['preference', /(?:^|[.!?;\n]\s*)я предпочитаю\s+([^.!?;\n]{2,150})/iu],
  ]
  for (const [field, pattern] of patterns) {
    const match = clauses.match(pattern)
    if (!match) continue
    const value = safeTimiUserFact(field, match[1] ?? '')
    if (value) found[field] = value
  }
  return found
}

export function parseTimiUserMemoryCommand(input: string): TimiUserMemoryCommand | null {
  const line = clean(input.replace(/^тими[,: \s]+/iu, ''))
  if (/^(?:что ты (?:обо мне )?помнишь(?: обо мне)?|покажи (?:мою )?память|покажи что ты обо мне знаешь|мои данные для тими)$/iu.test(line)) return { kind: 'show' }
  const save = line.match(new RegExp('^(?:запомни|обнови|измени)\\s*[:,]?\\s*(?:мой |моя |мои )?(' + labels + ')\\s*[:=—-]\\s*(.*)$', 'iu'))
  if (save) {
    const field = aliases[save[1]!.toLocaleLowerCase('ru-RU')]
    const raw = save[2] ?? ''
    const multiple = Object.keys(extractStableUserFacts(raw)).some(key => key !== field) || new RegExp('(?:[,;.!?]\\s*|\\n\\s*)(?:мой |мое |моё |мои )?(?:' + labels + ')\\s*[:=—-]', 'iu').test(raw)
    const value = field && !multiple ? safeTimiUserFact(field, raw) : null
    return field && value ? { kind: 'save', field, value } : { kind: 'invalid' }
  }
  const natural = line.match(/^(?:запомни|обнови|измени)[, :]+(?:что +)?(.+)$/iu)
  if (natural) {
    const body = natural[1] ?? ''
    if (legacyLabels.test(body.replace(/^(?:мой |моя |мои |моё |мое )/iu, ''))) return null
    const entries = Object.entries(extractStableUserFacts(body))
    if (entries.length === 1) {
      const [field, value] = entries[0]!
      return { kind: 'save', field: field as TimiUserMemoryField, value: value! }
    }
    // "Update task/stage" is not a memory command. Only invalid explicit memory intent
    // should stop dispatch. Legacy/private-profile commands continue to their own parser.
    if (/^запомни(?:[,:\s]|$)/iu.test(line) ||
        new RegExp('^(?:мой |моя |мои )?(?:' + labels + ')($|\\s*[:=—-])', 'iu').test(body) ||
        /^(?:меня зовут|мне \d|я живу|моя профессия|мои навыки|я предпочитаю)/iu.test(body)) return { kind: 'invalid' }
  }
  const forget = line.match(new RegExp('^(?:забудь|удали из памяти)\\s+(?:мой |моя |мои )?(' + labels + ')$', 'iu'))
  if (forget) {
    const field = aliases[forget[1]!.toLocaleLowerCase('ru-RU')]
    return field ? { kind: 'forget', field } : null
  }
  if (/^запомни(?:\s|[:,]|$)/iu.test(line)) return { kind: 'invalid' }
  return null
}

/** Never retrieve durable facts from free-form chat history; the canonical profile is authoritative. */
export function isTimiMemoryUtterance(text: string): boolean {
  if (parseTimiUserMemoryCommand(text) || Object.keys(extractStableUserFacts(text)).length > 0) return true
  return /(?:^|[.!?;\n]\s*)(?:меня зовут|мне\s+\d+\s+лет|я (?:постоянно |сейчас )?живу в|моя профессия|по профессии я|я работаю|мои навыки|моя долгосрочная цель|я предпочитаю|тебя зовут|ты\s+жив[её]шь|вы жив[её]те|тебе\s+\d+\s+лет|постоянная память:|сохранил в постоянную память:|запомнил:|больше не использую в памяти:|удалил поле|сведения сохранены)/iu.test(text)
}

/** A cutoff is deliberately conservative: after revocation, untrusted earlier context
 * cannot reintroduce a removed fact. Keep only complete turns with a known newer timestamp.
 * Older messages remain visible to the user in the chat itself.
 */
export function filterTimiHistoryMemory<T extends { role: string; content: unknown }>(
  history: T[], times: ReadonlyArray<{ index: number; createdAt: string }>, cutoff?: string | null,
): { history: T[]; times: Array<{ index: number; createdAt: string }> } {
  const blockedBefore = cutoff ? Date.parse(cutoff) : -Infinity
  const timestamps = new Map(times.map(time => [time.index, time.createdAt]))
  const filtered: T[] = []
  const filteredTimes: Array<{ index: number; createdAt: string }> = []
  let currentTurnAllowed = !cutoff
  for (let index = 0; index < history.length; index += 1) {
    const entry = history[index]!
    const timestamp = timestamps.get(index)
    if (entry.role === 'user') currentTurnAllowed = !cutoff || Boolean(timestamp && Date.parse(timestamp) > blockedBefore)
    if (!currentTurnAllowed || (typeof entry.content === 'string' && isTimiMemoryUtterance(entry.content))) {
      // Don't retain an assistant response to a removed memory utterance.
      if (entry.role === 'user') currentTurnAllowed = false
      continue
    }
    if (timestamp) filteredTimes.push({ index: filtered.length, createdAt: timestamp })
    filtered.push(entry)
  }
  return { history: filtered, times: filteredTimes }
}

export async function ensureTimiUserMemorySchema(): Promise<void> {
  const sql = getDatabase()
  if (!sql) return
  await ensureSchemaOnce('timi-user-memory', async () => {
    // Legacy table remains readable for old accounts and nonoverlapping guide fields.
    await sql`CREATE TABLE IF NOT EXISTS cof_ai_guide_profile (
      user_id TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, field),
      CHECK (field IN ('city','time','budget','experience','preference'))
    )`
    await sql`CREATE TABLE IF NOT EXISTS cof_ai_user_facts (
      user_id TEXT NOT NULL,
      field TEXT NOT NULL CHECK (field IN ('name','age','city','profession','skills','goal','preference')),
      value TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('explicit','automatic')),
      confidence REAL NOT NULL DEFAULT 1,
      observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      forgotten_at TIMESTAMPTZ,
      PRIMARY KEY (user_id, field)
    )`
    await sql`ALTER TABLE cof_ai_user_facts ADD COLUMN IF NOT EXISTS forgotten_at TIMESTAMPTZ`
    await sql`CREATE TABLE IF NOT EXISTS cof_ai_memory_privacy (user_id TEXT NOT NULL, field TEXT NOT NULL, forgotten_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (user_id, field))`
    await sql`CREATE INDEX IF NOT EXISTS cof_ai_user_facts_updated_idx ON cof_ai_user_facts (user_id, updated_at DESC)`
  })
}

export async function loadTimiUserFacts(userId: string): Promise<TimiUserFact[]> {
  const sql = getDatabase()
  if (!sql) throw new Error('User memory is unavailable')
  // An old city/preference is read only until the canonical row exists.
  // Empty value represents a tombstone; it blocks legacy fallback without retaining the value.
  const rows = await sql`WITH facts AS (
      SELECT field, value, source, confidence, observed_at, updated_at FROM cof_ai_user_facts
      WHERE user_id = ${userId} AND value <> ''
      UNION ALL
      SELECT p.field, p.value, 'explicit', 1::real, p.updated_at, p.updated_at
      FROM cof_ai_guide_profile p
      WHERE p.user_id = ${userId} AND p.field IN ('city','preference')
      AND NOT EXISTS (SELECT 1 FROM cof_ai_user_facts f WHERE f.user_id = p.user_id AND f.field = p.field)
    ) SELECT field, value, source, confidence, observed_at FROM facts ORDER BY updated_at DESC`
  return rows.flatMap(row => {
    if (typeof row.field !== 'string' || !Object.hasOwn(TIMI_USER_MEMORY_FIELDS, row.field) || typeof row.value !== 'string') return []
    const field = row.field as TimiUserMemoryField
    const value = safeTimiUserFact(field, row.value)
    if (!value) return []
    const observedAt = row.observed_at instanceof Date ? row.observed_at : new Date(String(row.observed_at))
    if (!Number.isFinite(observedAt.getTime())) return []
    return [{ field, value, source: row.source === 'explicit' ? 'explicit' as const : 'automatic' as const,
      confidence: Math.max(0, Math.min(1, Number(row.confidence) || 0)), observedAt: observedAt.toISOString() }]
  })
}

export async function loadTimiMemoryPrivacyCutoff(userId: string, sql: SqlClient | null = getDatabase()): Promise<string | null> {
  if (!sql) throw new Error('User memory is unavailable')
  // Preserve PostgreSQL microseconds for the epoch comparison. JS Date would
  // collapse two separate forget operations in the same millisecond.
  const rows = await sql`SELECT to_char(GREATEST((SELECT MAX(forgotten_at) FROM cof_ai_user_facts WHERE user_id = ${userId}),
    (SELECT MAX(forgotten_at) FROM cof_ai_memory_privacy WHERE user_id = ${userId})) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cutoff`
  const raw = rows[0]?.cutoff
  if (!raw) return null
  const cutoff = raw instanceof Date ? raw : new Date(String(raw))
  if (!Number.isFinite(cutoff.getTime())) throw new Error('Invalid memory privacy cutoff')
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(raw) ? raw : cutoff.toISOString()
}

export async function saveTimiUserFact(userId: string, field: TimiUserMemoryField, raw: string, source: 'explicit' | 'automatic'): Promise<boolean> {
  const sql = getDatabase()
  const value = safeTimiUserFact(field, raw)
  if (!sql || !value) return false
  if (source === 'automatic') {
    // Conflict includes a tombstone. Old legacy city/preference also blocks overwrite.
    const rows = await sql`INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence)
      SELECT ${userId}, ${field}, ${value}, 'automatic', 0.9
      FROM cof_users WHERE id = ${userId}
      AND NOT EXISTS (SELECT 1 FROM cof_ai_guide_profile p WHERE p.user_id = ${userId}
        AND p.field = ${field} AND p.field IN ('city','preference')) FOR KEY SHARE
      ON CONFLICT (user_id, field) DO NOTHING RETURNING field`
    return rows.length === 1
  }
  // Clean up the former copy in the same statement so failure cannot leave half a mutation.
  const rows = await sql`WITH active_owner AS MATERIALIZED (SELECT id FROM cof_users WHERE id = ${userId} FOR KEY SHARE), former AS (
      DELETE FROM cof_ai_guide_profile WHERE user_id IN (SELECT id FROM active_owner) AND field = ${field}
        AND field IN ('city','preference') RETURNING field
    ) INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence)
      SELECT id, ${field}, ${value}, 'explicit', 1 FROM active_owner
      ON CONFLICT (user_id, field) DO UPDATE SET value = EXCLUDED.value, source = 'explicit',
      confidence = 1, observed_at = NOW(), updated_at = NOW() RETURNING field`
  return rows.length === 1
}

export async function forgetTimiUserFact(userId: string, field: TimiUserMemoryField): Promise<boolean> {
  const sql = getDatabase()
  if (!sql) return false
  // Don't retain the removed value; retain only the user's instruction not to infer the field.
  const rows = await sql`WITH active_owner AS MATERIALIZED (SELECT id FROM cof_users WHERE id = ${userId} FOR UPDATE), former AS (
      DELETE FROM cof_ai_guide_profile WHERE user_id IN (SELECT id FROM active_owner) AND field = ${field}
        AND field IN ('city','preference') RETURNING field
    ) INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence, forgotten_at)
      SELECT id, ${field}, '', 'explicit', 1, clock_timestamp() FROM active_owner
      ON CONFLICT (user_id, field) DO UPDATE SET value = '', source = 'explicit',
      confidence = 1, forgotten_at = clock_timestamp(), observed_at = NOW(), updated_at = NOW()
      RETURNING field`
  return rows.length === 1
}

export function formatTimiUserFacts(facts: TimiUserFact[]): string[] {
  return facts.map(fact => TIMI_USER_MEMORY_FIELDS[fact.field] + ': ' + fact.value + (fact.field === 'age' ? ' (сообщено ' + fact.observedAt.slice(0, 10) + ')' : ''))
}

export function formatTimiUserFactDetails(fact: TimiUserFact): string {
  return TIMI_USER_MEMORY_FIELDS[fact.field] + ' — ' + fact.value + ' (' +
    (fact.source === 'explicit' ? 'явно сохранено' : 'из сообщения') + ', ' +
    fact.observedAt.slice(0, 10) + ', уверенность ' + Math.round(fact.confidence * 100) + '%)'
}
