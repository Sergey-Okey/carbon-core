<template>
  <ClientOnly>
    <Teleport to="body" :disabled="placement === 'landing'">
    <div class="consent" :class="`consent--${placement}`">
      <Transition name="consent" @after-leave="dropReserve">
        <section
          v-if="visible"
          ref="panelRef"
          class="consent__panel"
          aria-label="Аналитика сайта"
        >
          <div class="consent__copy">
            <h2 class="consent__title">Аналитика сайта</h2>
            <p class="consent__text">
              С вашего разрешения мы собираем сведения о посещениях и действиях, чтобы улучшать COF Board.
              Обязательные cookie работают при любом выборе.
              <NuxtLink
                class="consent__link"
                to="/privacy#analytics"
                target="_blank"
                rel="noopener noreferrer"
              >Подробнее об аналитике</NuxtLink>
            </p>
          </div>
          <div class="consent__actions">
            <AppButton
              class="consent__button consent__button--decline"
              variant="secondary"
              size="md"
              @click="decline"
            >
              Без аналитики
            </AppButton>
            <AppButton
              class="consent__button consent__button--accept"
              variant="primary"
              size="md"
              @click="accept"
            >
              Разрешить аналитику
            </AppButton>
          </div>
        </section>
      </Transition>
      <div
        v-if="reserve > 0"
        class="consent__reserve"
        :style="{ blockSize: `${reserve}px` }"
        aria-hidden="true"
      />
      <p class="consent__live" role="status" aria-live="polite">{{ liveMessage }}</p>
    </div>
    </Teleport>
  </ClientOnly>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    placement?: 'app' | 'landing'
  }>(),
  { placement: 'app' }
)

const { analyticsEnabled, consentStatus, acceptConsent, declineConsent } = useAnalytics()

const visible = computed(
  () => analyticsEnabled.value && consentStatus.value === 'pending'
)

const liveMessage = ref('')
const panelRef = ref<HTMLElement | null>(null)
const reserve = ref(0)
let reserveObserver: ResizeObserver | null = null
const clearanceVar = '--consent-clearance'
let publishedClearance: string | null = null

function clearClearance() {
  if (!import.meta.client || publishedClearance === null) return
  const style = document.documentElement.style
  if (style.getPropertyValue(clearanceVar) === publishedClearance) {
    style.removeProperty(clearanceVar)
  }
  publishedClearance = null
}

function publishClearance() {
  const panel = panelRef.value
  if (!visible.value || !panel) {
    clearClearance()
    return
  }
  const bottomGap = Number.parseFloat(getComputedStyle(panel).bottom) || 0
  const next = `${Math.ceil(panel.offsetHeight + bottomGap)}px`
  const style = document.documentElement.style
  if (style.getPropertyValue(clearanceVar) === next) {
    publishedClearance = next
    return
  }
  style.setProperty(clearanceVar, next)
  publishedClearance = next
}

function measureReserve() {
  publishClearance()
  if (props.placement !== 'landing' || !visible.value) return
  const panel = panelRef.value
  if (!panel) return
  const bottomGap = Number.parseFloat(getComputedStyle(panel).bottom) || 0
  const next = Math.ceil(panel.offsetHeight + bottomGap)
  if (next === reserve.value) return
  reserve.value = next
  notifyLayout()
}

async function notifyLayout() {
  await nextTick()
  window.dispatchEvent(new Event('resize'))
}

function dropReserve() {
  clearClearance()
  if (reserve.value === 0) return
  reserve.value = 0
  notifyLayout()
}

watch(panelRef, (panel) => {
  reserveObserver?.disconnect()
  reserveObserver = null
  if (!panel) return
  if (typeof ResizeObserver !== 'undefined') {
    reserveObserver = new ResizeObserver(() => measureReserve())
    reserveObserver.observe(panel)
  }
  measureReserve()
})

watch(visible, async (isVisible) => {
  if (!isVisible) return
  await nextTick()
  measureReserve()
})

onMounted(() => {
  window.addEventListener('resize', measureReserve)
})

onBeforeUnmount(() => {
  clearClearance()
  reserveObserver?.disconnect()
  reserveObserver = null
  window.removeEventListener('resize', measureReserve)
})

function accept() {
  acceptConsent()
  liveMessage.value = 'Аналитика включена'
}

function decline() {
  declineConsent()
  liveMessage.value = 'Аналитика отключена'
}
</script>

<style scoped lang="scss">
.consent {
  --consent-bottom: calc(
    var(--board-dock-end) + var(--board-island-height) + var(--space-2)
  );

  --consent-max-width: 760px;

  &--landing {
    --consent-bottom: var(--board-dock-end);
  }
}

.consent__panel {
  display: flex;
  align-items: center;
  gap: var(--panel-gap);
  margin-inline: auto;
  max-inline-size: var(--consent-max-width);
  box-sizing: border-box;

  @include glass;

  position: fixed;
  inset-inline: var(--space-3);
  inset-block-end: var(--consent-bottom);
  max-block-size: calc(100dvh - var(--consent-bottom) - var(--space-3));
  overflow-y: auto;
  z-index: calc(var(--z-sticky) + 50);

  background: color-mix(in srgb, var(--color-bg) 80%, transparent);
  box-shadow: var(--shadow-sm);
  color: var(--color-text-primary);

  @supports not (
    (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))
  ) {
    background: var(--glass-surface-strong);
  }

  @include nest-shell(var(--radius-lg), var(--space-4));

  @include mobile {
    flex-direction: column;
    align-items: stretch;
    padding: var(--space-2);
    gap: var(--space-1);

    .consent__title {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      margin: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
}

html:not(.light-theme) .consent__panel {
  --consent-glass-filter: var(--glass-filter) brightness(0.5);
  background: color-mix(in srgb, var(--color-bg) 85%, transparent);
}

.consent__copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.consent__title {
  @include heading-3;
  @include text-ellipsis;
}

.consent__text {
  margin: 0;
  @include body-text;
  color: var(--color-text-secondary);
}

.consent__panel .consent__link {
  display: inline;
  @include inline-link;
}

.consent__actions {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  align-items: stretch;
  gap: var(--space-2);

  @include mobile {
    flex-direction: row;
    flex-wrap: wrap;
  }
}

.consent__panel .consent__button {
  @include nest-item;

  @include mobile {
    flex: 1 0 auto;
    min-block-size: var(--touch-target);
  }
}

.consent__reserve {
  inline-size: 100%;
  pointer-events: none;
}

.consent__live {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.consent-enter-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.consent-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.consent-enter-from,
.consent-leave-to {
  opacity: 0;
  transform: translateY(var(--space-2));
}

@media (prefers-reduced-motion: reduce) {
  .consent-enter-active,
  .consent-leave-active {
    transition: opacity var(--duration-fast) var(--ease-standard);
  }

  .consent-enter-from,
  .consent-leave-to {
    transform: none;
  }
}
</style>
