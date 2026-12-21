type FieldBounds = Pick<DOMRectReadOnly, 'left' | 'top' | 'bottom' | 'width'>
type ViewportSize = { width: number; height: number }

export function placeFieldPopover(field: FieldBounds, viewport: ViewportSize, contentHeight: number, allowAnchorOverlap = false) {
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
