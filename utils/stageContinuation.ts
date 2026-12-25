import type { Branch, Milestone } from '~/types/branch.types'
import type { Edge } from '@vue-flow/core'

export type StageChange = {
  title: string
  previous?: string
  task: string
  includeTask: boolean
}

export type StageFrame = {
  id?: string
  x: number
  y: number
  width: number
  height: number
}

/** Keep the requested x coordinate and shift down only to avoid occupied cards. */
export function avoidStageOverlap(frame: StageFrame, occupied: StageFrame[]): StageFrame {
  const candidate = { ...frame }
  for (const other of [...occupied].sort((a, b) => a.y - b.y)) {
    if (candidate.x < other.x + other.width + 24 && candidate.x + candidate.width + 24 > other.x &&
        candidate.y < other.y + other.height + 24 && candidate.y + candidate.height + 24 > other.y) {
      candidate.y = other.y + other.height + 24
    }
  }
  return candidate
}

// Keep preview geometry separate from the graph and reuse it when committing.
export function placeContinuation(
  anchor: StageFrame, following: StageFrame[], count: number, occupied: StageFrame[],
) {
  const frames = [anchor]
  for (let index = 0; index < count; index++) {
    if (following[index]) {
      frames.push(following[index])
      continue
    }
    const source = frames[index]
    const candidate = {
      x: source.x + source.width + 80, y: source.y,
      width: anchor.width, height: Math.max(142, anchor.height),
    }
    for (const other of [...occupied, ...frames].sort((a, b) => a.y - b.y)) {
      if (candidate.x < other.x + other.width + 24 && candidate.x + candidate.width + 24 > other.x &&
          candidate.y < other.y + other.height + 24 && candidate.y + candidate.height + 24 > other.y) {
        candidate.y = other.y + other.height + 24
      }
    }
    frames.push(candidate)
  }
  return frames
}

// Only traverse the unambiguous, pending part of the selected branch.
export function continuationPath(branch: Branch, anchor: Milestone, edges: Edge[]) {
  const following: Milestone[] = []
  const edgeIds = new Set(edges.filter(edge => edge.target === anchor.id).map(edge => edge.id))
  const visited = new Set([anchor.id])
  let current = anchor
  while (following.length < 3) {
    const outgoing = edges.filter(edge => edge.source === current.id)
    if (!outgoing.length) break
    const edge = outgoing[0]
    const next = branch.milestones.find(stage => stage.id === edge.target)
    if (outgoing.length !== 1 || !next || next.status !== 'pending' || next.achieved ||
        visited.has(next.id) || edges.some(other => other.target === next.id && other.id !== edge.id)) {
      return { following, edgeIds, blocked: true }
    }
    edgeIds.add(edge.id)
    visited.add(next.id)
    following.push(next)
    current = next
  }
  return { following, edgeIds, blocked: false }
}

export function continuationItems(
  items: Array<{ label?: unknown; hint?: unknown }>,
  following: Milestone[],
  existing: string[],
  capacity: number,
): StageChange[] {
  const known = new Set(existing.map(value => value.trim().toLocaleLowerCase('ru')))
  const result: StageChange[] = []
  for (const item of items) {
    if (!item || typeof item.label !== 'string') continue
    const title = item.label.trim().slice(0, 120)
    const key = title.toLocaleLowerCase('ru')
    if (!title || known.has(key)) continue
    known.add(key)
    const task = typeof item.hint === 'string' ? item.hint.split(';')[0].trim().slice(0, 120) : ''
    const taskKey = task.toLocaleLowerCase('ru')
    const uniqueTask = task && !known.has(taskKey) ? task : ''
    if (uniqueTask) known.add(taskKey)
    const includeTask = Boolean(uniqueTask && capacity > 0)
    if (includeTask) capacity--
    result.push({ title, task: uniqueTask, includeTask, previous: following[result.length]?.name })
    if (result.length === 3) break
  }
  return result
}
