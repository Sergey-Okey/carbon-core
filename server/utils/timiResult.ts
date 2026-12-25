import { looksLikeSecret } from './aiProtocol'
import { MAX_TIMI_PLAN_STAGES, MAX_TIMI_PLAN_TEXT, MAX_TIMI_PLAN_JSON, normalizeTimiPlanStages } from '../../shared/timiPlanLimits'
import { TIMI_OPTION_ICON_IDS, normalizeTimiIconId } from '../../shared/timiOptionIcons'

export type ResultKind = 'plan' | 'stages' | 'options'

// Keep the schema within the shared DeepSeek / OpenAI strict subset.
// DeepSeek does not accept minLength, maxLength, minItems or maxItems.
const text = { type: 'string' }
const strings = { type: 'array', items: text }
function closed(properties: Record<string, unknown>) {
  return { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) }
}
const option = closed({ label: text, icon: { type: 'string', enum: [...TIMI_OPTION_ICON_IDS] } })
const stage = closed({
  title: text,
  description: text,
  tasks: strings,
  parent: { type: 'integer', minimum: -1, maximum: MAX_TIMI_PLAN_STAGES - 2 },
})
const writes = ['none', 'createBoardPlan', 'createMilestone']
const parameters = closed({
  message: text, question: text, options: { type: 'array', items: option },
  stages: { type: 'array', items: stage },
  search: text, write: { type: 'string', enum: writes }, name: text, branch: text,
})

export const timiResultTool = {
  type: 'function',
  function: { name: 'submit_timi_result', strict: true, parameters },
}

function isClosed(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function line(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit
}

function items(value: unknown, maxCount: number, maxSize: number): value is string[] {
  return Array.isArray(value) && value.length <= maxCount &&
    value.every(item => line(item, maxSize) && item.trim() && !looksLikeSecret(item)) &&
    new Set(value.map(item => item.trim().toLowerCase())).size === value.length
}

function parseResultOptions(value: unknown): Array<{ label: string; icon?: string }> | null {
  if (!Array.isArray(value) || value.length > 5) return null
  const options: Array<{ label: string; icon?: string }> = []
  const labels = new Set<string>()
  const icons = new Set<string>()
  for (const item of value) {
    const row = typeof item === 'string' ? { label: item } : item
    if (!row || (typeof item !== 'string' && (!isClosed(item, option.required) || typeof item.icon !== 'string'))) return null
    if (!line(row.label, 80) || !row.label.trim() || looksLikeSecret(row.label)) return null
    const key = row.label.trim().toLowerCase()
    if (labels.has(key)) return null
    labels.add(key)
    const requested = normalizeTimiIconId(row.icon)
    const icon = requested && !icons.has(requested) ? requested : undefined
    if (icon) icons.add(icon)
    options.push({ label: row.label.trim(), ...(icon ? { icon } : {}) })
  }
  return options
}

type Stage = { title: string; description: string; tasks: string[]; parent: number }

function normalizedPlanText(value: string): string {
  return value
    .trim()
    .replace(/^[-•*\s]+/u, '')
    .replace(/^\d+[.)]\s*/u, '')
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function validStages(value: unknown, requireTasks: boolean): value is Stage[] {
  if (!Array.isArray(value) || value.length > MAX_TIMI_PLAN_STAGES) return false
  const titles = new Set<string>()
  const tasks = new Set<string>()
  for (const [index, item] of value.entries()) {
    if (!isClosed(item, stage.required) || !line(item.title, 160) || !item.title.trim() ||
      looksLikeSecret(item.title) || !line(item.description, 400) || looksLikeSecret(item.description) || !items(item.tasks, 3, 160) || (requireTasks && !item.tasks.length) ||
      typeof item.parent !== 'number' || !Number.isInteger(item.parent) || item.parent < -1 || item.parent >= index) return false

    const titleKey = normalizedPlanText(item.title)
    if (!titleKey || titles.has(titleKey)) return false
    titles.add(titleKey)

    for (const task of item.tasks) {
      const taskKey = normalizedPlanText(task)
      if (!taskKey || tasks.has(taskKey)) return false
      tasks.add(taskKey)
    }
  }
  return true
}

// Never pass model-provided actions through the envelope. Derive only two
// possible proposals from validated fields; act.post still checks permissions.
export function parseTimiResult(raw: unknown, kind: ResultKind, voice: boolean, materialize = false): string | null {
  if (typeof raw !== 'string' || raw.length > MAX_TIMI_PLAN_JSON) return null
  let result: unknown
  try { result = JSON.parse(raw) } catch { return null }
  if (!isClosed(result, parameters.required)) return null
  const { message, question, stages, search, write, name, branch } = result
  const options = parseResultOptions(result.options)
  if (!line(message, 4000) || !message.trim() || !line(question, 240) || !line(search, 160) ||
    !line(name, 160) || !line(branch, 160) || !options || !validStages(stages, write === 'createBoardPlan' || (materialize && (kind === 'plan' || kind === 'stages'))) ||
    typeof write !== 'string' || !writes.includes(write)) return null

  const clarifying = !!question.trim()
  const searching = !!search.trim()
  if (options.length === 1 || (question.match(/\?/g)?.length ?? 0) > 1) return null
  if (!clarifying && !searching && (kind === 'options' ? options.length < 2 : !stages.length)) return null
  if (write !== 'none' && (clarifying || searching || !stages.length || kind === 'options')) return null
  if (write === 'createMilestone' && stages.length !== 1) return null

  if (materialize && (kind === 'plan' || kind === 'stages') && !clarifying && !searching && stages.some(stage => !stage.tasks.length)) return null
  const actions = []
  if (write === 'createBoardPlan' || (materialize && (kind === 'plan' || kind === 'stages') && !clarifying && !searching && stages.length && write === 'none')) {
    if (!normalizeTimiPlanStages(stages,looksLikeSecret)) return null
    actions.push({ kind: 'createBoardPlan', payload: { name, stages } })
  }
  if (write === 'createMilestone') {
    const { title, tasks } = stages[0]
    actions.push({ kind: write, payload: { branch, title, tasks } })
  }

  const buttons = clarifying && !voice
  const lines = [message.trim()]
  for (const [i, step] of stages.entries()) {
    lines.push(`${i + 1}. ${step.title}` + (step.description ? ' — ' + step.description : ''))
    if(step.parent>=0) lines.push('↳ После этапа '+(step.parent+1))
    for (const task of step.tasks) lines.push('• ' + task)
  }
  if (!buttons) options.forEach((option, index) => lines.push(`${index + 1}. ${option.label}`))
  const rendered = lines.join('\n')
  const planText = stages.length > 0
  if (rendered.length > (planText ? MAX_TIMI_PLAN_TEXT : 4000)) return null
  return JSON.stringify({ message: rendered, question, options: buttons ? options : [], actions, search, ...(planText ? {planText:true} : {}) })
}
