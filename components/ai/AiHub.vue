<template>
  <section
    ref="sectionRef"
    class="ai-hub"
    :style="sectionStyle"
    aria-label="Агент"
  >
    <AgentSurface variant="section" />
  </section>
</template>

<script setup lang="ts">
// Мобильная секция общения с агентом. AiHub больше не «хаб»: это обёртка,
// внутри — та же поверхность, что у десктопной панели, но в потоке доски.
const sectionRef = ref<HTMLElement | null>(null)
const sectionHeight = ref(0)
let syncFrame = 0

// Высота — от visualViewport, а не от dvh: на iOS клавиатура уменьшает visual
// viewport, и секция обязана сесть над ней, а не уехать под клавиатуру.
function syncSectionHeight() {
  const el = sectionRef.value
  if (!el || !import.meta.client) return
  const viewport = window.visualViewport
  const height = viewport?.height ?? window.innerHeight
  const offsetTop = viewport?.offsetTop ?? 0
  const top = el.getBoundingClientRect().top
  const available = Math.max(0, Math.round(height - Math.max(0, top - offsetTop)))
  if (available && available !== sectionHeight.value) sectionHeight.value = available
}

function scheduleSectionSync() {
  if (!import.meta.client || syncFrame) return
  syncFrame = window.requestAnimationFrame(() => {
    syncFrame = 0
    syncSectionHeight()
  })
}

const sectionStyle = computed(() =>
  sectionHeight.value ? { '--agent-section-height': `${sectionHeight.value}px` } : {}
)

const viewport = ref<VisualViewport | null>(null)

onMounted(() => {
  viewport.value = window.visualViewport
  viewport.value?.addEventListener('resize', scheduleSectionSync)
  viewport.value?.addEventListener('scroll', scheduleSectionSync)
  window.addEventListener('resize', scheduleSectionSync)
  nextTick(scheduleSectionSync)
})

onBeforeUnmount(() => {
  if (syncFrame) {
    window.cancelAnimationFrame(syncFrame)
    syncFrame = 0
  }
  viewport.value?.removeEventListener('resize', scheduleSectionSync)
  viewport.value?.removeEventListener('scroll', scheduleSectionSync)
  window.removeEventListener('resize', scheduleSectionSync)
})
</script>

<style scoped lang="scss">
.ai-hub {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  inline-size: 100%;
  block-size: var(--agent-section-height, 100%);
  min-inline-size: 0;
  min-block-size: 0;
  overflow: hidden;
  // Секция — самостоятельный экран, а не просвечивающая доска: свечение
  // BoardAiGlow под ней превращало бы hero в серую вуаль. Поверхность — токен
  // --color-bg, поэтому в светлой теме экран остаётся светлым.
  background: var(--color-bg);
  // Навигация стоит поверх нижней кромки: секция доводит свой низ до неё,
  // а композер оставляет над островом ровно высоту навигации плюс зазор.
  padding-block-end: calc(
    var(--board-island-height) + var(--board-dock-end) + var(--space-2)
  );
  box-sizing: border-box;
}
</style>
