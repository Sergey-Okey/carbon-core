/**
 * Контракт id портов доски — единый источник правды для стора, Vue Flow узлов
 * и автолейаута. Формат: `source-{side}-{nodeId}` — одна точка подключения
 * на сторону (решение владельца: «одна сторона = одна точка»).
 *
 * Исторически на стороне было до 7 слотов (`source-{side}-s{slot}-{nodeId}`) и
 * разводка веером; она убрана. Слот 0 и есть центр стороны, поэтому формат
 * центрального id не менялся. В сохранённых и shared-досках остаются рёбра с
 * сегментом `-s{slot}-`: парсер по-прежнему распознаёт такие id (старые
 * доски резолвятся по стороне), а `centralizePortHandle` приводит их к центральному
 * формату при загрузке/нормализации — иначе edge висел бы на несуществующем
 * хенкле.
 *
 * Почему слот в старых id начинался с `s`, а не просто число: id узлов —
 * uuidv4, у которого любой сегмент может быть чисто цифровым, поэтому
 * «число = слот» сделало бы id двусмысляемым. Буква `s` даёт однозначный
 * парсер.
 */

export type HandleSide = 'top' | 'right' | 'bottom' | 'left'

export const HANDLE_SIDES: HandleSide[] = ['top', 'right', 'bottom', 'left']

const PORT_HANDLE_RE = /^source-(top|right|bottom|left)(?:-s(\d+))?-/
const PORT_HANDLE_SLOT_RE = /^source-(top|right|bottom|left)-s\d+-(.*)$/

export function portHandleId(nodeId: string, side: HandleSide): string {
  return `source-${side}-${nodeId}`
}

/**
 * Неизвестный/битый id → null: вызывающий фолбэчится на центр стороны.
 * Сегмент слота в старых id распознаётся и игнорируется — точка одна.
 */
export function parsePortHandle(handle?: string | null): { side: HandleSide } | null {
  if (!handle) return null
  const match = PORT_HANDLE_RE.exec(handle)
  if (!match) return null
  return { side: match[1] as HandleSide }
}

export function portSideFromHandle(handle?: string | null): HandleSide | null {
  return parsePortHandle(handle)?.side ?? null
}

/**
 * Legacy slot-id (`source-top-s3-<uuid>`) → центральный id той же стороны
 * (`source-top-<uuid>`); всё остальное — без изменений. Точка применения —
 * нормализация рёбер при загрузке доски: хендл со слотом больше не рендерится,
 * и неприведённый id оставил бы висячий указатель.
 */
export function centralizePortHandle(handle: string): string
export function centralizePortHandle(
  handle?: string | null
): string | null | undefined
export function centralizePortHandle(handle?: string | null): string | null | undefined {
  if (!handle) return handle
  const match = PORT_HANDLE_SLOT_RE.exec(handle)
  if (!match) return handle
  return `source-${match[1]}-${match[2]}`
}
