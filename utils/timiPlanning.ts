import { timiPlanTextKey } from '../shared/timiPlanLimits'
import type { Branch, Milestone } from '../types/branch.types'
import type { Task } from '../types/task.types'
import type { CalendarEvent } from '../types/calendarEvent.types'

type Link = { source: string; target: string }

// Exact ids always win. A name is a usable reference only when it is unique.
export function resolveTimiItem<T extends { id: string }>(
  items: T[], query: string, label: (item: T) => string,
) {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return undefined
  const byId = items.find(item => item.id === query)
  if (byId) return byId
  const matches = items.filter(item => label(item).trim().toLowerCase() === wanted)
  return matches.length === 1 ? matches[0] : undefined
}

const finished = (stage: Milestone) => stage.achieved || stage.status === 'completed'

/** Find an unambiguous successor. Never jump to an unrelated branch by array position. */
export function timiProgression(branches: Branch[], edges: Link[]) {
  const stages = branches.flatMap(branch => branch.milestones)
  const remaining = stages.filter(stage => !finished(stage))
  const active = remaining.filter(stage => stage.status === 'active')
  if (active.length > 1) return { reason: 'multiple' } as const
  const current = active.at(0)
  const available = remaining.filter(stage => stage !== current)
  const successors = current && edges.filter(edge => edge.source === current.id)
  const chain = current ? branches.find(branch => branch.milestones.includes(current))?.milestones || [] : []
  const candidates = successors?.length
    ? available.filter(stage => successors.some(edge => edge.target === stage.id))
    : current
      ? chain.slice(chain.indexOf(current) + 1)
          .filter(stage => !finished(stage)).slice(0, 1)
      : branches.flatMap(branch => branch.milestones.filter(stage => !finished(stage)).slice(0, 1))
  const eligible = candidates.filter(stage => !edges.some(edge =>
    edge.target === stage.id && available.some(other => other.id === edge.source)))
  if (eligible.length > 1) return { reason: 'fork' } as const
  if (remaining.length && !eligible.length && (!current || candidates.length)) {
    return { reason: 'blocked' } as const
  }
  return { current, next: eligible.at(0), left: available.length }
}

export function buildTimiPlanning(
  tasks: Task[], branches: Branch[], edges: Link[],
  events: CalendarEvent[], nowLocal: string,
) {
  const today = nowLocal.slice(0, 10)
  const stages = branches.flatMap(branch => branch.milestones)
  const stageMap = new Map(stages.map(stage => [stage.id, stage]))
  const active = new Set(stages.filter(stage => stage.status === 'active' && !finished(stage))
    .map(stage => stage.id))
  const links = new Map<string, string[]>()
  const onBoard = new Set(branches.flatMap(branch => [...branch.taskIds, ...(branch.directTaskIds || [])]))
  for (const stage of stages) {
    for (const id of stage.taskIds) {
      onBoard.add(id)
      const ids = links.get(id) || []
      ids.push(stage.id)
      links.set(id, ids)
    }
  }
  const open = tasks.filter(task => !task.done && !task.archivedAt && task.type !== 'PURCHASE')
  const ranked = open.filter(task => task.type !== 'HABIT').map(task => {
    const stageIds = links.get(task.id) || []
    const inProgress = stageIds.some(id => active.has(id))
    const due = task.targetDate || undefined
    const overdue = due && (due < today || (due === today && task.targetTime &&
      due + 'T' + task.targetTime < nowLocal))
    const priority = overdue ? 0 : due === today ? 1 : inProgress && !due ? 2 :
      due ? 3 : onBoard.has(task.id) ? 4 : 5
    return {
      priority, id: task.id, title: task.title.slice(0, 160), type: task.type, due,
      time: task.targetTime || undefined, overdue: overdue || undefined,
      onBoard: onBoard.has(task.id) || undefined, activeStage: inProgress || undefined,
      stageIds: stageIds.length ? stageIds.slice(0, 4) : undefined,
    }
  }).sort((a, b) => a.priority - b.priority ||
    (a.due || '').localeCompare(b.due || '') ||
    (a.time || '24:00').localeCompare(b.time || '24:00') ||
    Number(!!b.activeStage) - Number(!!a.activeStage))

  const agenda = events.filter(event => event.dateKey >= today)
    .map(event => ({ date: event.dateKey, time: event.time }))
    .sort((a, b) => a.date.localeCompare(b.date) ||
      (a.time || '24:00').localeCompare(b.time || '24:00'))
  const dependencies = edges.filter(edge => stageMap.has(edge.source) && stageMap.has(edge.target))
    .sort((a, b) => Number(active.has(b.source)) - Number(active.has(a.source)))
  const clashes = new Map<string, number>()
  for (const { date, time } of [...agenda, ...ranked.map(task => ({ date: task.due, time: task.time }))]) {
    if (!date || date < today || !time) continue
    const key = date + 'T' + time
    clashes.set(key, (clashes.get(key) || 0) + 1)
  }
  return {
    tasks: ranked.slice(0, 40).map(({ priority: _priority, ...task }) => task),
    habits: open.filter(task => task.type === 'HABIT').slice(0, 20)
      .map(task => ({ id: task.id, title: task.title.slice(0, 120) })),
    planning: {
      openTasks: ranked.length, overdueTasks: ranked.filter(task => task.overdue).length,
      activeStages: [...active].slice(0, 20),
      dependencies: dependencies.slice(0, 40).map(({source, target}) => [source, target]),
      events: agenda.slice(0, 30),
      conflicts: [...clashes].filter(([, count]) => count > 1).map(([time]) => time).sort().slice(0, 10),
      partial: agenda.length > 30 || ranked.length > 40 || dependencies.length > 40 ||
        stages.length > 40 || active.size > 20 || open.length - ranked.length > 20,
    },
  }
}

/** Retrying an identical/subset plan must not create another branch of the same stages. */
export function hasExistingTimiPlan(branches: readonly { milestones: readonly { name: string }[] }[], titles: readonly string[]): boolean {
  const key = (name: string) => name.replace(/^\s*\d+[.)]?\s*/, '').trim().toLowerCase().replace(/\s+/g, ' ')
  const wanted = titles.map(key).filter(Boolean)
  return wanted.length > 0 && branches.some(branch => {
    const existing = new Set(branch.milestones.map(stage => key(stage.name)))
    return wanted.every(title => existing.has(title))
  })
}

/** A continued subtree belongs to its exact anchor, not every stage in the
 * branch. A duplicate direct child means the entire new proposal conflicts;
 * otherwise a phase with the same title under another parent is independent. */
export function hasTimiChildTitleConflict(
  branches: readonly { milestones: readonly { id: string; name: string }[] }[],
  edges: readonly Link[], anchorId: string, rootTitles: readonly string[],
): boolean {
  const childIds = new Set(edges.filter(edge => edge.source === anchorId).map(edge => edge.target))
  const titleKeys = new Set(rootTitles.map(timiPlanTextKey).filter(Boolean))
  return branches.some(branch => branch.milestones.some(stage => childIds.has(stage.id) && titleKeys.has(timiPlanTextKey(stage.name))))
}
