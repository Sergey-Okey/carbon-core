/**
 * Контракт id портов доски — единый источник правды для стора, Vue Flow узлов
 * и автолейаута. Формат: `source-{side}-{nodeId}` для центрального слота и
 * `source-{side}-s{slot}-{nodeId}` для смещённых.
 *
 * Почему слот начинается с `s`, а не просто число: id узлов — uuidv4, у которого
 * любой сегмент может быть чисто цифровым, поэтому «число = слот» сделало бы id
 * двусмысляемым. Буква `s` даёт однозначный парсер, а прежняя проверка стороны
 * (`-top-`, `-right-`, …) продолжает работать без изменений — старые сохранённые
 * и shared-доски резолвятся на центр стороны (слот 0).
 */
import type { Edge } from '@vue-flow/core'

export type HandleSide = 'top' | 'right' | 'bottom' | 'left'

export const HANDLE_SIDES: HandleSide[] = ['top', 'right', 'bottom', 'left']

/**
 * Фиксированная лестница смещений хендлов вдоль стороны (в % от стороны).
 *
 * Индекс слота привязан к константному смещению сознательно: Vue Flow снимает
 * геометрию хенда один раз в onMounted (node.handleBounds) и больше её не
 * пересчитывает, пока не изменились размеры узла. Если бы смещение зависело от
 * количества рёбер, «тот же id на том же слоте» прыгал бы — и ребро уезжало бы
 * от видимой точки.
 */
export const PORT_SLOT_OFFSETS = [0, 15, -15, 28, -28, 38, -38] as const
export const MAX_PORT_SLOTS = PORT_SLOT_OFFSETS.length

const PORT_HANDLE_RE = /^source-(top|right|bottom|left)(?:-s(\d+))?-/

export function clampPortSlot(slot: number): number {
  if (!Number.isFinite(slot) || slot <= 0) return 0
  return Math.min(Math.floor(slot), MAX_PORT_SLOTS - 1)
}

export function portHandleId(nodeId: string, side: HandleSide, slot = 0): string {
  return slot > 0 ? `source-${side}-s${slot}-${nodeId}` : `source-${side}-${nodeId}`
}

/** Неизвестный/битый id → null: вызывающий фолбэчится на центр стороны. */
export function parsePortHandle(
  handle?: string | null
): { side: HandleSide; slot: number } | null {
  if (!handle) return null
  const match = PORT_HANDLE_RE.exec(handle)
  if (!match) return null
  return { side: match[1] as HandleSide, slot: clampPortSlot(Number(match[2] ?? 0)) }
}

export function portSideFromHandle(handle?: string | null): HandleSide | null {
  return parsePortHandle(handle)?.side ?? null
}

export function portSlotFromHandle(handle?: string | null): number {
  return parsePortHandle(handle)?.slot ?? 0
}

/**
 * Сколько хендлов рендерить на стороне: всегда >= 1 (центр остаётся, чтобы
 * ручное соединение и доски без слотов работали), не больше длины лестницы.
 */
export function portSlotIndices(count?: number | null): number[] {
  const normalized = Math.max(1, Math.min(Math.floor(Number(count) || 1), MAX_PORT_SLOTS))
  return Array.from({ length: normalized }, (_, slot) => slot)
}

/** Инлайн-стиль слота: абсолютизированный % вдоль стороны, без calc-знаков. */
export function portSlotStyle(slot: number): Record<string, string> {
  const offset = PORT_SLOT_OFFSETS[clampPortSlot(slot)] ?? 0
  return { '--handle-slot-pos': `${50 + offset}%` }
}

export type PortSlotCounts = Record<HandleSide, number>

export function singleSlotCounts(): PortSlotCounts {
  return { top: 1, right: 1, bottom: 1, left: 1 }
}

/**
 * Сколько слотов заняно на каждой стороне каждого узла — по фактическим рёбрам.
 * Ветви Node-компонентов печатают ровно это число хендлов, поэтому любой id,
 * который присвоила раскладка, гарантированно существует в DOM.
 */
export function collectPortSlotCounts(
  edges: Pick<Edge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>[]
): Map<string, PortSlotCounts> {
  const counts = new Map<string, PortSlotCounts>()

  const touch = (nodeId: string, handle?: string | null) => {
    const parsed = parsePortHandle(handle)
    if (!parsed) return
    let sides = counts.get(nodeId)
    if (!sides) {
      sides = singleSlotCounts()
      counts.set(nodeId, sides)
    }
    sides[parsed.side] = Math.max(sides[parsed.side], parsed.slot + 1)
  }

  edges.forEach((edge) => {
    touch(edge.source, edge.sourceHandle)
    touch(edge.target, edge.targetHandle)
  })

  return counts
}
