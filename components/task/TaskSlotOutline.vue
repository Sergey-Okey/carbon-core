<template>
  <svg
    ref="root"
    class="slot-outline"
    :width="width"
    :height="height"
    aria-hidden="true"
  >
    <rect
      :x="stroke / 2"
      :y="stroke / 2"
      :width="Math.max(0, width - stroke)"
      :height="Math.max(0, height - stroke)"
      :rx="radius"
      :ry="radius"
      fill="none"
      stroke="currentColor"
      :stroke-width="stroke"
      stroke-dasharray="7 10"
    />
  </svg>
</template>

<script setup lang="ts">
/**
 * Пунктирный контур слота. Размеры берём у родителя через ResizeObserver:
 * тогда SVG рисует линию в реальных пикселях и штрихи идут ровно по
 * скруглению, без растяжения и съездов.
 */
const props = withDefaults(
  defineProps<{
    radius?: number
    stroke?: number
  }>(),
  { radius: 23, stroke: 1.5 },
)

const root = ref<SVGSVGElement | null>(null)
const width = ref(0)
const height = ref(0)

/** Размер слота в пикселях: по нему rect рисуется без растяжения. */
function measure() {
  const slot = root.value?.parentElement
  if (!slot) return
  width.value = slot.clientWidth
  height.value = slot.clientHeight
}

// Контент карточки меняется (теги, описание, перенос строк) — следим за
// размером слота и подстраиваем контур на каждое изменение.
let observer: ResizeObserver | null = null

onMounted(() => {
  measure()
  requestAnimationFrame(measure)

  const slot = root.value?.parentElement
  if (!slot) return
  observer = new ResizeObserver(measure)
  observer.observe(slot)
  window.addEventListener('resize', measure)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  window.removeEventListener('resize', measure)
})
</script>

<style scoped lang="scss">
.slot-outline {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  // Контур лежит поверх карточки: иначе она закрывает пунктир.
  z-index: 2;
  overflow: visible;
  color: inherit;
  pointer-events: none;
}
</style>
