export const TIMI_AVATAR_OPTIONS = [
  { value: 'sphere', label: 'Сфера' },
  { value: 'orbit', label: 'Орбита' },
  { value: 'spark', label: 'Искра' },
] as const

export type TimiAvatarStyle = (typeof TIMI_AVATAR_OPTIONS)[number]['value']

export const DEFAULT_TIMI_AVATAR: TimiAvatarStyle = 'sphere'

type Dot = readonly [x: number, y: number, radius: number, opacity?: number]

export function makeTimiSphere(total = 60): readonly Dot[] {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const rounded = (n: number) => Math.round(n * 100) / 100
  return Array.from({ length: total }, (_, index) => {
    const y = 1 - (2 * (index + 0.5)) / total
    const ring = Math.sqrt(1 - y * y)
    const angle = index * goldenAngle
    const x = Math.cos(angle) * ring
    const z = Math.sin(angle) * ring
    const foreground = (z + 1) / 2
    const highlight = Math.max(0, (-x + y + z) / Math.sqrt(3))
    const texture = (index * 17 % 13) / 12
    const dot: Dot = [rounded(24 + x * 20.25), rounded(24 - y * 20.25),
      rounded(0.52 + foreground * 0.85 + texture * 0.24),
      rounded(0.32 + foreground * 0.43 + highlight * 0.23)]
    return { z, dot }
  }).sort((a, b) => a.z - b.z).map(({ dot }) => dot)
}

export const TIMI_COMPACT_SPHERE_DOTS = makeTimiSphere(27)

export const TIMI_AVATAR_DOTS: Record<TimiAvatarStyle, readonly Dot[]> = {
  sphere: makeTimiSphere(),
  orbit: [
    [24, 9.5, 2.4], [14, 14, 2.2, 0.63], [34, 14, 2.5, 0.87],
    [9.5, 24, 2.3, 0.74], [38.5, 24, 2.3, 0.74],
    [14, 34, 2.5, 0.87], [24, 38.5, 2.4], [34, 34, 2.2, 0.63],
    [19, 26, 2], [24, 24, 3], [29, 22, 2],
  ],
  spark: [
    [24, 24, 5.2], [24, 14, 3], [24, 7.5, 1.65, 0.68],
    [34, 24, 3], [40.5, 24, 1.65, 0.68], [24, 34, 3], [24, 40.5, 1.65, 0.68],
    [14, 24, 3], [7.5, 24, 1.65, 0.68],
    [14, 14, 1.65, 0.72], [34, 14, 1.65, 0.72], [14, 34, 1.65, 0.72], [34, 34, 1.65, 0.72],
  ],
}

export function normalizeTimiAvatar(value: unknown): TimiAvatarStyle {
  return TIMI_AVATAR_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_TIMI_AVATAR
}

export function timiDriftPoint(dot: Dot, index: number, phase: 1 | 2): readonly [number, number] {
  const [x, y, size] = dot
  const angle = x === 24 && y === 24 ? index * 2.4 : Math.atan2(y - 24, x - 24)
  const range = phase === 1
    ? (index % 5 === 0 ? 10 + (index * 3 % 9) : 17 + (index * 5 % 9))
    : 8 + (index * 7 % 15)
  const radius = Math.min(range, 27 - size)
  const angleShift = (phase === 1 ? 0.8 : 1.65) * (index % 2 === 0 ? 1 : -1)
  return [24 + radius * Math.cos(angle + angleShift), 24 + radius * Math.sin(angle + angleShift)]
}
