import type { ChatMessage } from './aiProvider'
import type { TimiAction } from './aiProtocol'
import { looksLikeSecret } from './aiProtocol'
import { MAX_TIMI_PLAN_STAGES, MAX_TIMI_STAGE_TASKS, normalizeTimiPlanStages } from '../../shared/timiPlanLimits'

// Only an explicit placement instruction authorizes using a preceding draft.
export function draftPlacement(input: string): { name: string | null } | null {
  const clean = input.trim().replace(/^(?:(?:тими|да|пожалуйста|давай|ок|хорошо)[,:\s]+)*/iu, '')
  const match = /^(?:запиши|добавь|перенеси|примени|нанеси|внеси|воплоти|реализуй|размести)\s+(?:(?:этот|готовый|предыдущий|наш|тот|твой|составленный|реальный)\s+)?план\s+(?:на|в)\s+(?:(?:текущую|выбранную|активную|эту|текущей|выбранной|активной|этой)\s+)?доск[уе](?:\s+(.+?))?[.!?]*$/iu.exec(clean)
  if (!match) return null
  const name = match[1]?.trim().replace(/^[«"']|[»"']$/gu, '').trim() || null
  return { name }
}

export function requestsDraftPlacement(input: string): boolean {
  return draftPlacement(input) !== null
}

// A draft emitted by parseTimiResult has a stable text representation, followed
// by the server's placement marker. Reuse its exact text; no model rewrite.
export function draftPlanFromHistory(history: ChatMessage[]): TimiAction | null {
  const recent = history.slice(-12)
  for (let index = recent.length - 1; index >= 0; index--) {
    const turn = recent[index]!
    if (turn.role !== 'assistant' || typeof turn.content !== 'string') continue
    const marker = turn.content.search(/(?:^|\n)На доску ничего не записано: (?:активная доска не выбрана|доска доступна только для просмотра)\./u)
    const previous = recent[index - 1]
    // An explicitly requested chat-only draft has the same rendered stage
    // structure but no missing-board marker. Never infer a draft from unrelated advice.
    const chatOnly = previous?.role === 'user' && typeof previous.content === 'string' &&
      /(?:план|этап)/iu.test(previous.content) && /(?:черновик|без записи|только (?:текст|в чате)|не на доске|не записывай|не создавай)/iu.test(previous.content)
    if (marker === -1 && !chatOnly) continue
    const stages=parseRenderedTimiPlan(marker===-1?turn.content:turn.content.slice(0,marker))
    if(stages)return {kind:'createBoardPlan',payload:{stages}}
    return null
  }
  return null
}

export function parseRenderedTimiPlan(content:string) {
    const stages: Array<{ title: string; description: string; tasks: string[]; parent: number }> = []
    let current: typeof stages[number] | undefined
    for (const line of content.split('\n')) {
      const match = /^(\d{1,2})\.\s+(.+?)(?: — (.+))?$/u.exec(line.trim())
      if (match) {
        if (Number(match[1]) !== stages.length + 1 || stages.length >= MAX_TIMI_PLAN_STAGES) return null
        const title = match[2]!.trim(), description = (match[3] ?? '').trim()
        if (!title || title.length > 160 || description.length > 400 || looksLikeSecret(title) || looksLikeSecret(description)) return null
        if (stages.some(row => row.title.toLocaleLowerCase() === title.toLocaleLowerCase())) return null
        current = { title, description, tasks: [], parent: -1 }
        stages.push(current)
        continue
      }
      const task = /^•\s+(.+)$/u.exec(line.trim())?.[1]?.trim()
      const dependency = /^↳ После этапа (\d{1,2})$/u.exec(line.trim())
      if (dependency && current) {const parent=Number(dependency[1])-1;if(current.parent!==-1 || parent<0 || parent>=stages.length-1)return null;current.parent=parent;continue}
      if (task && current) {
        if (task.length > 160 || looksLikeSecret(task) || current.tasks.length >= MAX_TIMI_STAGE_TASKS || current.tasks.includes(task)) return null
        current.tasks.push(task)
      } else if (current && line.trim()) return null
    }
    const validated=normalizeTimiPlanStages(stages,looksLikeSecret)
    if(!validated)return null
    return validated

}
