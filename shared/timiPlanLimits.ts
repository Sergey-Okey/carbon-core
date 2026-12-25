/** End-to-end limits for one atomic Timi project tree. */
export const MAX_TIMI_PLAN_STAGES = 40
export const MAX_TIMI_STAGE_TASKS = 3
export const MAX_TIMI_PLAN_TASKS = MAX_TIMI_PLAN_STAGES * MAX_TIMI_STAGE_TASKS
export const MAX_TIMI_STAGE_TITLE = 160
export const MAX_TIMI_STAGE_DESCRIPTION = 400
export const MAX_TIMI_TASK_TITLE = 160
export const MAX_TIMI_PLAN_TEXT = 48_000
export const MAX_TIMI_PLAN_JSON = 64_000

export type TimiPlanStage = { title: string; description?: string; tasks: string[]; parent?: number }
function key(value:string):string {
  return value.trim().replace(/^\d+[.)]\s*/u,'').toLocaleLowerCase('ru').replace(/ё/gu,'е')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
/** Reject the entire plan on malformed/oversized/duplicate stages or tasks.
 * Parent points to an earlier stage; absent/null/-1 means a root under the plan.
 * This never clips a plan, repairs a dependency, or changes tree topology. */
export function normalizeTimiPlanStages(value: unknown, rejectText: (text: string) => boolean = () => false): TimiPlanStage[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_TIMI_PLAN_STAGES) return null
  const titles = new Set<string>(), tasks = new Set<string>(), out: TimiPlanStage[] = []
  for (const [index, raw] of value.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const stage = raw as Record<string, unknown>
    if (typeof stage.title !== 'string' || stage.title.length > MAX_TIMI_STAGE_TITLE || rejectText(stage.title)) return null
    const title = stage.title.trim().replace(/^\d+[.)]\s*/u,'').trim()
    const titleKey = key(title)
    if (!titleKey || titles.has(titleKey)) return null
    titles.add(titleKey)
    if (stage.description !== undefined && stage.description !== null &&
        (typeof stage.description !== 'string' || stage.description.length > MAX_TIMI_STAGE_DESCRIPTION || rejectText(stage.description))) return null
    const description = typeof stage.description === 'string' ? stage.description.trim() : ''
    if (!Array.isArray(stage.tasks) || !stage.tasks.length || stage.tasks.length > MAX_TIMI_STAGE_TASKS) return null
    const stageTasks: string[] = []
    for (const item of stage.tasks) {
      if (typeof item !== 'string' || item.length > MAX_TIMI_TASK_TITLE || rejectText(item)) return null
      const task = item.trim(), taskKey = key(task)
      if (!taskKey || tasks.has(taskKey)) return null
      tasks.add(taskKey)
      stageTasks.push(task)
    }
    const root = stage.parent === undefined || stage.parent === null || stage.parent === -1
    if (!root && (typeof stage.parent !== 'number' || !Number.isInteger(stage.parent) || stage.parent < 0 || stage.parent >= index)) return null
    out.push({title, ...(description ? {description}:{}), tasks:stageTasks, ...(!root?{parent:stage.parent as number}:{})})
  }
  return out.length <= MAX_TIMI_PLAN_STAGES && tasks.size <= MAX_TIMI_PLAN_TASKS ? out : null
}

export type TimiPlanCounts = { stages?: number; tasks?: number; tasksPerStage?: number }
/** A user's explicit numeric request is a contract, not a suggestion to trim. */
export function requestedTimiPlanCounts(input:string):TimiPlanCounts {
  const count = (noun:RegExp):number|undefined => {
    const match=noun.exec(input)
    if(!match)return undefined
    const prefix=input.slice(Math.max(0,match.index-18),match.index)
    if(/(?:от\s+\d+\s+до|\d+\s*[-–—]|до|не\s+более|не\s+меньше|минимум|максимум|примерно|около|по)\s*$/iu.test(prefix))return undefined
    return Number(match[1])
  }
  const stages=count(/(?<![\d])([1-9]\d{0,2})\s+этап\p{L}*/iu)
  const perStage=/(?:по\s+)([1-9]\d{0,2})\s+задач\p{L}*(?:\s+на\s+этап)?/iu.exec(input)
  const tasks=perStage?undefined:count(/(?<![\d])([1-9]\d{0,2})\s+задач\p{L}*/iu)
  return {...(stages?{stages}:{}),...(tasks?{tasks}:{}),...(perStage?{tasksPerStage:Number(perStage[1])}:{})}
}
export function timiPlanMeetsCounts(stages:readonly TimiPlanStage[],counts:TimiPlanCounts):boolean {
  return (counts.stages===undefined||stages.length===counts.stages)&&
    (counts.tasks===undefined||stages.reduce((sum,stage)=>sum+stage.tasks.length,0)===counts.tasks)&&
    (counts.tasksPerStage===undefined||stages.every(stage=>stage.tasks.length===counts.tasksPerStage))
}
export function wantsTimiPlanTree(input:string):boolean {
  return /(?:дерев\p{L}*|древ\p{L}*|ветв\p{L}*|параллельн\p{L}*)/iu.test(input) &&
    !/(?:строго\s+последовательно|линейн\p{L}*|в\s+одну\s+цепочк)/iu.test(input)
}
export function hasTimiPlanBranching(stages:readonly TimiPlanStage[]):boolean {
  if(stages.length<2)return false
  const children=new Map<number,number>()
  let roots=0
  for(const stage of stages) {
    if(stage.parent===undefined){roots++;continue}
    children.set(stage.parent,(children.get(stage.parent)||0)+1)
  }
  const edges=stages.length-roots
  if(stages.length<8)return (stages.length===2||edges>0) && (roots>=2||[...children.values()].some(count=>count>=2))
  return edges>=Math.floor(stages.length/3) && (roots>=3||[...children.values()].filter(count=>count>=2).length>=2||[...children.values()].some(count=>count>=3))
}
