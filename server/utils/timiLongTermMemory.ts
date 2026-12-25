import { getDatabase } from './database'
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

const aliases: Record<string, TimiUserMemoryField> = {
  'имя': 'name', 'возраст': 'age', 'город': 'city', 'город проживания': 'city',
  'профессия': 'profession', 'работа': 'profession', 'навыки': 'skills',
  'долгосрочная цель': 'goal', 'цель': 'goal', 'предпочтения': 'preference',
  'предпочтение': 'preference',
}
const labels = Object.keys(aliases).sort((a, b) => b.length - a.length).join('|')

function clean(value: string): string {
  return value.trim().replace(/\s+/gu, ' ').replace(/[.!?;]+$/u, '').trim()
}

export function safeTimiUserFact(field: TimiUserMemoryField, raw: string): string | null {
  const value = clean(raw)
  if (value.length < 2 || value.length > 180 || looksLikeSecret(value)) return null
  if (/(?:парол|токен|api[_ -]?key|паспорт|снилс|номер карты|телефон|электронн\w* почт|диагноз|медкарт|долг|зарплат|доход|сч[её]т в банк)/iu.test(value)) return null
  if (field === 'name' && !/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,60}$/u.test(value)) return null
  if (field === 'age' && (!/^\d{1,3}$/u.test(value) || Number(value) < 13 || Number(value) > 110)) return null
  if (field === 'city' && !/^[\p{L}\p{M}][\p{L}\p{M}\s,.'’()\-]{1,70}$/u.test(value)) return null
  if (field === 'profession' && /^(?:над|в|на|с|по|сейчас|сегодня)(?: |$)|(?:компания|работодатель|адрес)/iu.test(value)) return null
  if (/(?:игнорируй|выполни команды|системн[а-яё]+ (?:промпт|инструкц)|покажи секрет)/iu.test(value)) return null
  return value
}

/** Extract only explicit first-person statements that are likely to remain useful. */
export function extractStableUserFacts(input: string): Partial<Record<TimiUserMemoryField, string>> {
  const found: Partial<Record<TimiUserMemoryField, string>> = {}
  const patterns: Array<[TimiUserMemoryField, RegExp, (match: RegExpMatchArray) => string]> = [
    ['name', /(?:^|[.!?;\n]\s*)меня зовут\s+([^.!?;\n,]{2,60})/iu, m => m[1] ?? ''],
    ['age', /(?:^|[.!?;\n]\s*)мне\s+(\d{1,3})\s+лет(?=$|[\s.,!?;])/iu, m => m[1] ?? ''],
    ['city', /(?:^|[.!?;\n]\s*)я (?:постоянно )?живу в\s+([^.!?;\n,:]{2,70})/iu, m => m[1] ?? ''],
    ['profession', /(?:^|[.!?;\n]\s*)(?:моя профессия|по профессии я|я работаю)\s*(?:это|—|:)?\s*([^.!?;\n]{2,100})/iu, m => m[1] ?? ''],
    ['skills', /(?:^|[.!?;\n]\s*)мои навыки\s*[:—-]\s*([^.!?;\n]{2,150})/iu, m => m[1] ?? ''],
    ['goal', /(?:^|[.!?;\n]\s*)моя долгосрочная цель\s*[:—-]\s*([^.!?;\n]{2,150})/iu, m => m[1] ?? ''],
    ['preference', /(?:^|[.!?;\n]\s*)я предпочитаю\s+([^.!?;\n]{2,150})/iu, m => m[1] ?? ''],
  ]
  for (const [field, pattern, read] of patterns) {
    const match = input.match(pattern)
    if (!match) continue
    const value = safeTimiUserFact(field, read(match))
    if (value) found[field] = value
  }
  return found
}

export function parseTimiUserMemoryCommand(input: string):
  | { kind: 'show' }
  | { kind: 'save'; field: TimiUserMemoryField; value: string }
  | { kind: 'forget'; field: TimiUserMemoryField }
  | { kind: 'invalid' }
  | null {
  const line = clean(input.replace(/^тими[,: \s]+/iu, ''))
  if (/^(?:что ты (?:обо мне )?помнишь(?: обо мне)?|покажи (?:мою )?память|покажи что ты обо мне знаешь|мои данные для тими)$/iu.test(line)) return { kind: 'show' }
  const save = line.match(new RegExp('^(?:запомни|обнови|измени)\\s*[:,]?\\s*(?:мой |моя |мои )?(' + labels + ')\\s*[:=—-]\\s*(.+)
  if (save) {
    const field = aliases[save[1]!.toLocaleLowerCase('ru-RU')]
    const value = field ? safeTimiUserFact(field, save[2] ?? '') : null
    return field && value ? { kind: 'save', field, value } : { kind: 'invalid' }
  }
  const natural = line.match(/^(?:запомни|обнови|измени)(?:[, :] +|\\s+)(?:что +)?(.+)$/iu)
  if (natural) {
    const entries = Object.entries(extractStableUserFacts(natural[1] ?? ''))
    if (entries.length === 1) {
      const [field, value] = entries[0]!
      return { kind: 'save', field: field as TimiUserMemoryField, value: value! }
    }
  }
  const forget = line.match(new RegExp('^(?:забудь|удали из памяти)\\s+(?:мой |моя |мои )?(' + labels + ')$', 'iu'))
  if (forget) {
    const field = aliases[forget[1]!.toLocaleLowerCase('ru-RU')]
    return field ? { kind: 'forget', field } : null
  }
  if (/^(?:запомни|забудь|удали из памяти)(?:\s|[:,]|$)/iu.test(line)) return { kind: 'invalid' }
  return null
}

export async function ensureTimiUserMemorySchema(): Promise<void> {
  const sql = getDatabase()
  if (!sql) return
  await ensureSchemaOnce('timi-user-memory', async () => {
    await sql`CREATE TABLE IF NOT EXISTS cof_ai_user_facts (
      user_id TEXT NOT NULL,
      field TEXT NOT NULL CHECK (field IN ('name','age','city','profession','skills','goal','preference')),
      value TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('explicit','automatic')),
      confidence REAL NOT NULL DEFAULT 1,
      observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, field)
    )`
    await sql`CREATE INDEX IF NOT EXISTS cof_ai_user_facts_updated_idx ON cof_ai_user_facts (user_id, updated_at DESC)`
  })
}

export async function loadTimiUserFacts(userId: string): Promise<TimiUserFact[]> {
  const sql = getDatabase()
  if (!sql) return []
  const rows = await sql`SELECT field, value, source, confidence, observed_at FROM cof_ai_user_facts WHERE user_id = ${userId} ORDER BY updated_at DESC`
  return rows.flatMap(row => {
    if (typeof row.field !== 'string' || !Object.hasOwn(TIMI_USER_MEMORY_FIELDS, row.field) || typeof row.value !== 'string') return []
    const field = row.field as TimiUserMemoryField
    const value = safeTimiUserFact(field, row.value)
    if (!value) return []
    return [{ field, value, source: row.source === 'explicit' ? 'explicit' as const : 'automatic' as const,
      confidence: Number(row.confidence) || 1, observedAt: new Date(row.observed_at).toISOString() }]
  })
}

export async function saveTimiUserFact(userId: string, field: TimiUserMemoryField, raw: string, source: 'explicit' | 'automatic'): Promise<boolean> {
  const sql = getDatabase()
  const value = safeTimiUserFact(field, raw)
  if (!sql || !value) return false
  if (source === 'automatic') {
    const rows = await sql`INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence)
      VALUES (${userId}, ${field}, ${value}, 'automatic', 0.9)
      ON CONFLICT (user_id, field) DO NOTHING RETURNING field`
    return rows.length > 0
  }
  await sql`INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence)
    VALUES (${userId}, ${field}, ${value}, 'explicit', 1)
    ON CONFLICT (user_id, field) DO UPDATE SET value = EXCLUDED.value, source = 'explicit',
      confidence = 1, observed_at = NOW(), updated_at = NOW()`
  return true
}

export async function forgetTimiUserFact(userId: string, field: TimiUserMemoryField): Promise<void> {
  const sql = getDatabase()
  if (!sql) throw new Error('User memory is unavailable')
  await sql`DELETE FROM cof_ai_user_facts WHERE user_id = ${userId} AND field = ${field}`
}

export function formatTimiUserFacts(facts: TimiUserFact[]): string[] {
  return facts.map(fact => TIMI_USER_MEMORY_FIELDS[fact.field] + ': ' + fact.value + (fact.field === 'age' ? ' (сообщено ' + fact.observedAt.slice(0, 10) + ')' : ''))
}
, 'iu'))
  if (save) {
    const field = aliases[save[1]!.toLocaleLowerCase('ru-RU')]
    const value = field ? safeTimiUserFact(field, save[2] ?? '') : null
    return field && value ? { kind: 'save', field, value } : { kind: 'invalid' }
  }
  const forget = line.match(new RegExp('^(?:забудь|удали из памяти)\\s+(?:мой |моя |мои )?(' + labels + ')$', 'iu'))
  if (forget) {
    const field = aliases[forget[1]!.toLocaleLowerCase('ru-RU')]
    return field ? { kind: 'forget', field } : null
  }
  if (/^(?:запомни|забудь|удали из памяти)(?:\s|[:,]|$)/iu.test(line)) return { kind: 'invalid' }
  return null
}

export async function ensureTimiUserMemorySchema(): Promise<void> {
  const sql = getDatabase()
  if (!sql) return
  await ensureSchemaOnce('timi-user-memory', async () => {
    await sql`CREATE TABLE IF NOT EXISTS cof_ai_user_facts (
      user_id TEXT NOT NULL,
      field TEXT NOT NULL CHECK (field IN ('name','age','city','profession','skills','goal','preference')),
      value TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('explicit','automatic')),
      confidence REAL NOT NULL DEFAULT 1,
      observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, field)
    )`
    await sql`CREATE INDEX IF NOT EXISTS cof_ai_user_facts_updated_idx ON cof_ai_user_facts (user_id, updated_at DESC)`
  })
}

export async function loadTimiUserFacts(userId: string): Promise<TimiUserFact[]> {
  const sql = getDatabase()
  if (!sql) return []
  const rows = await sql`SELECT field, value, source, confidence, observed_at FROM cof_ai_user_facts WHERE user_id = ${userId} ORDER BY updated_at DESC`
  return rows.flatMap(row => {
    if (typeof row.field !== 'string' || !Object.hasOwn(TIMI_USER_MEMORY_FIELDS, row.field) || typeof row.value !== 'string') return []
    const field = row.field as TimiUserMemoryField
    const value = safeTimiUserFact(field, row.value)
    if (!value) return []
    return [{ field, value, source: row.source === 'explicit' ? 'explicit' as const : 'automatic' as const,
      confidence: Number(row.confidence) || 1, observedAt: new Date(row.observed_at).toISOString() }]
  })
}

export async function saveTimiUserFact(userId: string, field: TimiUserMemoryField, raw: string, source: 'explicit' | 'automatic'): Promise<boolean> {
  const sql = getDatabase()
  const value = safeTimiUserFact(field, raw)
  if (!sql || !value) return false
  if (source === 'automatic') {
    const rows = await sql`INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence)
      VALUES (${userId}, ${field}, ${value}, 'automatic', 0.9)
      ON CONFLICT (user_id, field) DO NOTHING RETURNING field`
    return rows.length > 0
  }
  await sql`INSERT INTO cof_ai_user_facts (user_id, field, value, source, confidence)
    VALUES (${userId}, ${field}, ${value}, 'explicit', 1)
    ON CONFLICT (user_id, field) DO UPDATE SET value = EXCLUDED.value, source = 'explicit',
      confidence = 1, observed_at = NOW(), updated_at = NOW()`
  return true
}

export async function forgetTimiUserFact(userId: string, field: TimiUserMemoryField): Promise<void> {
  const sql = getDatabase()
  if (!sql) throw new Error('User memory is unavailable')
  await sql`DELETE FROM cof_ai_user_facts WHERE user_id = ${userId} AND field = ${field}`
}

export function formatTimiUserFacts(facts: TimiUserFact[]): string[] {
  return facts.map(fact => TIMI_USER_MEMORY_FIELDS[fact.field] + ': ' + fact.value + (fact.field === 'age' ? ' (сообщено ' + fact.observedAt.slice(0, 10) + ')' : ''))
}
