<template>
  <Teleport to="body">
    <Transition name="sheet-backdrop">
      <button
        v-if="isSurfaceActive"
        type="button"
        class="sheet-backdrop"
        aria-label="Закрыть агента"
        @click="emit('close')"
      />
    </Transition>

    <Transition name="agent-widget" appear>
      <!--
        Десктопная оболочка: якорь над пилюлей, ресайз с клампом, Esc, бэкдроп,
        возврат фокуса и role="dialog". Мобильная секция живёт отдельно — этот
        компонент на телефоне не монтируется вовсе.
      -->
      <div
        v-if="isSurfaceActive"
        ref="shellRef"
        class="agent-shell"
        :class="{
          'is-anchored': isAnchored,
          'is-resizing': isResizing,
        }"
        :style="shellStyle"
        role="dialog"
        aria-modal="true"
        aria-label="Агент"
      >
        <!-- Ресайз — полоска по центру верхней кромки: тянем вверх/вниз = высота,
        влево/вправо = ширина, угол панели остаётся просто дугой. Двумерному
        сепаратору не соответствует ни одна валидная aria-orientation, поэтому
        обе оси объявлены в aria-valuetext. -->
        <button
          v-if="isAnchored"
          type="button"
          class="agent-resize"
          role="separator"
          data-cursor="precision"
          :aria-orientation="undefined"
          aria-label="Изменить размер агента"
          :aria-valuenow="Math.round(panelExtent.w)"
          :aria-valuemin="Math.round(resizeBounds.minW)"
          :aria-valuemax="Math.round(resizeBounds.maxW)"
          :aria-valuetext="`Ширина ${Math.round(panelExtent.w)}, высота ${Math.round(panelExtent.h)}`"
          @pointerdown="onResizeStart"
          @pointermove="onResizeMove"
          @pointerup="onResizeEnd"
          @pointercancel="onResizeEnd"
          @keydown="onResizeKeydown"
          @dblclick="resetSize"
        >
          <span class="agent-resize__bar" aria-hidden="true" />
        </button>

        <AgentSurface ref="surfaceRef" variant="panel" @close="emit('close')" />
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
const emit = defineEmits<{
  (e: 'close'): void
}>()

const uiStore = useUIStore()
const branchesStore = useBranchesStore()

const shellRef = ref<HTMLElement | null>(null)
const surfaceRef = ref<{ focusComposer: () => void } | null>(null)

const isSurfaceActive = ref(true)

function isMobileViewport() {
  return import.meta.client && window.matchMedia('(max-width: 767px)').matches
}

// ── Фокус: ловушка внутри диалога и возврат триггеру ────────────────────────
// При открытии фокус уходит в композер, Tab ходит по порядку DOM, Escape и
// закрытие возвращают фокус кнопке-пилюле (или кнопке шапки), а не body.
let openerElement: HTMLElement | null = null

function rememberOpener() {
  if (!import.meta.client) return
  const active = document.activeElement
  openerElement = active instanceof HTMLElement && active !== document.body ? active : null
}

function restoreOpenerFocus() {
  if (!import.meta.client) return
  // .board-controls-agent и .header-agent-button — дивы-обёртки без tabindex:
  // focus() на них молча уходит в body и клавиатура теряет место возврата.
  // Ищем настоящую кнопку внутри обёртки (AppButton рендерит <button>).
  const target =
    openerElement && openerElement.isConnected
      ? openerElement
      : document.querySelector<HTMLElement>(`${AGENT_PILL_SELECTOR} button`) ??
        document.querySelector<HTMLElement>('.header-agent-button button')
  target?.focus()
  openerElement = null
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

function trapFocus(event: KeyboardEvent) {
  const root = shellRef.value
  if (!root) return
  const focusables = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  if (!focusables.length) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const active = document.activeElement as HTMLElement | null
  if (event.shiftKey && (active === first || active === null)) {
    last.focus()
    event.preventDefault()
  } else if (!event.shiftKey && active === last) {
    first.focus()
    event.preventDefault()
  }
}

function handleDocumentClick(event: MouseEvent) {
  if (!import.meta.client || isMobileViewport()) return
  const target = event.target as Node
  if (shellRef.value?.contains(target)) return
  const trigger = document.querySelector('.header-agent-button')
  if (trigger?.contains(target)) return
  emit('close')
}

// Document-слушатель держит Esc и ловушку Tab: shell — div без собственных
// интерактивных обработчиков, поэтому разметка остаётся доступной без
// предупреждений a11y-линтера.
function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
    return
  }
  if (event.key === 'Tab') trapFocus(event)
}

function openComposerFocus() {
  nextTick(() => surfaceRef.value?.focusComposer())
}

// ── Якорь панели над пилюлей агента ─────────────────────────────────────────
// Кнопка вызова живёт в нижнем тулбаре доски (BoardControls → .board-controls-agent),
// поэтому панель привязываем к фактическому прямоугольнику пилюли.
const AGENT_PILL_SELECTOR = '.board-controls-agent'
const AGENT_TOOLBAR_SELECTOR = '.board-controls-shell'
// Грип в верхнем левом углу: стрелки растят панель, каждая ось отдельно —
// вверх/вниз задаёт высоту, влево/вправо ширину.
const RESIZE_KEY_VECTORS: Record<string, { w: number; h: number }> = {
  ArrowUp: { w: 0, h: 1 },
  ArrowLeft: { w: 1, h: 0 },
  ArrowDown: { w: 0, h: -1 },
  ArrowRight: { w: -1, h: 0 },
}

const anchor = ref<{ end: number; bottom: number } | null>(null)
const isResizing = ref(false)
const dragSize = ref<{ w: number; h: number } | null>(null)
const viewportStamp = ref(0)
let anchorFrame = 0
let resizeOrigin: { x: number; y: number; w: number; h: number } | null = null
let resizeHandle: HTMLElement | null = null
let resizeCaptured = true
let layoutObserver: MutationObserver | null = null
// Отдельный наблюдатель «пока тулбар не смонтировался»: доска приходит лениво
// (LazyBranchFlow), и один rAF после навигации её ещё не видит.
let bootObserver: MutationObserver | null = null
let boxObserver: ResizeObserver | null = null
let observedToolbar: Element | null = null
let cancelExtentRecheck: (() => void) | null = null

const isAnchored = computed(() => anchor.value !== null)

function tokenPx(name: string, fallback: number, source?: HTMLElement | null) {
  if (!import.meta.client) return fallback
  const element = source ?? document.documentElement
  const value = Number.parseFloat(getComputedStyle(element).getPropertyValue(name))
  return Number.isFinite(value) ? value : fallback
}

function clampSize(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

const resizeBounds = computed(() => {
  void viewportStamp.value
  const edge = tokenPx('--space-4', 16)
  const minW = tokenPx('--agent-min-w', 300, shellRef.value)
  const minH = tokenPx('--agent-min-h', 320, shellRef.value)
  const capW = tokenPx('--agent-max-w', 560, shellRef.value)
  if (!import.meta.client) return { minW, minH, maxW: capW, maxH: minH }
  const bottom = anchor.value?.bottom ?? tokenPx('--overlay-offset-top', 72) + edge
  return {
    minW,
    minH,
    maxW: Math.max(minW, Math.min(capW, window.innerWidth - 2 * edge)),
    maxH: Math.max(minH, window.innerHeight - bottom - tokenPx('--space-8', 32)),
  }
})

const storedSize = computed(() => {
  // Пока тянем грип, размер живёт в локальном ref: писать в персистентный store
  // на каждый pointermove — значит долбить localStorage 60 раз в секунду.
  const stored = (isResizing.value ? dragSize.value : null) || uiStore.agentPanelSize
  if (!stored) return null
  const bounds = resizeBounds.value
  return {
    w: Math.round(clampSize(stored.w, bounds.minW, bounds.maxW)),
    h: Math.round(clampSize(stored.h, bounds.minH, bounds.maxH)),
  }
})

const panelExtent = computed(() => {
  // getBoundingClientRect не реактивен, а размер по умолчанию живёт в CSS. Без
  // связи со stamp сброс (Home/двойной клик) оставлял aria-valuenow со старыми
  // числами, хотя панель уже вернулась к 380x480.
  void viewportStamp.value
  if (storedSize.value) return storedSize.value
  const shell = shellRef.value
  if (!import.meta.client || !shell) return { w: resizeBounds.value.minW, h: resizeBounds.value.minH }
  const rect = shell.getBoundingClientRect()
  return { w: Math.round(rect.width), h: Math.round(rect.height) }
})

const shellStyle = computed(() => {
  const style: Record<string, string> = {}
  if (anchor.value) {
    style['--agent-anchor-end'] = `${anchor.value.end}px`
    style['--agent-anchor-bottom'] = `${anchor.value.bottom}px`
  }
  if (storedSize.value) {
    style['--agent-w'] = `${storedSize.value.w}px`
    style['--agent-h'] = `${storedSize.value.h}px`
  }
  return style
})

function trackToolbar(toolbar: Element | null) {
  if (toolbar && observedToolbar === toolbar) return
  observedToolbar = toolbar
  layoutObserver?.disconnect()
  boxObserver?.disconnect()
  if (!toolbar) {
    bootObserver?.observe(document.body, { childList: true, subtree: true })
    return
  }
  // Тулбар на месте — шум по всему body больше не нужен, следим только за ним:
  // он разворачивается классом (.board-controls-extra.is-open) и меняет ширину,
  // пилюля сдвигается, панель едет за ней.
  bootObserver?.disconnect()
  layoutObserver?.observe(toolbar, {
    attributes: true,
    attributeFilter: ['class', 'style'],
    childList: true,
    subtree: true,
  })
  boxObserver?.observe(toolbar)
}

function syncAgentAnchor() {
  if (!import.meta.client) return
  const pill = isMobileViewport() ? null : document.querySelector<HTMLElement>(AGENT_PILL_SELECTOR)
  const rect = pill?.getBoundingClientRect()
  if (!pill || !rect || !rect.width || !rect.height) {
    // Пилюли нет (страница не-доски): ничего не пересчитываем и не трогаем
    // viewportStamp — иначе каждая мутация DOM гоняет весь кластер computed.
    if (anchor.value) {
      anchor.value = null
      viewportStamp.value += 1
    }
    trackToolbar(null)
    return
  }
  const edge = tokenPx('--space-4', 16)
  const next = {
    end: Math.max(edge, Math.round(window.innerWidth - rect.right)),
    bottom: Math.round(window.innerHeight - rect.top + tokenPx('--space-2', 8)),
  }
  const current = anchor.value
  if (!current || current.end !== next.end || current.bottom !== next.bottom) {
    anchor.value = next
    viewportStamp.value += 1
  }
  trackToolbar(pill.closest(AGENT_TOOLBAR_SELECTOR) ?? pill.parentElement)
}

function scheduleAnchorSync() {
  if (!import.meta.client || anchorFrame) return
  anchorFrame = window.requestAnimationFrame(() => {
    anchorFrame = 0
    syncAgentAnchor()
  })
}

function startAnchorTracking() {
  if (!import.meta.client) return
  layoutObserver ??= new MutationObserver(scheduleAnchorSync)
  bootObserver ??= new MutationObserver(scheduleAnchorSync)
  boxObserver ??= 'ResizeObserver' in window ? new ResizeObserver(scheduleAnchorSync) : null
  window.addEventListener('resize', scheduleAnchorSync)
  syncAgentAnchor()
}

function stopAnchorTracking() {
  if (!import.meta.client) return
  if (anchorFrame) {
    window.cancelAnimationFrame(anchorFrame)
    anchorFrame = 0
  }
  layoutObserver?.disconnect()
  bootObserver?.disconnect()
  boxObserver?.disconnect()
  observedToolbar = null
  resizeHandle = null
  window.removeEventListener('pointerup', onResizeEnd)
  window.removeEventListener('pointercancel', onResizeEnd)
  window.removeEventListener('resize', scheduleAnchorSync)
  resizeOrigin = null
  dragSize.value = null
  isResizing.value = false
  cancelExtentRecheck?.()
}

function onResizeStart(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const target = event.currentTarget as HTMLElement | null
  resizeHandle = target
  resizeOrigin = {
    x: event.clientX,
    y: event.clientY,
    w: panelExtent.value.w,
    h: panelExtent.value.h,
  }
  resizeCaptured = true
  isResizing.value = true
  if (target?.setPointerCapture) {
    try {
      target.setPointerCapture(event.pointerId)
    } catch {
      // Захват не выдан (указатель уже отпущен) — тянем за счёт слушателей кнопки.
      resizeCaptured = false
    }
  }
  // Страховка на случай, когда указатель отпустили вне грипа и захвата нет:
  // без этого isResizing залипал бы до следующего pointerdown.
  window.addEventListener('pointerup', onResizeEnd)
  window.addEventListener('pointercancel', onResizeEnd)
}

function onResizeMove(event: PointerEvent) {
  if (!resizeOrigin) return
  const bounds = resizeBounds.value
  dragSize.value = {
    w: Math.round(clampSize(resizeOrigin.w + (resizeOrigin.x - event.clientX), bounds.minW, bounds.maxW)),
    h: Math.round(clampSize(resizeOrigin.h + (resizeOrigin.y - event.clientY), bounds.minH, bounds.maxH)),
  }
  event.preventDefault()
}

function onResizeEnd(event: PointerEvent) {
  if (!resizeOrigin) return
  window.removeEventListener('pointerup', onResizeEnd)
  window.removeEventListener('pointercancel', onResizeEnd)
  if (resizeCaptured && resizeHandle?.hasPointerCapture?.(event.pointerId)) {
    resizeHandle.releasePointerCapture(event.pointerId)
  }
  resizeHandle = null
  resizeOrigin = null
  if (dragSize.value) uiStore.setAgentPanelSize(dragSize.value)
  dragSize.value = null
  isResizing.value = false
  // Запись в стор могла не состояться (санитайзер) или клампнуться живым
  // коридором — aria должна показывать фактический размер, а не тот, что тянули.
  scheduleExtentRecheck()
}

function onResizeKeydown(event: KeyboardEvent) {
  if (event.key === 'Home') {
    resetSize()
    event.preventDefault()
    return
  }
  const vector = RESIZE_KEY_VECTORS[event.key]
  if (!vector) return
  const step = tokenPx('--space-2', 8)
  const bounds = resizeBounds.value
  const current = panelExtent.value
  uiStore.setAgentPanelSize({
    w: Math.round(clampSize(current.w + vector.w * step, bounds.minW, bounds.maxW)),
    h: Math.round(clampSize(current.h + vector.h * step, bounds.minH, bounds.maxH)),
  })
  event.preventDefault()
}

function resetSize() {
  uiStore.setAgentPanelSize(null)
  scheduleExtentRecheck()
}

// После сброса размер ещё анимируется (transition на inline/block-size), поэтому
// замер в том же кадре даёт старую ширину. Перезамеряем по transitionend, а если
// перехода нет (prefers-reduced-motion) — по таймеру, равному --duration-normal.
function scheduleExtentRecheck() {
  if (!import.meta.client) return
  cancelExtentRecheck?.()
  const shell = shellRef.value
  const recheck = () => {
    cancelExtentRecheck?.()
    viewportStamp.value += 1
  }
  const onTransitionEnd = (event: Event) => {
    const name = (event as TransitionEvent).propertyName
    if (name === 'inline-size' || name === 'block-size') recheck()
  }
  const timer = window.setTimeout(recheck, tokenPx('--duration-normal', 300) + 80)
  shell?.addEventListener('transitionend', onTransitionEnd)
  cancelExtentRecheck = () => {
    window.clearTimeout(timer)
    shell?.removeEventListener('transitionend', onTransitionEnd)
    cancelExtentRecheck = null
  }
}

watch(() => uiStore.activeNav, scheduleAnchorSync)
watch(() => branchesStore.activeBoardId, scheduleAnchorSync)

onMounted(() => {
  isSurfaceActive.value = true
  rememberOpener()
  startAnchorTracking()
  openComposerFocus()
})

onActivated(() => {
  isSurfaceActive.value = true
  rememberOpener()
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  startAnchorTracking()
  openComposerFocus()
})

onDeactivated(() => {
  isSurfaceActive.value = false
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  stopAnchorTracking()
  restoreOpenerFocus()
})

onUnmounted(() => {
  isSurfaceActive.value = false
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  stopAnchorTracking()
  restoreOpenerFocus()
})
</script>

<style scoped lang="scss">
// Панель v3: та же механика раунда 1 (якорь, ресайз, Esc, бэкдроп, возврат
// фокуса), новый вид — глубокое стекло, крупный радиус, hero-полоса с OGL-
// волной внутри общей поверхности AgentSurface.
.agent-shell {
  // Лимиты ресайза читает скрипт через getComputedStyle — числа живут здесь.
  --agent-min-w: 320px;
  // Минимум честно вмещает шапку, hero, ряд чатов, ленту и композер:
  // при 360 px композер выходил за оболочку на 11 px и заходил в пилюлю.
  // 540 px оставляют ленте 180 px даже с двумя чатами.
  --agent-min-h: 540px;
  --agent-max-w: 560px;

  // Усиленный блюр: панель висит над доской, фон должен уходить в глубину.
  --glass-filter: blur(28px) saturate(1.4);

  @include glass;

  position: fixed;
  inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
  inset-block-end: auto;
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  z-index: var(--z-dropdown);
  display: flex;
  flex-direction: column;
  inline-size: var(
    --agent-w,
    min(
      420px,
      calc(100dvw - var(--space-6) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))
    )
  );
  block-size: var(
    --agent-h,
    min(680px, calc(100dvh - var(--overlay-offset-block) - env(safe-area-inset-bottom, 0px)))
  );
  padding: 0;
  margin: 0;
  border: 1px solid var(--agent-line);
  border-radius: calc(var(--radius-lg) + var(--space-2));
  background: color-mix(in srgb, var(--agent-canvas) 94%, transparent);
  color: var(--agent-ink);
  box-shadow: var(--shadow-lg);
  transition:
    inline-size var(--transition-standard),
    block-size var(--transition-standard);
}

// В светлой теме стекло плотнее: доска под панелью не должна спорить с
// текстом, а тёмная кромка карточки и так держит контур. Правило — в отдельном
// не-scoped блоке внизу файла.

// Тонкая световая кромка поверх стекла: без неё панель сливается с доской.
.agent-shell::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  border-radius: inherit;
  border: 1px solid color-mix(in srgb, var(--agent-ink) 10%, transparent);
  pointer-events: none;
}

// Пилюля-агент живёт в нижнем тулбаре доски: на десктопе и планшете панель
// привязана к её прямоугольнику (переменные публикует скрипт) и растёт вверх.
@include desktop {
  .agent-shell.is-anchored {
    inset-block-start: auto;
    inset-block-end: calc(
      var(--agent-anchor-bottom, var(--overlay-offset-top)) + env(safe-area-inset-bottom, 0px)
    );
    inset-inline-end: max(
      var(--agent-anchor-end, var(--space-4)),
      var(--space-4),
      env(safe-area-inset-right, 0px)
    );
    inline-size: min(
      var(--agent-w, min(400px, 100dvw - 2 * var(--space-4))),
      calc(100dvw - var(--space-4) - var(--agent-anchor-end, var(--space-4)))
    );
    block-size: min(
      var(--agent-h, min(680px, 100dvh - var(--overlay-offset-block))),
      calc(100dvh - var(--agent-anchor-bottom, var(--overlay-offset-top)) - var(--space-4))
    );
  }

  // Ручка ресайза: видимая полоска узкая, зона попадания — по WCAG 2.5.8.
  .agent-resize {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 50%;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--space-12);
    height: var(--space-7);
    padding: 0;
    border: none;
    background: transparent;
    transform: translateX(-50%);
    cursor: ns-resize;
    touch-action: none;
    transition: outline-color var(--transition-standard);

    @media (pointer: coarse) {
      height: var(--space-11);
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
      outline-offset: -2px;
      border-radius: var(--radius-full);
    }
  }

  .agent-resize__bar {
    width: var(--space-9);
    height: var(--space-1);
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-text-secondary) 70%, transparent);
    transition: background-color var(--transition-standard);
  }

  .agent-resize:hover .agent-resize__bar,
  .agent-resize:focus-visible .agent-resize__bar {
    background: var(--color-accent);
  }
}

.agent-shell.is-resizing {
  transition: none;
  user-select: none;
}

.sheet-backdrop {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .agent-shell {
    transition: none;
  }
}

.agent-widget-enter-active,
.agent-widget-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.agent-widget-enter-from,
.agent-widget-leave-to {
  opacity: 0;
  transform: translateY(var(--space-4));
}

.sheet-backdrop-enter-active,
.sheet-backdrop-leave-active {
  transition: opacity var(--transition-standard);
}

.sheet-backdrop-enter-from,
.sheet-backdrop-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .agent-widget-enter-active,
  .agent-widget-leave-active,
  .sheet-backdrop-enter-active,
  .sheet-backdrop-leave-active {
    transition: none;
  }
}
</style>

<style lang="scss">
// Светлая тема: панель почти непрозрачна, чтобы доска не просвечивала сквозь
// текст; холст светлеет вместе с --agent-canvas.
html.light-theme .agent-shell {
  background: color-mix(in srgb, var(--agent-canvas) 97%, transparent);
}
</style>
