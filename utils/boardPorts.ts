
export type HandleSide = 'top' | 'right' | 'bottom' | 'left'

export const HANDLE_SIDES: HandleSide[] = ['top', 'right', 'bottom', 'left']

const PORT_HANDLE_RE = /^source-(top|right|bottom|left)(?:-s(\d+))?-/
const PORT_HANDLE_SLOT_RE = /^source-(top|right|bottom|left)-s\d+-(.*)$/

export function portHandleId(nodeId: string, side: HandleSide): string {
  return `source-${side}-${nodeId}`
}

export function parsePortHandle(handle?: string | null): { side: HandleSide } | null {
  if (!handle) return null
  const match = PORT_HANDLE_RE.exec(handle)
  if (!match) return null
  return { side: match[1] as HandleSide }
}

export function portSideFromHandle(handle?: string | null): HandleSide | null {
  return parsePortHandle(handle)?.side ?? null
}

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
