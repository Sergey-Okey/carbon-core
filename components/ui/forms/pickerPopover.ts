type FieldBounds = Pick<DOMRectReadOnly, 'left' | 'top' | 'bottom' | 'width'>
type ViewportSize = { width: number; height: number }

export function placeFieldPopover(field: FieldBounds, viewport: ViewportSize, contentHeight: number, allowAnchorOverlap = false) {
  // Numeric geometry counterparts to --popover-edge and --popover-gap.
  const edge = 12
  const gap = 8
  const width = Math.min(field.width, Math.max(0, viewport.width - edge * 2))
  const left = Math.max(edge, Math.min(field.left, viewport.width - edge - width))
  const below = Math.max(0, viewport.height - edge - field.bottom - gap)
  const above = Math.max(0, field.top - edge - gap)
  const opensAbove = below < contentHeight && above > below
  const usableHeight = Math.max(0, viewport.height - edge * 2)
  const availableSide = opensAbove ? above : below
  const canOverlap = allowAnchorOverlap && availableSide < contentHeight
  const maxHeight = Math.min(contentHeight, canOverlap ? usableHeight : availableSide)
  const top = opensAbove ? field.top - gap - maxHeight : field.bottom + gap

  return {
    left: `${left}px`,
    top: `${Math.max(edge, Math.min(top, viewport.height - edge - maxHeight))}px`,
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
  }
}

// Fixed sheets follow the visible viewport when the on-screen keyboard opens.
// CSS env() stays authoritative for actual hardware safe areas.
export function placeMobilePopover(
  viewportHeight: number,
  visible?: Pick<VisualViewport, 'height' | 'offsetTop'> | null,
  heightCap = '100dvh',
) {
  const height = Math.max(0, Math.min(viewportHeight, visible?.height ?? viewportHeight))
  const keyboardInset = Math.max(0, viewportHeight - height - (visible?.offsetTop ?? 0))
  return {
    top: 'auto',
    left: 'var(--popover-safe-left)',
    right: 'var(--popover-safe-right)',
    bottom: `max(var(--popover-safe-bottom), calc(${keyboardInset}px + var(--popover-edge)))`,
    width: 'auto',
    maxHeight: `min(${heightCap}, max(0px, calc(${height}px - var(--popover-safe-top) - var(--popover-safe-bottom))))`,
  }
}
