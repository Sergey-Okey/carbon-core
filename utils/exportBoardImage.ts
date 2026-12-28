import type { Edge } from '@vue-flow/core'
import { h, render } from 'vue'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'
import type { Branch } from '~/types/branch.types'
import type { Task } from '~/types/task.types'
import { noteToPlain } from '~/utils/noteMarkup'

const BRANCH_W = 240
const MILESTONE_W = 220
const CARD_PAD = 12
const DETAIL_GAP = 10
const DETAIL_PAD = 12
const LINE = 16
const PACK_GAP = 28
const CANVAS_PAD = 56
const PIXEL_RATIO = 2
const MAX_CANVAS_SIDE = 8192
const MAX_CANVAS_PIXELS = 32_000_000
export const BOARD_EXPORT_TOO_LARGE = 'canvas-too-large'
const FONT = "600 14px Inter, 'Segoe UI', system-ui, sans-serif"
const FONT_META = "500 12px Inter, 'Segoe UI', system-ui, sans-serif"
const FONT_LABEL = "700 11px Inter, 'Segoe UI', system-ui, sans-serif"
const FONT_BODY = "400 12px Inter, 'Segoe UI', system-ui, sans-serif"

type PortSide = 'top' | 'right' | 'bottom' | 'left'

type ExportTask = { title: string; done: boolean }

type ExportNode = {
  id: string
  kind: 'branch' | 'milestone'
  x: number
  y: number
  w: number
  h: number
  baseH: number
  title: string
  icon: string
  color: string
  description: string
  tasks: ExportTask[]
  completedCount: number
  totalCount: number
  isCompleted: boolean
  counterLabel: string
}

type ThemeColors = {
  bg: string
  surface: string
  border: string
  text: string
  dim: string
  accent: string
  success: string
}

function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function resolveColor(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback
  const trimmed = raw.trim()
  if (trimmed.startsWith('var(')) {
    const match = trimmed.match(/var\(\s*(--[\w-]+)/)
    if (match) return cssVar(match[1], fallback)
  }
  return trimmed
}

function readTheme(): ThemeColors {
  const border = cssVar('--ui-border-color', cssVar('--border', '#2a2a2a'))
  return {
    bg: cssVar('--bg', '#121212'),
    surface: cssVar('--color-surface-1', cssVar('--surface', '#1e1e1e')),
    border,
    text: cssVar('--text', '#f0f0f0'),
    dim: cssVar('--dim', '#888888'),
    accent: cssVar('--accent', '#d6d6d6'),
    success: cssVar('--success', '#4caf7f'),
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let current = words[0]

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`
    if (ctx.measureText(next).width <= maxWidth) {
      current = next
      continue
    }
    lines.push(current)
    current = words[i]
    if (lines.length >= maxLines) break
  }

  if (lines.length < maxLines) lines.push(current)
  else if (lines.length) {
    const last = lines[lines.length - 1]
    lines[lines.length - 1] =
      ctx.measureText(`${last}…`).width <= maxWidth
        ? `${last}…`
        : `${last.slice(0, Math.max(1, last.length - 1))}…`
  }

  return lines
}

// Unlike the compact title, export details must retain every word. Break a
// single very long word into measured pieces so it cannot leave the card.
function wrapDetailText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let current = ''
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word
    if (ctx.measureText(next).width <= maxWidth) {
      current = next
      continue
    }
    if (current) { lines.push(current); current = '' }
    for (const char of word) {
      if (current && ctx.measureText(current + char).width > maxWidth) {
        lines.push(current)
        current = ''
      }
      current += char
    }
  }
  if (current) lines.push(current)
  return lines
}

function portPoint(
  node: { x: number; y: number; w: number; h: number },
  side: PortSide
): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.w / 2, y: node.y }
    case 'right':
      return { x: node.x + node.w, y: node.y + node.h / 2 }
    case 'bottom':
      return { x: node.x + node.w / 2, y: node.y + node.h }
    case 'left':
    default:
      return { x: node.x, y: node.y + node.h / 2 }
  }
}

function handleToSide(handle?: string | null): PortSide | null {
  if (!handle) return null
  if (handle.includes('top')) return 'top'
  if (handle.includes('right')) return 'right'
  if (handle.includes('bottom')) return 'bottom'
  if (handle.includes('left')) return 'left'
  return null
}

function dominantSide(dx: number, dy: number): PortSide {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

function packNodes(nodes: ExportNode[]): ExportNode[] {
  const boxes = nodes.map((node) => ({ ...node }))
  boxes.sort((a, b) => a.y - b.y || a.x - b.x)

  const overlaps = (a: ExportNode, b: ExportNode) =>
    a.x < b.x + b.w + PACK_GAP &&
    a.x + a.w + PACK_GAP > b.x &&
    a.y < b.y + b.h + PACK_GAP &&
    a.y + a.h + PACK_GAP > b.y

  const placed: ExportNode[] = []
  for (const box of boxes) {
    let moved = true
    let guard = 0
    while (moved && guard < 64) {
      moved = false
      guard += 1
      for (const other of placed) {
        if (!overlaps(box, other)) continue
        const pushDown = other.y + other.h + PACK_GAP - box.y
        const pushRight = other.x + other.w + PACK_GAP - box.x
        if (pushDown <= pushRight) box.y += Math.max(0, pushDown)
        else box.x += Math.max(0, pushRight)
        moved = true
      }
    }
    if (placed.some(other => overlaps(box, other))) throw new Error(BOARD_EXPORT_TOO_LARGE)
    placed.push(box)
  }
  return placed
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawProgressDashes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  total: number,
  completed: number,
  filled: string,
  empty: string
) {
  if (total <= 0) return
  const count = Math.min(total, 16)
  const gap = 4
  const dashW = Math.max(4, (w - gap * (count - 1)) / count)
  for (let i = 0; i < count; i++) {
    const dx = x + i * (dashW + gap)
    roundRectPath(ctx, dx, y, dashW, 3, 1)
    ctx.fillStyle = i < completed ? filled : empty
    ctx.fill()
  }
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  kind: 'branch' | 'milestone'
) {
  if (kind === 'branch') {
    roundRectPath(ctx, x, y, 8, 8, 1.5)
    ctx.fillStyle = color
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.arc(x + 4, y + 4, 4, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.globalAlpha = 0.85
  ctx.fill()
  ctx.globalAlpha = 1
}

type ExportIconCache = Map<string, Path2D[]>

function drawBoardIcon(
  ctx: CanvasRenderingContext2D,
  node: ExportNode,
  x: number,
  y: number,
  size: number,
  color: string,
  cache: ExportIconCache
) {
  const weight = boardIconWeight(node.isCompleted)
  const key = `${node.icon}:${weight}`
  let paths = cache.get(key)
  if (!paths) {
    // The existing Phosphor registry renders ordinary 256×256 filled SVG paths
    // for the regular/bold weights used by BoardNodeCard. No image loading or
    // arbitrary user-provided SVG is needed to preserve the same glyph in PNG.
    const host = document.createElement('div')
    try {
      render(h(boardIconComponent(node.icon), { size, weight, color }), host)
      paths = Array.from(host.querySelectorAll('svg path'))
        .map(element => element.getAttribute('d'))
        .filter((d): d is string => Boolean(d))
        .map(d => new Path2D(d))
      cache.set(key, paths)
    } finally {
      render(null, host)
    }
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 256, size / 256)
  ctx.fillStyle = color
  for (const path of paths) ctx.fill(path)
  ctx.restore()
}

function measureHeaderHeight(
  ctx: CanvasRenderingContext2D,
  title: string,
  width: number,
  hasProgress: boolean,
  isCompleted: boolean
): number {
  ctx.font = FONT
  const titleW = width - CARD_PAD * 2 - 28
  const titleLines = Math.max(1, wrapText(ctx, title, titleW, 2).length)
  let h = CARD_PAD
  h += 20
  h += 8
  h += titleLines * 18
  h += 8
  if (hasProgress) h += 3 + 8
  h += 16
  if (isCompleted) h += 8 + 16
  h += CARD_PAD
  return Math.max(72, h)
}

function measureDetailHeight(
  ctx: CanvasRenderingContext2D,
  description: string,
  tasks: ExportTask[],
  contentWidth: number
): number {
  let height = DETAIL_PAD * 2
  ctx.font = FONT_LABEL
  height += LINE
  ctx.font = FONT_BODY
  const descLines = description
    ? wrapDetailText(ctx, description, contentWidth)
    : ['Нет описания']
  height += descLines.length * LINE + 10

  ctx.font = FONT_LABEL
  height += LINE + 4
  ctx.font = FONT_BODY
  if (!tasks.length) {
    height += LINE
  } else {
    height += tasks.reduce((sum, task, index) =>
      sum + wrapDetailText(ctx, `${index + 1}. ${task.title}`, contentWidth).length * LINE, 0)
  }

  if (height * PIXEL_RATIO > MAX_CANVAS_SIDE) throw new Error(BOARD_EXPORT_TOO_LARGE)
  return height
}

function drawCard(ctx: CanvasRenderingContext2D, node: ExportNode, theme: ThemeColors, iconCache: ExportIconCache) {
  const radius = 14
  const marker = node.color || theme.accent

  roundRectPath(ctx, node.x, node.y, node.w, node.baseH, radius)
  ctx.fillStyle = theme.surface
  ctx.fill()

  if (node.kind === 'branch') {
    ctx.save()
    ctx.strokeStyle = marker
    ctx.lineWidth = 2
    ctx.setLineDash([5, 4])
    roundRectPath(ctx, node.x, node.y, node.w, node.baseH, radius)
    ctx.stroke()
    ctx.restore()
  } else {
    ctx.strokeStyle = theme.border
    ctx.lineWidth = 1
    roundRectPath(ctx, node.x, node.y, node.w, node.baseH, radius)
    ctx.stroke()
  }

  const contentX = node.x + CARD_PAD
  const contentW = node.w - CARD_PAD * 2
  let cy = node.y + CARD_PAD

  drawBoardIcon(ctx, node, contentX, cy, 18, node.isCompleted ? theme.success : marker, iconCache)
  drawMarker(ctx, node.x + node.w - CARD_PAD - 8, cy + 5, marker, node.kind)
  cy += 20 + 8

  ctx.fillStyle = theme.text
  ctx.font = FONT
  const titleW = contentW - 24
  for (const line of wrapText(ctx, node.title, titleW, 2)) {
    ctx.fillText(line, contentX, cy + 12)
    cy += 18
  }
  cy += 8

  if (node.totalCount > 0) {
    drawProgressDashes(
      ctx,
      contentX,
      cy,
      contentW,
      node.totalCount,
      node.completedCount,
      theme.accent,
      theme.border
    )
    cy += 3 + 8
  }

  ctx.fillStyle = theme.dim
  ctx.font = FONT_META
  ctx.fillText(node.counterLabel, contentX, cy + 11)
  cy += 16

  if (node.isCompleted) {
    cy += 8
    ctx.fillStyle = theme.success
    ctx.font = '600 12px Inter, system-ui, sans-serif'
    ctx.fillText('Выполнена', contentX, cy + 11)
  }

  const detailY = node.y + node.baseH + DETAIL_GAP
  const detailH = node.h - node.baseH - DETAIL_GAP
  if (detailH < 40) return

  roundRectPath(ctx, node.x, detailY, node.w, detailH, 12)
  ctx.fillStyle = theme.surface
  ctx.fill()
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 1
  roundRectPath(ctx, node.x, detailY, node.w, detailH, 12)
  ctx.stroke()

  const dx = node.x + DETAIL_PAD
  const dw = node.w - DETAIL_PAD * 2
  let dy = detailY + DETAIL_PAD

  ctx.fillStyle = theme.dim
  ctx.font = FONT_LABEL
  ctx.fillText('ОПИСАНИЕ', dx, dy + 10)
  dy += 18

  ctx.fillStyle = node.description ? theme.text : theme.dim
  ctx.font = FONT_BODY
  const desc = node.description || 'Нет описания'
  for (const line of wrapDetailText(ctx, desc, dw)) {
    ctx.fillText(line, dx, dy + 10)
    dy += LINE
  }

  dy += 8
  ctx.fillStyle = theme.dim
  ctx.font = FONT_LABEL
  const taskHeader =
    node.tasks.length > 0
      ? `ЗАДАЧИ  ${node.tasks.filter((t) => t.done).length}/${node.tasks.length}`
      : 'ЗАДАЧИ'
  ctx.fillText(taskHeader, dx, dy + 10)
  dy += 18

  ctx.font = FONT_BODY
  if (!node.tasks.length) {
    ctx.fillStyle = theme.dim
    ctx.fillText('Нет привязанных задач', dx, dy + 10)
    return
  }

  node.tasks.forEach((task, index) => {
    ctx.fillStyle = task.done ? theme.dim : theme.text
    const label = `${index + 1}. ${task.title}`
    for (const line of wrapDetailText(ctx, label, dw)) {
      ctx.fillText(line, dx, dy + 10)
      dy += LINE
    }
  })
}

function drawSmoothEdge(
  ctx: CanvasRenderingContext2D,
  source: ExportNode,
  target: ExportNode,
  edge: Edge,
  color: string,
  edges: Edge[],
) {
  const dx = target.x + target.w / 2 - (source.x + source.w / 2)
  const dy = target.y + target.h / 2 - (source.y + source.h / 2)
  const sourceSide =
    handleToSide(typeof edge.sourceHandle === 'string' ? edge.sourceHandle : null) ||
    dominantSide(dx, dy)
  const targetSide =
    handleToSide(typeof edge.targetHandle === 'string' ? edge.targetHandle : null) ||
    (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom')

  // Bottom handles belong to the full expanded node. Otherwise its own
  // description card would paint over the outgoing/incoming edge.
  const from = portPoint(
    { x: source.x, y: source.y, w: source.w, h: sourceSide === 'bottom' ? source.h : source.baseH },
    sourceSide
  )
  const to = portPoint(
    { x: target.x, y: target.y, w: target.w, h: targetSide === 'bottom' ? target.h : target.baseH },
    targetSide
  )
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const control = Math.min(48, Math.max(8, length * 0.36))
  const normalX = length ? -(to.y - from.y) / length : 0
  const normalY = length ? (to.x - from.x) / length : 1
  const curveOffset = edges.some(
    (candidate) => candidate.source === edge.target && candidate.target === edge.source,
  ) ? 10 : 0
  const sourceVector = vectorFromSide(sourceSide)
  const targetVector = vectorFromSide(targetSide)
  const path = `M${from.x},${from.y} C${from.x + sourceVector.x * control + normalX * curveOffset},${from.y + sourceVector.y * control + normalY * curveOffset} ${to.x + targetVector.x * control + normalX * curveOffset},${to.y + targetVector.y * control + normalY * curveOffset} ${to.x},${to.y}`

  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.35
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D(path))
  ctx.restore()
}

function vectorFromSide(side: PortSide) {
  if (side === 'left') return { x: -1, y: 0 }
  if (side === 'right') return { x: 1, y: 0 }
  if (side === 'top') return { x: 0, y: -1 }
  return { x: 0, y: 1 }
}

function tasksForIds(tasks: Task[], ids: string[]): ExportTask[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  return ids
    .map((id) => byId.get(id))
    .filter((task): task is Task => !!task)
    .map((task) => ({ title: task.title, done: !!task.done }))
}

function resolveExportIds(
  branches: Branch[],
  selectedNodeIds?: string[] | null
): Set<string> | null {
  if (!selectedNodeIds?.length) return null

  const selected = new Set(selectedNodeIds)
  const exportIds = new Set<string>()
  const selectedOnlyMilestones = [...selected].every((id) =>
    branches.some((branch) => branch.milestones.some((m) => m.id === id))
  )

  for (const branch of branches) {
    if (selected.has(branch.id)) {
      exportIds.add(branch.id)
      for (const milestone of branch.milestones) exportIds.add(milestone.id)
      continue
    }

    for (const milestone of branch.milestones) {
      if (selected.has(milestone.id)) {
        exportIds.add(milestone.id)
        if (!selectedOnlyMilestones) exportIds.add(branch.id)
      }
    }
  }

  return exportIds.size ? exportIds : null
}

function buildExportNodes(
  ctx: CanvasRenderingContext2D,
  branches: Branch[],
  tasks: Task[],
  theme: ThemeColors,
  getBranchTaskIds?: (branchId: string) => string[],
  selectedNodeIds?: string[] | null
): ExportNode[] {
  const nodes: ExportNode[] = []
  const exportIds = resolveExportIds(branches, selectedNodeIds)

  for (const branch of branches) {
    const uniqueIds = getBranchTaskIds
      ? getBranchTaskIds(branch.id)
      : [
          ...new Set([
            ...(branch.directTaskIds || []),
            ...branch.milestones.flatMap((m) => m.taskIds),
            ...branch.taskIds,
          ]),
        ]
    const branchTasks = tasksForIds(tasks, uniqueIds)
    const color = resolveColor(branch.markerColor || branch.backgroundColor, theme.accent)
    const title = branch.displayName || 'Ветка'
    const description = noteToPlain(branch.description || '')
    const completedCount = branchTasks.filter((t) => t.done).length
    const totalCount = branchTasks.length
    const isCompleted =
      branch.milestones.length > 0 && branch.milestones.every((m) => m.status === 'completed')
    const contentW = BRANCH_W - DETAIL_PAD * 2
    const baseH = measureHeaderHeight(ctx, title, BRANCH_W, totalCount > 0, isCompleted)
    const detailH = measureDetailHeight(ctx, description, branchTasks, contentW)

    if (!exportIds || exportIds.has(branch.id)) {
      nodes.push({
        id: branch.id,
        kind: 'branch',
        x: branch.position?.x ?? 100,
        y: branch.position?.y ?? 100,
        w: BRANCH_W,
        h: baseH + DETAIL_GAP + detailH,
        baseH,
        title,
        icon: branch.icon || 'help-circle',
        color,
        description,
        tasks: branchTasks,
        completedCount,
        totalCount,
        isCompleted,
        counterLabel: `${totalCount} задач`,
      })
    }

    for (const milestone of branch.milestones) {
      if (exportIds && !exportIds.has(milestone.id)) continue

      const milestoneTasks = tasksForIds(tasks, milestone.taskIds)
      const milestoneColor = resolveColor(
        milestone.markerColor ||
          milestone.backgroundColor ||
          branch.markerColor ||
          branch.backgroundColor,
        theme.accent
      )
      const mTitle = milestone.name || 'Этап'
      const mDescription = noteToPlain(milestone.description || '')
      const mCompleted = milestoneTasks.filter((t) => t.done).length
      const mTotal = milestone.taskIds.length
      const mDone = milestone.status === 'completed'
      const mContentW = MILESTONE_W - DETAIL_PAD * 2
      const mBaseH = measureHeaderHeight(ctx, mTitle, MILESTONE_W, mTotal > 0, mDone)
      const mDetailH = measureDetailHeight(ctx, mDescription, milestoneTasks, mContentW)

      nodes.push({
        id: milestone.id,
        kind: 'milestone',
        x: milestone.position?.x ?? 0,
        y: milestone.position?.y ?? 0,
        w: MILESTONE_W,
        h: mBaseH + DETAIL_GAP + mDetailH,
        baseH: mBaseH,
        title: mTitle,
        icon: milestone.icon || 'help-circle',
        color: milestoneColor,
        description: mDescription,
        tasks: milestoneTasks,
        completedCount: mCompleted,
        totalCount: mTotal,
        isCompleted: mDone,
        counterLabel: `${mCompleted} / ${mTotal} задач`,
      })
    }
  }

  return packNodes(nodes)
}

export type ExportBoardImageInput = {
  branches: Branch[]
  edges: Edge[]
  tasks: Task[]
  getBranchTaskIds?: (branchId: string) => string[]
  selectedNodeIds?: string[] | null
  filename?: string
}

export async function exportBoardImage(input: ExportBoardImageInput): Promise<void> {
  const { branches, edges, tasks, getBranchTaskIds, selectedNodeIds } = input
  if (!branches.length) throw new Error('empty')

  const theme = readTheme()
  const measureCanvas = document.createElement('canvas')
  const measureCtx = measureCanvas.getContext('2d')
  if (!measureCtx) throw new Error('canvas')

  const nodes = buildExportNodes(
    measureCtx,
    branches,
    tasks,
    theme,
    getBranchTaskIds,
    selectedNodeIds
  )
  if (!nodes.length) throw new Error('empty')

  const byId = new Map(nodes.map((node) => [node.id, node]))
  const minX = Math.min(...nodes.map((n) => n.x))
  const minY = Math.min(...nodes.map((n) => n.y))
  const maxX = Math.max(...nodes.map((n) => n.x + n.w))
  const maxY = Math.max(...nodes.map((n) => n.y + n.h))
  const width = Math.ceil(maxX - minX + CANVAS_PAD * 2)
  const height = Math.ceil(maxY - minY + CANVAS_PAD * 2)

  const pixelWidth = Math.round(width * PIXEL_RATIO)
  const pixelHeight = Math.round(height * PIXEL_RATIO)
  if (!Number.isSafeInteger(pixelWidth) || !Number.isSafeInteger(pixelHeight) ||
    pixelWidth < 1 || pixelHeight < 1 || pixelWidth > MAX_CANVAS_SIDE || pixelHeight > MAX_CANVAS_SIDE ||
    pixelWidth * pixelHeight > MAX_CANVAS_PIXELS) throw new Error(BOARD_EXPORT_TOO_LARGE)

  const canvas = document.createElement('canvas')
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  ctx.scale(PIXEL_RATIO, PIXEL_RATIO)
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, width, height)
  ctx.translate(CANVAS_PAD - minX, CANVAS_PAD - minY)

  for (const edge of edges) {
    const source = byId.get(edge.source)
    const target = byId.get(edge.target)
    if (!source || !target) continue
    drawSmoothEdge(ctx, source, target, edge, theme.dim, edges)
  }

  const iconCache: ExportIconCache = new Map()
  for (const node of nodes) {
    drawCard(ctx, node, theme, iconCache)
  }

  const dataUrl = canvas.toDataURL('image/png')
  if (!dataUrl.startsWith('data:image/png')) throw new Error(BOARD_EXPORT_TOO_LARGE)
  const link = document.createElement('a')
  link.download =
    input.filename || `carbon-board-${new Date().toISOString().slice(0, 10)}.png`
  link.href = dataUrl
  document.body.appendChild(link)
  link.click()
  link.remove()
}
