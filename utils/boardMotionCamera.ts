type Box = { x: number; y: number; width: number; height: number }
type ShotOptions = { padding: number; maxZoom: number; centerX?: number; centerY?: number }

export function frameMotionShot(boxes: Box[], width: number, height: number, options: ShotOptions) {
  if (!boxes.length || width <= 0 || height <= 0) return { x: 0, y: 0, zoom: 1 }
  const left = Math.min(...boxes.map(box => box.x))
  const top = Math.min(...boxes.map(box => box.y))
  const right = Math.max(...boxes.map(box => box.x + box.width))
  const bottom = Math.max(...boxes.map(box => box.y + box.height))
  const zoom = Math.max(.18, Math.min(
    options.maxZoom,
    Math.max(1, width - 2 * options.padding) / Math.max(1, right - left),
    Math.max(1, height - 2 * options.padding) / Math.max(1, bottom - top),
  ))
  return {
    x: width * (options.centerX ?? .5) - ((left + right) / 2) * zoom,
    y: height * (options.centerY ?? .5) - ((top + bottom) / 2) * zoom,
    zoom,
  }
}
