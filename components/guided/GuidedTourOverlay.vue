<template>
  <Teleport to="body">
    <div v-if="tour.isActive" class="guided-tour ui-brand-accent">
      <div v-if="rect" class="guided-tour__spot" :style="spotStyle" aria-hidden="true" />
      <article
        v-show="visible && !covered"
        ref="card"
        class="guided-tour__card"
        :class="placement ? 'is-' + placement.side : 'is-centered'"
        :style="placement?.style"
        aria-labelledby="guided-title"
      >
        <TourProgress :current="tour.currentStepIndex + 1" :total="tour.steps.length">
          <button type="button" class="guided-tour__close" aria-label="Закрыть обучение" @click="tour.pause">
            <X :size="18" />
          </button>
        </TourProgress>
        <div aria-live="polite" aria-atomic="true">
          <h3 id="guided-title">{{ tour.currentStep.title }}</h3>
          <p>{{ description }}</p>
        </div>
        <div v-if="actionLabel" class="guided-tour__actions">
          <AppButton
            v-if="tour.canGoBack && !missing && !tour.isFinishStep && tour.currentStep.id !== 'board'"
            variant="ghost"
            @click="tour.back"
          >
            Назад
          </AppButton>
          <AppButton variant="primary" @click="advance">{{ actionLabel }}</AppButton>
        </div>
      </article>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import TourProgress from './TourProgress.vue'

const tour = useGuidedTourStore()
const card = ref<HTMLElement | null>(null)
const rect = shallowRef<DOMRect | null>(null)
const anchor = shallowRef<DOMRect | null>(null)
const missing = ref(false)
const blocked = ref(false)
const viewport = ref({ width: 0, height: 0 })
const cardHeight = ref(210)
let frame = 0
let targetObserver: MutationObserver | undefined
let revealTimer: number | undefined
let resizeObserver: ResizeObserver | undefined
const visible = computed(() => !blocked.value && (tour.isFinishStep || missing.value || !!rect.value))
const editing = computed(() => tour.currentStep.id === 'task-save')
const description = computed(() => missing.value
  ? tour.currentStep.recoveryText || 'Вернитесь к предыдущему шагу, чтобы снова открыть нужный раздел.'
  : tour.currentStep.text)
const actionLabel = computed(() => {
  if (tour.isFinishStep) return 'Завершить'
  if (missing.value && !tour.currentStep.optional) return tour.canGoBack ? 'Вернуться' : 'Повторить'
  if (tour.currentStep.optional) return 'Далее'
  if (editing.value) return ''
  return tour.currentStep.id === 'task-add' ? 'Добавить задачу'
    : tour.currentStep.id === 'board' ? 'Открыть доску' : 'Открыть задачи'
})

function advance() {
  if (tour.isFinishStep) return tour.finish()
  if (tour.currentStep.optional) return tour.next()
  if (missing.value) return tour.canGoBack ? tour.back() : reset()
  if (!editing.value) findTarget()?.click()
}

const spotStyle = computed(() => {
  const box = rect.value
  return box ? {
    width: box.width + 8 + 'px', height: box.height + 8 + 'px',
    left: box.left - 4 + 'px', top: box.top - 4 + 'px',
  } : {}
})

const placement = computed(() => {
  const box = anchor.value
  const target = rect.value
  if (!box || !target) return null
  const { width, height } = viewport.value
  const edge = 12
  const gap = 18
  const w = Math.min(344, width - 2 * edge)
  const h = cardHeight.value
  const centerX = target.left + target.width / 2
  const centerY = target.top + target.height / 2
  const options = [
    { side: 'right', x: box.right + gap, y: centerY - h / 2, fits: box.right + gap + w <= width - edge },
    { side: 'left', x: box.left - gap - w, y: centerY - h / 2, fits: box.left >= w + gap + edge },
    { side: 'top', x: centerX - w / 2, y: box.top - gap - h, fits: box.top >= h + gap + edge },
    { side: 'bottom', x: centerX - w / 2, y: box.bottom + gap, fits: box.bottom + h + gap <= height - edge },
  ]
  const option = options.find(item => item.fits)
  if (!option) return null
  const x = Math.max(edge, Math.min(option.x, width - edge - w))
  const y = Math.max(edge, Math.min(option.y, height - edge - h))
  return {
    side: option.side,
    style: {
      left: x + 'px', top: y + 'px',
      '--pointer-x': Math.max(24, Math.min(w - 24, centerX - x)) + 'px',
      '--pointer-y': Math.max(24, Math.min(h - 24, centerY - y)) + 'px',
    },
  }
})

// When the keyboard fills the screen the form and its highlighted save button take precedence.
const covered = computed(() => editing.value && !!rect.value && !placement.value)

function findTarget() {
  const key = tour.currentStep.target
  if (!key) return
  return Array.from(document.querySelectorAll<HTMLElement>('[data-tour="' + key + '"]'))
    .find(el => el.offsetWidth && el.offsetHeight && getComputedStyle(el).visibility !== 'hidden')
}

function refresh() {
  if (!tour.isActive) return
  viewport.value = { width: window.innerWidth, height: window.visualViewport?.height || window.innerHeight }
  const target = findTarget()
  const modal = document.querySelector('.app-modal')
  blocked.value = !!modal && !modal.contains(target ?? null)
  if (target && !rect.value && !blocked.value) {
    target.scrollIntoView({ block: tour.currentStep.id === 'task-add' ? 'center' : 'nearest', inline: 'nearest' })
  }
  rect.value = blocked.value ? null : target?.getBoundingClientRect() ?? null
  anchor.value = rect.value && modal ? modal.getBoundingClientRect() : rect.value
  if (rect.value) missing.value = false
  else if (!tour.isFinishStep && !blocked.value && revealTimer === undefined) {
    revealTimer = window.setTimeout(() => {
      revealTimer = undefined
      if (!rect.value && !blocked.value) missing.value = true
    }, 750)
  }
}

function schedule() {
  if (!tour.isActive) return
  window.cancelAnimationFrame(frame)
  frame = window.requestAnimationFrame(refresh)
}

function reset() {
  window.clearTimeout(revealTimer)
  targetObserver?.disconnect()
  revealTimer = undefined
  rect.value = null
  anchor.value = null
  missing.value = false
  if (tour.isActive) {
    targetObserver?.observe(document.body, { childList: true, subtree: true })
    schedule()
  }
}

watch(() => [tour.isActive, tour.currentStepIndex], reset, { flush: 'post' })
watch(card, (el, previous) => {
  if (previous) resizeObserver?.unobserve(previous)
  if (el) resizeObserver?.observe(el)
})

onMounted(() => {
  tour.hydrate()
  // Lazy panels and dialogs can mount or disappear without changing the step.
  targetObserver = new MutationObserver(records => {
    if (records.some(record => !card.value?.contains(record.target))) schedule()
  })
  resizeObserver = new ResizeObserver(() => {
    if (card.value?.offsetHeight) cardHeight.value = card.value.offsetHeight
  })
  if (card.value) resizeObserver.observe(card.value)
  reset()
  window.addEventListener('resize', schedule)
  window.addEventListener('scroll', schedule, true)
  window.addEventListener('transitionend', schedule, true)
  window.visualViewport?.addEventListener('resize', schedule)
})
onBeforeUnmount(() => {
  window.clearTimeout(revealTimer)
  targetObserver?.disconnect()
  window.cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
  window.removeEventListener('resize', schedule)
  window.removeEventListener('scroll', schedule, true)
  window.removeEventListener('transitionend', schedule, true)
  window.visualViewport?.removeEventListener('resize', schedule)
})
</script>

<style scoped lang="scss">
.guided-tour {
  position: fixed;
  inset: 0;
  z-index: 6000;
  pointer-events: none;
}

.guided-tour__spot {
  position: fixed;
  border-radius: var(--radius-lg);
  border: 2px solid var(--color-accent);
  box-shadow: 0 0 0 100vmax color-mix(in srgb, var(--color-bg) 32%, transparent);
}

.guided-tour__card {
  position: fixed;
  display: grid;
  gap: var(--space-4);
  width: min(344px, calc(100dvw - var(--space-6)));
  box-sizing: border-box;
  padding: var(--space-4);
  background: var(--color-surface-1);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  color: var(--color-text-primary);
  pointer-events: auto;

  &.is-centered {
    left: 50%;
    top: 50%;
    max-height: calc(100dvh - var(--space-6));
    overflow: auto;
    transform: translate(-50%, -50%);
  }

  &:not(.is-centered)::before {
    content: '';
    position: absolute;
    top: var(--edge-y, var(--pointer-y));
    left: var(--edge-x, var(--pointer-x));
    width: var(--space-3);
    height: var(--space-3);
    background: inherit;
    border-top: var(--ui-border);
    border-left: var(--ui-border);
    transform: translate(-50%, -50%) rotate(var(--angle));
  }

  &.is-right {
    --edge-x: 0%;
    --angle: -45deg;
  }

  &.is-left {
    --edge-x: 100%;
    --angle: 135deg;
  }

  &.is-bottom {
    --edge-y: 0%;
    --angle: 45deg;
  }

  &.is-top {
    --edge-y: 100%;
    --angle: -135deg;
  }

  h3 {
    @include heading-3;
    margin: 0;
  }

  p {
    margin: var(--space-2) 0 0;
    font-size: var(--text-sm);
    line-height: var(--body-leading);
    color: var(--color-text-secondary);
  }
}

.guided-tour__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-2);
}

.guided-tour__close {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-2)) calc(-1 * var(--space-2)) 0;
  border: 0;
  background: transparent;
  color: var(--color-text-secondary);
  border-radius: var(--radius-full);
  cursor: pointer;

  &:hover { background: var(--color-bg); }
  &:focus-visible { @include focus-ring(var(--focus-ring-shadow), null); }
}
</style>
