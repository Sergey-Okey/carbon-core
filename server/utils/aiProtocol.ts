import { normalizeTimiInfoWidgets,type TimiInfoWidget } from '../../shared/timiNativeInfo'
import { parseContextWidget } from './timiContextWidget'
import { normalizeTimiIconId } from '../../shared/timiOptionIcons'
import { MAX_TIMI_PLAN_TEXT, MAX_TIMI_PLAN_JSON, normalizeTimiPlanStages } from '../../shared/timiPlanLimits'

export const TIMI_ACTION_KINDS = [
  'createTask',
  'completeTask',
  'archiveTask',
  'unarchiveTask',
  'restoreTask',
  'reopenTask',
  'createHabit',
  'createBranch',
  'updateBranch',
  'deleteBranch',
  'moveBranchToBoard',
  'createBoard',
  'createBoardPlan',
  'decorateBoard',
  'decorateBranch',
  'advancePlan',
  'addStageTasks',
  'linkStages',
  'createMilestone',
  'createReward',
  'createReminder',
  'updateTask',
  'updateBoard',
  'updateMilestone',
  'moveMilestone',
  'deleteTask',
  'deleteTasks',
  'deleteBoard',
  'deleteMilestone',
  'resetAnalytics',
] as const

export type TimiActionKind = (typeof TIMI_ACTION_KINDS)[number]

export interface TimiAction {
  kind: TimiActionKind
  payload: Record<string, unknown>
}

export interface TimiOption {
  label: string
  icon?: string
}

export type TimiWidgetActionKind = 'complete' | 'snooze' | 'remove'

export interface TimiWidgetItem {
  icon?: string
  label: string
  value?: string
  hint?: string
  actions?: TimiWidgetActionKind[]
}

export interface TimiWidget {
  kind: 'cards' | 'stats' | 'list'
  title?: string
  items: TimiWidgetItem[]
}

export interface TimiReply {
  liveWidget?: import('./timiContextWidget').TimiContextWidget
  message: string
  question: string | null
  options: TimiOption[]
  actions: TimiAction[]
  memory: string[]
  search: string | null
  widget: TimiWidget | null
  infoWidgets?:TimiInfoWidget[]
}

const LIMITS = {
  message: 4000,
  question: 240,
  option: 80,
  options: 5,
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
  widgetActions: 3,
  optionIcon: 24,
} as const

const TASK_TYPES = new Set(['TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR', 'HABIT'])

const BULK_KINDS = new Set<TimiActionKind>(['deleteTasks', 'resetAnalytics'])

const SECRET_PATTERN =
  /(api[_-]?key|secret|password|passwd|token|парол|секрет|токен|(?<!\p{L})(?:api[_\s-]?)?ключ(?:ами|ом|ей|ам|ах|а|у|е|и)?(?!\p{L})|пин|\bpin\b|\b\d{16}\b|sk-[a-z0-9]{10,}|-----begin)/iu

export function looksLikeSecret(value: string): boolean {
  return SECRET_PATTERN.test(value)
}

export function requestsTimiCode(input: string): boolean {
  const request = /(?:^|[\s\p{P}])(?:напиши|покажи|приведи|сгенерируй|составь|подготовь|пример|write|show|generate|example)(?=$|[\s\p{P}])/iu.test(input)
  const code = /(?:^|[\s\p{P}])(?:код[ауеом]?|скрипт\p{L}*|функци\p{L}*|программу|сниппет\p{L}*|code|script|function|snippet|python|javascript|typescript|sql|json|html|css)(?=$|[\s\p{P}])/iu.test(input)
  return request && code && !/код\s+(?:подтверждения|доступа|операции)/iu.test(input)
}

function internalTimiEnvelope(code: string): boolean {
  try {
    const value = JSON.parse(code)
    const isAction = (row: unknown) => isRecord(row) && TIMI_ACTION_KINDS.includes(row.kind as TimiActionKind) && isRecord(row.payload)
    return Array.isArray(value) ? value.some(isAction)
      : isRecord(value) && (isAction(value) || (Object.hasOwn(value, 'actions') &&
        ['message','question','options','widget','liveWidget','memory'].some(key => Object.hasOwn(value,key))))
  } catch { return false }
}

function humanizeProse(value: string) {
  return value
    .replace(/[ \t]*\((?:TASK_[A-Z]+|HABIT|[A-Z]{2,}_[A-Z]+)\)/g, '')
    .replace(/\b(?:TASK_DAY|TASK_WEEK|TASK_MONTH|TASK_YEAR|HABIT)\b/g, '')
    .replace(/(?<=\S)[ \t]{2,}(?=\S)/g, ' ')
    .replace(/[ \t]+([,.!?;:])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
}

/** Complete fenced examples remain literal only for a user-facing code request. */
export function humanizeText(value: string, requestedCode = false): string {
  const text = value.replace(/\r\n?/g, '\n')
  if (internalTimiEnvelope(text.trim())) return ''
  if (!requestedCode) return humanizeProse(text.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, ' ')).trim()
  const fence = /^[ \t]*(`{3,}|~{3,})(?:[a-z\d_+.-]+)?[ \t]*\n([\s\S]*?)^[ \t]*\1[ \t]*(?=\n|$)/gmiu
  let cursor = 0
  let out = ''
  for (const match of text.matchAll(fence)) {
    const index = match.index!
    out += humanizeProse(text.slice(cursor, index))
    if (!internalTimiEnvelope(match[2] ?? '')) out += match[0]
    cursor = index + match[0].length
  }
  const tail = text.slice(cursor)
  // A truncated fenced example is not a complete deliverable; ask the existing repair pass.
  if (/^[ \t]*(?:`{3,}|~{3,})(?:[a-z\d_+.-]+)?[ \t]*$/miu.test(tail)) return ''
  out += humanizeProse(tail)
  return out.trim()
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
      const time = str(payload.dueTime, 40)
      if (time) {
        if (!due || clean.type !== 'TASK_DAY' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
        clean.dueTime = time
      }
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
    case 'decorateBranch': {
      const branch = str(payload.branch, 160)
      const color = str(payload.color, 9)
      const icon = str(payload.icon, 40)
      if (branch) clean.branch = branch
      if (color && /^#[0-9a-fA-F]{6}$/.test(color)) clean.color = color
      if (icon) clean.icon = icon
      break
    }
    case 'decorateBoard': {
      clean.scope = 'active'
      break
    }
    case 'createBranch': {
      if (!title) return null
      clean.title = title
      break
    }
    case 'updateBranch': {
      const id = str(payload.id, 80)
      const name = str(payload.name, 160)
      if (!id || !name) return null
      clean.id = id
      clean.name = name
      break
    }
    case 'moveBranchToBoard': {
      const id = str(payload.id, 80)
      const targetBoardId = str(payload.targetBoardId, 80)
      if (!id || !targetBoardId) return null
      clean.id = id
      clean.targetBoardId = targetBoardId
      break
    }
    case 'deleteBranch': {
      const id = str(payload.id, 80)
      if (!id) return null
      clean.id = id
      break
    }
    case 'createMilestone': {
      if (!title) return null
      clean.title = title
      const branch = str(payload.branch, 160)
      if (branch) clean.branch = branch
      const tasks = Array.isArray(payload.tasks) ? [...new Set(payload.tasks.map(value => str(value, 160)).filter(Boolean))].slice(0, 8) : []
      if (tasks.length) clean.tasks = tasks
      break
    }
    case 'createReminder': {
      const text = str(payload.text, 160) || title
      const at = str(payload.at, 40)
      if (!text || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) return null
      clean.text = text
      clean.at = at.slice(0, 16)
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
      const time = str(payload.dueTime, 40)
      if (!newTitle && !TASK_TYPES.has(type) && !due && !time) return null
      if (time) {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || (type && type !== 'TASK_DAY')) return null
        clean.dueTime = time
      }
      if (id) clean.id = id
      if (byTitle) clean.title = byTitle
      if (newTitle) clean.newTitle = newTitle
      if (TASK_TYPES.has(type)) clean.type = type
      if (due) clean.dueDate = due
      break
    }
    case 'unarchiveTask': {
      const id = str(payload.id, 80)
      const type = str(payload.type, 20).toUpperCase()
      if (!id || (type && !type.startsWith('TASK_')) || (type && !TASK_TYPES.has(type))) return null
      clean.id = id
      if (type) clean.type = type
      break
    }
    case 'restoreTask':
    case 'reopenTask':
    case 'archiveTask':
    case 'deleteTask': {
      const id = str(payload.id, 80)
      if (!id) return null
      clean.id = id
      break
    }
    case 'deleteTasks': {
      if (Array.isArray(payload.exceptTypes)) {
        const types: string[] = []
        for (const item of payload.exceptTypes) {
          const type = str(item, 20).toUpperCase()
          if (!TASK_TYPES.has(type) || types.includes(type)) continue
          types.push(type)
          if (types.length >= 5) break
        }
        if (types.length) clean.exceptTypes = types
      }
      if (payload.includeArchived === true) clean.includeArchived = true
      break
    }
    case 'updateBoard': {
      const id = str(payload.id, 80)
      const name = str(payload.name, 160)
      if (!id || !name) return null
      clean.id = id
      clean.name = name
      break
    }
    case 'createBoard': {
      const name = str(payload.name, 160) || str(payload.title, 160)
      if (!name) return null
      clean.name = name
      if (payload.shared === true) clean.shared = true
      const collaborators = strArray(payload.collaborators, 5, 120)
      if (collaborators.length) clean.collaborators = collaborators
      break
    }
    case 'createBoardPlan': {
      const name = str(payload.name, 160)
      if (name && looksLikeSecret(name)) return null
      const stages = normalizeTimiPlanStages(payload.stages, looksLikeSecret)
      if (!stages) return null
      if (name) clean.name = name
      clean.stages = stages
      const horizon = str(payload.horizon, 10)
      if (['day', 'week', 'month', 'year'].includes(horizon)) clean.horizon = horizon
      break
    }
    case 'updateMilestone': {
      const id = str(payload.id, 80)
      const name = str(payload.name, 160)
      const description = str(payload.description, 400)
      const rawStatus = str(payload.status, 20)
      const status = ['pending', 'active', 'completed'].includes(rawStatus) ? rawStatus : ''
      const taskIds = Array.isArray(payload.taskIds)
        ? payload.taskIds
            .map((value) => str(value, 80))
            .filter(Boolean)
            .slice(0, 40)
        : []
      if (!id || (!name && !description && !taskIds.length && !status)) return null
      clean.id = id
      if (name) clean.name = name
      if (description) clean.description = description
      if (taskIds.length) clean.taskIds = taskIds
      if (status) clean.status = status
      break
    }
    case 'advancePlan': {
      clean.scope = 'active'
      break
    }
    case 'addStageTasks': {
      const stage = str(payload.stage, 160)
      const stageId = str(payload.id, 80)
      const tasks = Array.isArray(payload.tasks)
        ? payload.tasks
            .map((value) => str(value, 160))
            .filter(Boolean)
            .slice(0, 8)
        : []
      if ((!stage && !stageId) || !tasks.length) return null
      if (stage) clean.stage = stage
      if (stageId) clean.id = stageId
      clean.tasks = tasks
      break
    }
    case 'linkStages': {
      const from = str(payload.from, 160) || str(payload.source, 160)
      const to = str(payload.to, 160) || str(payload.target, 160)
      if (!from || !to || from === to) return null
      clean.from = from
      clean.to = to
      break
    }
    case 'moveMilestone': {
      const id = str(payload.id, 80)
      const branch = str(payload.branch, 160)
      if (!id || !branch) return null
      clean.id = id
      clean.branch = branch
      break
    }
    case 'deleteBoard': {
      const id = str(payload.id, 80)
      if (!id) return null
      clean.id = id
      break
    }
    case 'deleteMilestone': {
      const id = str(payload.id, 80)
      if (!id) return null
      clean.id = id
      break
    }
    case 'resetAnalytics': {
      const scope = str(payload.scope, 20)
      clean.scope = scope === 'all' ? 'all' : 'completion'
      break
    }
  }

  const boardId = str(payload.boardId, 80)
  if (boardId && !['createBoard', 'updateBoard', 'deleteBoard', 'createHabit'].includes(kind)) clean.boardId = boardId
  return { kind, payload: clean }
}

export function extractJson(raw: string): unknown {
  const trimmed = raw.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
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
const WIDGET_ACTION_KINDS = new Set<TimiWidgetActionKind>(['complete', 'snooze', 'remove'])
function normalizeIcon(value: unknown): string | undefined {
  return normalizeTimiIconId(value)
}

function parseOptions(value: unknown): TimiOption[] {
  if (!Array.isArray(value)) return []
  const options: TimiOption[] = []
  const usedIcons = new Set<string>()
  const usedLabels = new Set<string>()
  for (const item of value) {
    const label = typeof item === 'string'
      ? str(item, LIMITS.option)
      : isRecord(item)
        ? str(item.label, LIMITS.option)
        : ''
    const key = label.toLowerCase()
    if (!label || usedLabels.has(key)) continue
    usedLabels.add(key)
    const requested = isRecord(item) ? normalizeIcon(item.icon) : undefined
    const icon = requested && !usedIcons.has(requested) ? requested : undefined
    if (icon) usedIcons.add(icon)
    options.push({ label, ...(icon ? { icon } : {}) })
    if (options.length >= LIMITS.options) break
  }
  return options
}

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
      const icon = normalizeIcon(item.icon)
      const actions: TimiWidgetActionKind[] = []
      if (Array.isArray(item.actions)) {
        for (const action of item.actions) {
          const kind = typeof action === 'string' ? action.trim().toLowerCase() : ''
          if (!WIDGET_ACTION_KINDS.has(kind as TimiWidgetActionKind)) continue
          if (actions.includes(kind as TimiWidgetActionKind)) continue
          actions.push(kind as TimiWidgetActionKind)
          if (actions.length >= LIMITS.widgetActions) break
        }
      }
      items.push({
        ...(icon ? { icon } : {}),
        label,
        ...(str(item.value, LIMITS.widgetValue) ? { value: str(item.value, LIMITS.widgetValue) } : {}),
        ...(str(item.hint, LIMITS.widgetHint) ? { hint: str(item.hint, LIMITS.widgetHint) } : {}),
        ...(actions.length ? { actions } : {}),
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

export function normalizeReply(raw: string, requestedCode = false): TimiReply | null {
  if (typeof raw !== 'string' || raw.length > 2 * MAX_TIMI_PLAN_JSON) return null
  const parsed = extractJson(raw)
  if (!parsed || typeof parsed !== 'object') return null

  const source = parsed as Record<string, unknown>
  const longPlan = source.planText === true || Array.isArray(source.actions) && source.actions.some(action=>isRecord(action) && action.kind==='createBoardPlan')
  if(longPlan && typeof source.message==='string' && source.message.length>MAX_TIMI_PLAN_TEXT)return null
  if (requestedCode && !longPlan && typeof source.message === 'string' && source.message.length > LIMITS.message) return null
  const message = humanizeText(str(source.message, longPlan ? MAX_TIMI_PLAN_TEXT : LIMITS.message), requestedCode)
  if (!message) return null

  const question = str(source.question, LIMITS.question) || null
  const options = question ? parseOptions(source.options) : []
  const actions: TimiAction[] = []
  const seenBulk = new Set<TimiActionKind>()
  if (Array.isArray(source.actions)) {
    for (const item of source.actions) {
      const action = normalizeAction(item)
      if (!action) { if(isRecord(item) && item.kind==='createBoardPlan')return null; continue }
      if (BULK_KINDS.has(action.kind)) {
        if (seenBulk.has(action.kind)) continue
        seenBulk.add(action.kind)
      }
      actions.push(action)
      if (actions.length >= LIMITS.actions) break
    }
  }
  const memory = strArray(source.memory, LIMITS.memoryFacts, LIMITS.fact)
  const search = str(source.search, LIMITS.search) || null
  const widget = parseWidget(source.widget)

  const liveWidget = parseContextWidget(source.liveWidget)
  const infoWidgets=normalizeTimiInfoWidgets(source.infoWidgets)
  const reply: TimiReply = { message, question, options, actions, memory, search, widget, ...(infoWidgets.length?{infoWidgets}:{}), ...(liveWidget ? { liveWidget } : {}) }
  if (question && reply.actions.length) reply.actions = []
  return reply
}
