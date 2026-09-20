import { onUnmounted, ref, watch, type Ref } from 'vue'

/**
 * Lightweight count-up for KPI numbers. No extra lib.
 */
export function useCountUp(
  source: Ref<number>,
  options: { durationMs?: number; decimals?: number } = {}
) {
  const durationMs = options.durationMs ?? 420
  const decimals = options.decimals ?? 0
  const display = ref(0)
  let frame = 0
  let startTs = 0
  let from = 0
  let to = 0

  function tick(now: number) {
    if (!startTs) startTs = now
    const t = Math.min(1, (now - startTs) / durationMs)
    const eased = 1 - (1 - t) ** 3
    const value = from + (to - from) * eased
    display.value = decimals > 0 ? Number(value.toFixed(decimals)) : Math.round(value)
    if (t < 1) frame = requestAnimationFrame(tick)
  }

  function run(next: number) {
    cancelAnimationFrame(frame)
    from = display.value
    to = next
    startTs = 0
    frame = requestAnimationFrame(tick)
  }

  watch(
    source,
    (value) => run(Number(value) || 0),
    { immediate: true }
  )

  onUnmounted(() => cancelAnimationFrame(frame))

  return display
}
