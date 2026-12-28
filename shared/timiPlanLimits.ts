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
export function timiPlanTextKey(value:string):string {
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
    const titleKey = timiPlanTextKey(title)
    if (!titleKey || titles.has(titleKey)) return null
    titles.add(titleKey)
    if (stage.description !== undefined && stage.description !== null &&
        (typeof stage.description !== 'string' || stage.description.length > MAX_TIMI_STAGE_DESCRIPTION || rejectText(stage.description))) return null
    const description = typeof stage.description === 'string' ? stage.description.trim() : ''
    if (!Array.isArray(stage.tasks) || !stage.tasks.length || stage.tasks.length > MAX_TIMI_STAGE_TASKS) return null
    const stageTasks: string[] = []
    for (const item of stage.tasks) {
      if (typeof item !== 'string' || item.length > MAX_TIMI_TASK_TITLE || rejectText(item)) return null
      const task = item.trim(), taskKey = timiPlanTextKey(task)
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

export type TimiPlanCounts = {
  stages?: number; tasks?: number; tasksPerStage?: number
  minStages?: number; maxStages?: number; minTasks?: number; maxTasks?: number
}
type CountBounds = { exact?: number; min?: number; max?: number }

/** A user's explicit numeric request is a contract, not a suggestion to trim.
 * Approximate quantities remain recommendations; an explicit range or lower
 * bound still has a minimum that cannot be silently ignored. */
export function requestedTimiPlanCounts(input:string):TimiPlanCounts {
  const numberOf = (value:string) => Math.min(Number(value), Number.MAX_SAFE_INTEGER)
  const count = (noun:string, source=input):CountBounds => {
    const match = new RegExp(String.raw`(?<![\d])([0-9]+)(?:\s*(?:[-–—]|до)\s*([0-9]+))?\s*(\+|и\s+(?:более|больше|выше))?\s*${noun}`, 'iu').exec(source)
    if (!match) return {}
    const prefix = source.slice(Math.max(0,match.index-28),match.index)
    if (/(?:примерно|около|приблизительно|ориентировочно|по)\s*$/iu.test(prefix)) return {}
    const first = numberOf(match[1]!)
    if (match[2]) return { min:first, max:numberOf(match[2]) }
    if (match[3] || /(?:не\s+(?:меньше|менее)|минимум|как\s+минимум|хотя\s+бы|от)\s*$/iu.test(prefix)) return { min:first }
    if (/(?:не\s+(?:более|больше)|максимум|до)\s*$/iu.test(prefix)) return { max:first }
    // Strict inequalities are distinct from inclusive bounds.
    if (/(?:более|больше)\s*$/iu.test(prefix)) return { min:first+1 }
    if (/(?:менее|меньше)\s*$/iu.test(prefix)) return { max:first-1 }
    return { exact:first }
  }
  const stages = count('этап\\p{L}*')
  const perStage = /(?:по\s+)([0-9]+)\s+задач\p{L}*(?:\s+на\s+этап)?/iu.exec(input)
  // The per-stage requirement does not erase a separately stated total.
  const totalTaskText = perStage ? input.slice(0,perStage.index) + ' ' + input.slice(perStage.index + perStage[0].length) : input
  const tasks = count('задач\\p{L}*', totalTaskText)
  return {
    ...(stages.exact !== undefined ? { stages:stages.exact } : {}),
    ...(stages.min !== undefined ? { minStages:stages.min } : {}),
    ...(stages.max !== undefined ? { maxStages:stages.max } : {}),
    ...(tasks.exact !== undefined ? { tasks:tasks.exact } : {}),
    ...(tasks.min !== undefined ? { minTasks:tasks.min } : {}),
    ...(tasks.max !== undefined ? { maxTasks:tasks.max } : {}),
    ...(perStage ? { tasksPerStage:numberOf(perStage[1]!) } : {}),
  }
}
function countInBounds(value:number, exact:number|undefined, min:number|undefined, max:number|undefined):boolean {
  return (exact===undefined || value===exact) && (min===undefined || value>=min) && (max===undefined || value<=max)
}
export function timiPlanMeetsCounts(stages:readonly TimiPlanStage[],counts:TimiPlanCounts):boolean {
  return countInBounds(stages.length, counts.stages, counts.minStages, counts.maxStages) &&
    countInBounds(stages.reduce((sum,stage)=>sum+stage.tasks.length,0), counts.tasks, counts.minTasks, counts.maxTasks) &&
    (counts.tasksPerStage===undefined||stages.every(stage=>stage.tasks.length===counts.tasksPerStage))
}
/** An atomic plan has at least one task per stage. Check feasibility against
 * existing hard resource limits, without materializing the plan or calling AI. */
export function timiPlanCountsPossible(counts:TimiPlanCounts):boolean {
  const perStage=counts.tasksPerStage
  if(perStage!==undefined && (!Number.isInteger(perStage)||perStage<1||perStage>MAX_TIMI_STAGE_TASKS))return false
  for(let stages=1;stages<=MAX_TIMI_PLAN_STAGES;stages++) {
    if(!countInBounds(stages,counts.stages,counts.minStages,counts.maxStages))continue
    const minTasks=stages*(perStage??1), maxTasks=Math.min(MAX_TIMI_PLAN_TASKS,stages*(perStage??MAX_TIMI_STAGE_TASKS))
    for(let tasks=minTasks;tasks<=maxTasks;tasks++) {
      if(countInBounds(tasks,counts.tasks,counts.minTasks,counts.maxTasks))return true
    }
  }
  return false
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
