import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { getDatabase } from './database'
import { guideReply } from './timiGuide'

export type LifeCategory = 'wellbeing' | 'finances'
export const LIFE_FIELD = {
  energy: { category: 'wellbeing', label: 'энергия' },
  sleep: { category: 'wellbeing', label: 'сон' },
  wellbeing: { category: 'wellbeing', label: 'самочувствие' },
  budget: { category: 'finances', label: 'бюджет на цель' },
  debt: { category: 'finances', label: 'долги' },
  savings: { category: 'finances', label: 'сбережения' },
} as const
export type LifeField = keyof typeof LIFE_FIELD
type LifeCommand =
  | { kind: 'consent' | 'revoke'; category: LifeCategory }
  | { kind: 'save'; field: LifeField; value: string }
  | { kind: 'forget'; field: LifeField }
  | { kind: 'show' | 'invalid' | 'help' }

const phrases: Record<string, LifeField> = {
  'энергия': 'energy', 'сон': 'sleep', 'самочувствие': 'wellbeing',
  'бюджет': 'budget', 'обычный бюджет': 'budget', 'бюджет на цель': 'budget',
  'долги': 'debt', 'сбережения': 'savings',
}
const fields = Object.keys(phrases).join('|')
const consentCategory = (label: string): LifeCategory => /финанс/iu.test(label) ? 'finances' : 'wellbeing'
const WELLBEING = /(?:энерги|сил[ыа]|самочувств|устал|сон|сплю|выспал|перегруз|восстановлен|отдых|трениров)/iu
const FINANCE = /(?:бюджет|расход|финанс|затрат|сэконом|сколько сто|долг(?:и|ов|ам|ом|а)?(?:[\s\p{P}]|$)|сбережени|стоимост|денег|деньг|накоплен|кредит)/iu
const PRIVATE_TEXT = /(?:энергия|самочувствие|психиатр|диагноз|медкарт|депресси|долги|сбережения|зарплат|доход|паспорт|снилс|номер карты|бюджет[^.]{0,20}\d|сон[^.]{0,12}\d|я сплю|парол|токен|api.key|pza_|sk-)/iu

export function containsPrivateLifeText(text: string): boolean {
  return PRIVATE_TEXT.test(text)
}

export function parseLifeCommand(input: string): LifeCommand | null {
  const value = input.trim().replace(/^тими[,\s:]+/iu, '').replace(/[.!?]+$/u, '').trim()
  if (/^(?:покажи|какие) (?:мои )?(?:личные данные|чувствительные данные|данные самочувствия|финансовые данные)(?: хранишь)?$/iu.test(value)) return { kind: 'show' }
  if (/^(?:настрой|помоги настроить) (?:личный профиль|профиль жизни)$/iu.test(value)) return { kind: 'help' }
  const consent = value.match(/^(?:я )?соглас(?:ен|на) на (?:хранение и использование|сохранение и использование) (?:данных )?(самочувствия|финансовых данных|финансов)$/iu)
  if (consent) return { kind: 'consent', category: consentCategory(consent[1]!) }
  const revoke = value.match(/^(?:отзываю согласие на|забудь все данные) (самочувствия|финансовых данных|финансов)$/iu)
  if (revoke) return { kind: 'revoke', category: consentCategory(revoke[1]!) }
  const save = value.match(new RegExp('^(?:запомни|обнови|измени)[, :]+(?:мой |мо[её] |мои )?(' + fields + ')\\s*[:=—]\\s*(.+)$', 'iu'))
  if (save) {
    const field = phrases[save[1]!.toLowerCase()]!
    const raw = save[2]!.trim()
    const clean = normalizeLifeValue(field, raw)
    return clean ? { kind: 'save', field, value: clean } : { kind: 'invalid' }
  }
  const forget = value.match(new RegExp('^(?:забудь|удали из памяти) (?:мой |мо[её] |мои )?(' + fields + ')$', 'iu'))
  if (forget) return { kind: 'forget', field: phrases[forget[1]!.toLowerCase()]! }
  if (/^(?:запомни|обнови|измени|сохрани)(?:[\s,:]|$)/iu.test(value) && containsPrivateLifeText(value)) return { kind: 'invalid' }
  return null
}

export function normalizeLifeValue(field: LifeField, raw: string): string | null {
  if (LIFE_FIELD[field].category === 'wellbeing') return /^[1-5]$/u.test(raw) ? raw : null
  const match = raw.match(/^(\d{1,9}(?:[.,]\d{1,2})?)\s*(₽|руб(?:лей|ля)?|RUB|USD|EUR|\$|€)$/iu)
  if (!match) return null
  const currency = /^(?:₽|руб|RUB)/iu.test(match[2]!) ? 'RUB' : /^(?:USD|\$)$/iu.test(match[2]!) ? 'USD' : 'EUR'
  return Number(match[1]!.replace(',', '.')).toString() + ' ' + currency
}

function key(): Buffer | null {
  const raw = (process.env.TIMI_LIFE_PROFILE_KEY || '').trim()
  return /^[a-f\d]{64}$/iu.test(raw) ? Buffer.from(raw, 'hex') : null
}

export function encryptLifeValue(secret: Buffer, userId: string, field: LifeField, value: string): string {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret, nonce)
  cipher.setAAD(Buffer.from(userId + ':' + field))
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [nonce.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.')
}

export function decryptLifeValue(secret: Buffer, userId: string, field: LifeField, encrypted: string): string {
  const parts = encrypted.split('.')
  if (parts.length !== 3) throw new Error('Invalid encrypted profile field')
  const decipher = createDecipheriv('aes-256-gcm', secret, Buffer.from(parts[0]!, 'base64url'))
  decipher.setAAD(Buffer.from(userId + ':' + field))
  decipher.setAuthTag(Buffer.from(parts[1]!, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(parts[2]!, 'base64url')), decipher.final()]).toString('utf8')
}

const HELP = 'Личные данные сохраняются только после твоего отдельного согласия. Самочувствие: «Согласен на хранение и использование данных самочувствия», затем «Запомни: энергия — 4» (1–5). Финансы: «Согласен на хранение и использование финансовых данных», затем «Запомни: бюджет на цель — 50000 ₽». Можно удалить отдельное поле или отозвать согласие командой «Отзываю согласие на финансы» / «Отзываю согласие на самочувствие». Эти данные используются только для связанной с ними просьбы. Внешняя модель получает лишь необходимые для ответа поля; профиль хранится в зашифрованном виде на сервере COF.'

export async function handleLifeCommand(userId: string, command: LifeCommand) {
  if (command.kind === 'help' || command.kind === 'invalid') return guideReply(HELP)
  const sql = getDatabase()
  if (!sql) return guideReply('Личный профиль сейчас недоступен. Ничего не сохранил.')
  if (command.kind === 'revoke') {
    await sql`DELETE FROM cof_ai_life_consent WHERE user_id = ${userId} AND category = ${command.category}`
    if (command.category === 'finances') await sql`DELETE FROM cof_ai_guide_profile WHERE user_id = ${userId} AND field = 'budget'`
    return guideReply('Согласие отозвано. Сохранённые поля этой категории удалены.')
  }
  if (command.kind === 'forget') {
    await sql`DELETE FROM cof_ai_life_private WHERE user_id = ${userId} AND field = ${command.field}`
    if (command.field === 'budget') await sql`DELETE FROM cof_ai_guide_profile WHERE user_id = ${userId} AND field = 'budget'`
    return guideReply('Удалил поле из личного профиля.')
  }
  const secret = key()
  if (!secret) return guideReply('Защищённое хранилище личного профиля пока не настроено. Ничего не сохранил.')
  if (command.kind === 'consent') {
    const rows = await sql`WITH active_owner AS MATERIALIZED (SELECT id FROM cof_users WHERE id = ${userId} FOR KEY SHARE),
      inserted AS (INSERT INTO cof_ai_life_consent (user_id, category) SELECT id, ${command.category} FROM active_owner ON CONFLICT DO NOTHING RETURNING user_id)
      SELECT id FROM active_owner`
    if (!rows.length) return guideReply('Аккаунт недоступен. Ничего не сохранил.')
    return guideReply('Согласие сохранено. Теперь можешь явно добавить нужное поле. Я не буду собирать эти сведения автоматически.')
  }
  if (command.kind === 'save') {
    const category = LIFE_FIELD[command.field].category
    const encrypted = encryptLifeValue(secret, userId, command.field, command.value)
    const result = await sql`
      WITH active_owner AS MATERIALIZED (SELECT id FROM cof_users WHERE id = ${userId} FOR KEY SHARE)
      INSERT INTO cof_ai_life_private (user_id, category, field, ciphertext)
      SELECT c.user_id, c.category, ${command.field}, ${encrypted} FROM active_owner
      JOIN cof_ai_life_consent c ON c.user_id = active_owner.id
      WHERE c.category = ${category}
      ON CONFLICT (user_id, field) DO UPDATE SET ciphertext = EXCLUDED.ciphertext, updated_at = NOW()
      RETURNING field
    `
    if (!result.length) return guideReply('Сначала нужно отдельное согласие на хранение и использование этой категории. ' + HELP)
    if (command.field === 'budget') await sql`DELETE FROM cof_ai_guide_profile WHERE user_id = ${userId} AND field = 'budget'`
    return guideReply('Поле сохранено в защищённом личном профиле.')
  }
  const rows = await sql`SELECT field FROM cof_ai_life_private WHERE user_id = ${userId}`
  const labels = rows.flatMap(row => typeof row.field === 'string' && Object.hasOwn(LIFE_FIELD, row.field) ? [LIFE_FIELD[row.field as LifeField].label] : [])
  return guideReply(labels.length ? 'В личном профиле сохранены поля: ' + labels.join(', ') + '. Значения не повторяю без необходимости. ' + HELP : 'Чувствительные поля не сохранены. ' + HELP)
}

export async function readLifeBrief(userId: string, query: string): Promise<string[]> {
  const sql = getDatabase()
  const secret = key()
  if (!sql || !secret) return []
  const wellbeing = WELLBEING.test(query)
  const finances = FINANCE.test(query)
  if (!wellbeing && !finances) return []
  const rows = await sql`
    SELECT p.field, p.ciphertext FROM cof_ai_life_private p
    JOIN cof_ai_life_consent c ON c.user_id = p.user_id AND c.category = p.category
    WHERE p.user_id = ${userId}
      AND ((${wellbeing} AND p.category = 'wellbeing' AND p.updated_at > NOW() - INTERVAL '24 hours')
        OR (${finances} AND p.category = 'finances'))
  `
  return rows.flatMap(row => {
    if (typeof row.field !== 'string' || !Object.hasOwn(LIFE_FIELD, row.field) || typeof row.ciphertext !== 'string') return []
    const field = row.field as LifeField
    if (LIFE_FIELD[field].category === 'wellbeing' && !wellbeing || LIFE_FIELD[field].category === 'finances' && !finances) return []
    if (field === 'budget' && !/(?:бюджет|расход|затрат|стоимост|сколько сто|денег|деньг|сэконом)/iu.test(query)) return []
    if (field === 'debt' && !/(?:долг(?:и|ов|ам|ом|а)?(?:[\s\p{P}]|$)|кредит|погашен)/iu.test(query)) return []
    if (field === 'savings' && !/(?:сбережен|накоплен|накопить)/iu.test(query)) return []
    try {
      const value = decryptLifeValue(secret, userId, field, row.ciphertext)
      return [LIFE_FIELD[field].label + ': ' + value + (LIFE_FIELD[field].category === 'wellbeing' ? '/5 (самооценка)' : '')]
    } catch { return [] }
  })
}
