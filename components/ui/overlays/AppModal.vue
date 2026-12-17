<template>
  <Teleport to="body">
    <Transition name="modal-fade" appear>
      <div
        class="app-modal-overlay"
        :class="{ 'form-sheet-overlay': asForm, 'editor-overlay': editor }"
        :style="{ '--modal-z-index': resolvedZIndex, ...editorViewport }"
        role="presentation"
        @click.self="handleBackdrop"
      >
        <Transition name="modal-panel" appear>
          <component
            :is="asForm ? 'form' : 'div'"
            ref="panelRef"
            class="app-modal"
            :class="[`size-${size}`, { 'allow-overflow': allowOverflow, 'is-form-sheet': asForm, 'is-fill': fillBody }]"
            role="dialog"
            aria-modal="true"
            :aria-labelledby="hasTitle ? titleId : undefined"
            :aria-label="title"
            tabindex="-1"
            @submit.prevent="emit('submit')"
            @keydown.stop="handlePanelKeydown"
          >
            <header class="app-modal-header">
              <span v-if="editorIcon" class="modal-icon" aria-hidden="true">
                <component :is="editorIcon" :size="20" />
              </span>
              <div class="title-block">
                <span v-if="kicker" class="modal-kicker">{{ kicker }}</span>
                <h3 :id="titleId">{{ title }}</h3>
              </div>
              <AppButton
                v-if="closable"
                variant="ghost"
                icon-only
                :aria-label="closeTitle"
                @click="emit('close')"
              >
                <X :size="20" />
              </AppButton>
            </header>

            <section
              class="app-modal-body"
              :class="{ 'allow-overflow': allowOverflow, 'is-fill': fillBody }"
            >
              <slot />
            </section>

            <footer v-if="$slots.footer" class="app-modal-footer">
              <slot name="footer" />
            </footer>
          </component>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import X from 'lucide-vue-next/dist/esm/icons/x.js'

const props = withDefaults(
  defineProps<{
    title: string
    kicker?: string
    size?: 'sm' | 'md' | 'lg'
    asForm?: boolean
    editor?: boolean
    editorIcon?: Component
    fillBody?: boolean
    closable?: boolean
    closeOnBackdrop?: boolean
    closeTitle?: string
    zIndex?: number
    allowOverflow?: boolean
  }>(),
  {
    kicker: undefined,
    size: 'md',
    asForm: false,
    editor: false,
    fillBody: false,
    closable: true,
    closeOnBackdrop: true,
    closeTitle: 'Закрыть',
    zIndex: undefined,
    allowOverflow: false,
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'submit'): void
}>()

const resolvedZIndex = computed(() => props.zIndex ?? 'var(--z-modal)')

const titleId = `app-modal-title-${useId().replace(/\W/g, '')}`
const hasTitle = computed(() => props.title.trim().length > 0)

const panelRef = ref<HTMLElement | null>(null)
let openerEl: HTMLElement | null = null

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'

function focusableInside(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  )
}

function trapTab(event: KeyboardEvent) {
  const panel = panelRef.value
  if (!panel) return
  const items = focusableInside(panel)
  if (!items.length) {
    event.preventDefault()
    panel.focus()
    return
  }
  const active = document.activeElement
  const first = items[0]
  const last = items[items.length - 1]
  if (event.shiftKey && (active === first || active === panel)) {
    event.preventDefault()
    last.focus()
    return
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

function handlePanelKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (props.closable) emit('close')
    return
  }
  if (event.key === 'Tab') trapTab(event)
}

const editorViewport = shallowRef<Record<string, string>>({})
function syncViewport() {
  const view = window.visualViewport
  if (!view) return
  editorViewport.value = view.scale === 1
    ? { '--editor-height': `${view.height}px`, '--editor-top': `${view.offsetTop}px` }
    : {}
}

onMounted(() => {
  openerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null
  if (props.editor) {
    syncViewport()
    window.visualViewport?.addEventListener('resize', syncViewport)
    window.visualViewport?.addEventListener('scroll', syncViewport)
  }
  nextTick(() => {
    panelRef.value?.focus()
  })
})

onBeforeUnmount(() => {
  if (props.editor) {
    window.visualViewport?.removeEventListener('resize', syncViewport)
    window.visualViewport?.removeEventListener('scroll', syncViewport)
  }
  const active = document.activeElement
  const focusLeftTheWindow = active && active !== document.body && !panelRef.value?.contains(active)
  if (!focusLeftTheWindow && openerEl?.isConnected) openerEl.focus()
})

function handleBackdrop() {
  if (props.closeOnBackdrop) {
    emit('close')
    return
  }
  panelRef.value?.focus()
}
</script>

<style scoped lang="scss">
.app-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--modal-z-index);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(var(--space-4), env(safe-area-inset-top, 0px))
    max(var(--space-4), env(safe-area-inset-right, 0px))
    max(var(--space-4), env(safe-area-inset-bottom, 0px))
    max(var(--space-4), env(safe-area-inset-left, 0px));
  overflow: hidden;
  background: color-mix(in srgb, var(--color-bg) 54%, transparent);
  -webkit-backdrop-filter: var(--glass-strong-filter);
  backdrop-filter: var(--glass-strong-filter);
}

.app-modal {
  @include surface-panel;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(100%, 520px);
  max-height: min(calc(100dvh - var(--space-8)), 760px);
  min-height: 0;
  overflow: hidden;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);

  &:focus-visible {
    @include focus-ring;
    outline-offset: 3px;
  }

  &.allow-overflow {
    overflow: visible;
  }

  &.size-sm {
    width: min(100%, 390px);
  }

  &.size-lg {
    width: min(100%, 640px);
  }

  &.is-fill {
    width: min(100%, 560px);
    height: min(calc(100dvh - var(--space-8)), 720px);
  }

  &.is-fill .app-modal-header {
    min-height: var(--space-12);
  }
}

.app-modal.is-fill .app-modal-footer {
  display: block;
  min-height: 0;
  padding: var(--space-6);
}

.app-modal-header {
  @include panel-head;
  display: flex;
  align-items: center;
  gap: var(--panel-gap);
  padding: var(--space-6);

  h3 {
    @include text-ellipsis;
    font-size: var(--text-lg);
  }
}

.modal-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  inline-size: var(--space-11);
  block-size: var(--space-11);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}

.app-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
  min-height: calc(var(--space-12) + var(--space-2));
  padding: var(--space-5) var(--space-6);
  border-block-start: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-2) 45%, transparent);
}

.app-modal-footer :deep(.modal-actions) {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-3);
  inline-size: 100%;
  min-inline-size: 0;
}

.app-modal-footer :deep(.modal-actions__danger) {
  margin-inline-end: auto;
  color: var(--color-error);

  &:hover:not(:disabled):not([data-disabled]) {
    color: var(--color-error);
  }
}

.app-modal-footer :deep(.modal-actions__start) {
  margin-inline-end: auto;
}

.title-block {
  display: grid;
  gap: var(--space-1);
  flex: 1;
  min-width: 0;
}

.modal-kicker {
  display: block;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.app-modal-body {
  @include body-text;
  min-height: 0;
  padding: var(--space-6);
  color: var(--color-text-primary);
  overflow-y: auto;
  scrollbar-gutter: stable;

  &.allow-overflow {
    overflow: visible;
  }

  &.is-fill {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0;
  }
}

.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity var(--transition-emphasized);
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

.modal-panel-enter-active,
.modal-panel-leave-active {
  transition:
    opacity var(--transition-emphasized),
    transform var(--transition-emphasized);
}

.modal-panel-enter-from,
.modal-panel-leave-to {
  opacity: 0;
  transform: translateY(18px);
}

@media (prefers-reduced-motion: reduce) {
  .modal-fade-enter-active,
  .modal-fade-leave-active,
  .modal-panel-enter-active,
  .modal-panel-leave-active {
    transition: opacity var(--transition-standard);
  }

  .modal-panel-enter-from,
  .modal-panel-leave-to {
    transform: none;
  }
}

@include tablet {
  .app-modal.size-lg {
    width: min(100%, 560px);
  }

  .app-modal.is-form-sheet {
    max-height: min(calc(100dvh - var(--space-8)), 720px);
  }
}

@include mobile {
  .app-modal-overlay {
    padding: max(var(--space-2), env(safe-area-inset-top, 0px))
      max(var(--space-2), env(safe-area-inset-right, 0px))
      max(var(--space-2), env(safe-area-inset-bottom, 0px))
      max(var(--space-2), env(safe-area-inset-left, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .app-modal-overlay.form-sheet-overlay {
    align-items: flex-end;
    padding: max(var(--space-2), env(safe-area-inset-top, 0px)) 0 0;
  }

  .app-modal.is-form-sheet {
    inline-size: 100%;
    max-inline-size: 100%;
    max-block-size: min(92dvh, 760px);
    border: var(--ui-border);
    border-bottom: none;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    transform-origin: bottom center;
    box-shadow: var(--shadow-lg);

    &.size-sm,
    &.size-lg,
    &.is-fill {
      width: 100%;
      max-width: 100%;
    }

    &.allow-overflow {
      overflow: hidden;
    }
  }

  .app-modal:not(.is-form-sheet) {
    width: min(100%, 520px);
    max-height: min(calc(100dvh - var(--space-4)), 760px);
  }

  .app-modal-header,
  .app-modal-footer {
    padding: var(--space-4);
  }

  .app-modal-header {
    gap: var(--space-3);
  }

  .app-modal.is-form-sheet .app-modal-footer {
    align-items: stretch;
    flex-direction: column;
    padding-bottom: max(var(--space-4), env(safe-area-inset-bottom, 0px));
  }

  .app-modal-footer :deep(.modal-actions) {
    gap: var(--space-2);
  }

  .app-modal-footer :deep(.modal-actions__danger) {
    margin-inline-end: auto;
  }

  .app-modal-footer :deep(.modal-actions > .app-button) {
    padding-inline: var(--space-3);
  }

  .app-modal-body {
    padding: var(--space-4);
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;

    &.allow-overflow {
      overflow-x: hidden;
      overflow-y: auto;
    }

    &.is-fill {
      overflow: hidden;
      padding: 0;
    }
  }

  .app-modal.is-form-sheet.is-fill {
    height: min(92dvh, 760px);
    max-block-size: min(92dvh, 760px);
  }

  .app-modal.is-form-sheet.modal-panel-enter-from,
  .app-modal.is-form-sheet.modal-panel-leave-to {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  @include mobile {
    .app-modal.is-form-sheet.modal-panel-enter-from,
    .app-modal.is-form-sheet.modal-panel-leave-to {
      transform: none;
    }
  }
}

.app-modal-overlay.editor-overlay {
  inset-block: var(--editor-top, 0) auto;
  block-size: var(--editor-height, 100dvh);
  overflow: hidden;
  box-sizing: border-box;

  .app-modal {
    max-block-size: 100%;
  }

  @include mobile {
    padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
  }
}
</style>
