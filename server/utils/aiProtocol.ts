/**
 * Протокол ответа агента Тими и его серверная нормализация.
 *
 * Модель возвращает JSON, но доверять ему нельзя: неизвестные действия
 * отбрасываются, длины режутся, секреты в память и действия не попадают.
 * Клиент применяет только прошедшие проверку действия.
 */

export const TIMI_ACTION_KINDS = [
  'createTask',
  'completeTask',
  'createHabit',
  'createBranch',
  'createMilestone',
  'createReward',
  'updateTask',
  'deleteTask',
] as const

export type TimiActionKind = (typeof TIMI_ACTION_KINDS)[number]

export interface TimiAction {
  kind: TimiActionKind
  payload: Record<string, unknown>
}

export interface TimiWidgetItem {
  icon?: string
  label: string
  value?: string
  hint?: string
}

/** Кастомный блок ответа: агент сам решает, как показать данные. */
export interface TimiWidget {
  kind: 'cards' | 'stats' | 'list'
  title?: string
  items: TimiWidgetItem[]
}

export interface TimiReply {
  message: string
  question: string | null
  options: string[]
  actions: TimiAction[]
  memory: string[]
  /** Запрос в интернет, если модели нужны свежие данные. */
  search: string | null
  /** Кастомная вёрстка под панель: карточки, метрики или список. */
  widget: TimiWidget | null
}

const LIMITS = {
  message: 4000,
  question: 240,
  option: 80,
  options: 5,
  // План на годы может состоять из десятков этапов и задач.
  actions: 60,
  memoryFacts: 5,
  fact: 240,
  search: 160,
  widgetTitle: 120,
  widgetItems: 8,
  widgetLabel: 120,
  widgetValue: 40,
  widgetHint: 160,
  widgetIcon: 24,
} as const

const TASK_TYPES = new Set(['TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR', 'HABIT'])

/** Секреты не уходят ни в память, ни в действия — даже если модель их придумала. */
const SECRET_PATTERN =
  /(api[_-]?key|secret|password|passwd|token|парол|секрет|токен|ключ|пин|\bpin\b|\b\d{16}\b|sk-[a-z0-9]{10,}|-----begin)/i

export function looksLikeSecret(value: string): boolean {
  return SECRET_PATTERN.test(value)
}

/**
 * Модель иногда сыплет техническими пометками: «(TASK_DAY)», «HABIT», куски
 * JSON. Человеку это не нужно — оставляем только текст.
 */
export function humanizeText(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s*\((?:TASK_[A-Z]+|HABIT|[A-Z]{2,}_[A-Z]+)\)/g, '')
    .replace(/\b(?:TASK_DAY|TASK_WEEK|TASK_MONTH|TASK_YEAR|HABIT)\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim()
}

function str(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function strArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const text = str(item, maxLength)
    if (!text) continue
    if (looksLikeSecret(text)) continue
    if (out.includes(text)) continue
    out.push(text)
    if (out.length >= maxItems) break
  }
  return out
}

function num(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Действие превращается в строгий объект: лишние поля модели не проходят. */
function normalizeAction(raw: unknown): TimiAction | null {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as { kind?: unknown; payload?: unknown }
  const kind = str(source.kind, 40) as TimiActionKind
  if (!TIMI_ACTION_KINDS.includes(kind)) return null
  if (looksLikeSecret(JSON.stringify(source).slice(0, 2000))) return null

  const payload = (source.payload && typeof source.payload === 'object' ? source.payload : {}) as Record<string, unknown>
  const title = str(payload.title, 160)
  const clean: Record<string, unknown> = {}

  switch (kind) {
    case 'createTask': {
      if (!title) return null
      clean.title = title
      const type = str(payload.type, 20).toUpperCase()
      clean.type = TASK_TYPES.has(type) ? type : 'TASK_DAY'
      const due = str(payload.dueDate, 40)
      if (due) clean.dueDate = due
      // Дальние шаги плана кладём в архив: правило трёх касается активных задач.
      if (payload.archived === true) clean.archived = true
      break
    }
    case 'createHabit': {
      if (!title) return null
      clean.title = title
      const frequency = str(payload.frequency, 40)
      if (frequency) clean.frequency = frequency
      break
    }
    case 'completeTask': {
      const id = str(payload.id, 80)
      const byTitle = str(payload.title, 160)
      if (!id && !byTitle) return null
      if (id) clean.id = id
      if (byTitle) clean.title = byTitle
      break
    }
    case 'createBranch': {
      if (!title) return null
      clean.title = title
      break
    }
    case 'createMilestone': {
      if (!title) return null
      clean.title = title
      const branch = str(payload.branch, 160)
      if (branch) clean.branch = branch
      break
    }
    case 'createReward': {
      if (!title) return null
      clean.title = title
      break
    }
    case 'updateTask': {
      const id = str(payload.id, 80)
      const byTitle = str(payload.title, 160)
      const newTitle = str(payload.newTitle, 160)
      const type = str(payload.type, 20).toUpperCase()
      const due = str(payload.dueDate, 40)
      if (!id && !byTitle) return null
      if (!newTitle && !TASK_TYPES.has(type) && !due) return null
      if (id) clean.id = id
      if (byTitle) clean.title = byTitle
      if (newTitle) clean.newTitle = newTitle
      if (TASK_TYPES.has(type)) clean.type = type
      if (due) clean.dueDate = due
      break
    }
    case 'deleteTask': {
      // Удаление — только по id из рабочего пространства. Название угадывать
      // нельзя: «удали доску Продукт» иначе снесло бы задачу с тем же именем.
      const id = str(payload.id, 80)
      if (!id) return null
      clean.id = id
      break
    }
  }

  return { kind, payload: clean }
}

/** Достаёт JSON из ответа модели: чистый объект или ```json-блок. */
export function extractJson(raw: string): unknown {
  const trimmed = raw.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    // Модель может обернуть объект в markdown-блок — снимаем обёртку.
    const block = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (block?.[1]) {
      try {
        return JSON.parse(block[1].trim())
      } catch {
        return null
      }
    }
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const WIDGET_KINDS = new Set(['cards', 'stats', 'list'])
const WIDGET_ICONS = new Set([
  'sparkles', 'target', 'flame', 'clock', 'check', 'chart', 'wallet',
  'heart', 'star', 'list', 'calendar', 'zap', 'trophy', 'rocket', 'leaf',
])

/**
 * Виджет собирает только клиент и только из белого списка: строки, иконки и
 * количество пунктов ограничены, HTML не принимается.
 */
function parseWidget(value: unknown): TimiWidget | null {
  if (!isRecord(value)) return null
  const kind = typeof value.kind === 'string' ? value.kind.trim() : ''
  if (!WIDGET_KINDS.has(kind)) return null

  const title = str(value.title, LIMITS.widgetTitle) || undefined
  const items: TimiWidgetItem[] = []
  if (Array.isArray(value.items)) {
    for (const item of value.items) {
      if (!isRecord(item)) continue
      const label = str(item.label, LIMITS.widgetLabel)
      if (!label || looksLikeSecret(label)) continue
      const icon = str(item.icon, LIMITS.widgetIcon).toLowerCase()
      items.push({
        ...(icon && WIDGET_ICONS.has(icon) ? { icon } : {}),
        label,
        ...(str(item.value, LIMITS.widgetValue) ? { value: str(item.value, LIMITS.widgetValue) } : {}),
        ...(str(item.hint, LIMITS.widgetHint) ? { hint: str(item.hint, LIMITS.widgetHint) } : {}),
      })
      if (items.length >= LIMITS.widgetItems) break
    }
  }
  if (!items.length) return null
  return {
    kind: kind as TimiWidget['kind'],
    ...(title ? { title } : {}),
    items,
  }
}

export function normalizeReply(raw: string): TimiReply | null {
  const parsed = extractJson(raw)
  if (!parsed || typeof parsed !== 'object') return null

  const source = parsed as Record<string, unknown>
  const message = humanizeText(str(source.message, LIMITS.message))
  if (!message) return null

  const question = str(source.question, LIMITS.question) || null
  const options = question ? strArray(source.options, LIMITS.options, LIMITS.option) : []
  const actions: TimiAction[] = []
  let deletes = 0
  if (Array.isArray(source.actions)) {
    for (const item of source.actions) {
      const action = normalizeAction(item)
      if (!action) continue
      // Одно удаление за ответ: «удали все» не должно сносить пачку задач.
      if (action.kind === 'deleteTask') {
        if (deletes >= 1) continue
        deletes += 1
      }
      actions.push(action)
      if (actions.length >= LIMITS.actions) break
    }
  }
  const memory = strArray(source.memory, LIMITS.memoryFacts, LIMITS.fact)
  const search = str(source.search, LIMITS.search) || null
  const widget = parseWidget(source.widget)

  return { message, question, options, actions, memory, search, widget }
}
