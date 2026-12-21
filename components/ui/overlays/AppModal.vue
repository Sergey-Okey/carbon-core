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
            :role="kind"
            aria-modal="true"
            :aria-labelledby="hasTitle ? titleId : undefined"
            :aria-label="hasTitle ? undefined : title"
            :aria-describedby="describedBy"
            tabindex="-1"
            @submit.prevent="emit('submit')"
            @keydown.stop="handlePanelKeydown"
          >
            <header class="app-modal-header">
              <span v-if="editorIcon" class="modal-icon" aria-hidden="true">
                <component :is="editorIcon" :size="16" />
              </span>
              <div class="title-block">
                <span v-if="kicker" class="modal-kicker">{{ kicker }}</span>
                <h3 :id="titleId" :title="title">{{ title }}</h3>
              </div>
              <AppButton
                v-if="closable"
                size="sm"
                variant="ghost"
                icon-only
                :aria-label="closeTitle"
                @click="emit('close')"
              >
                <X :size="16" aria-hidden="true" />
              </AppButton>
            </header>

            <section
              class="app-modal-body"
              :class="{ 'allow-overflow': allowOverflow, 'is-fill': fillBody }"
            >
              <slot />
            </section>

            <div v-if="$slots.footer" class="app-modal-actions">
              <slot name="footer" />
            </div>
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
    kind?: 'dialog' | 'alertdialog'
    describedBy?: string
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
    kind: 'dialog',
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
  @include ui-overlay-scrim;

  // Only the top dialog should dim the page; a nested dialog must not compound the scrim.
  &:has(~ .app-modal-overlay) {
    background: transparent;
  }
}

.app-modal {
  @include ui-overlay-surface;
  --dialog-inset: var(--space-4);
  --dialog-gap: var(--space-4);
  --control-height-md: var(--space-10);
  --control-height-lg: var(--control-height-md);
  --form-field-gap: var(--dialog-gap);

  display: grid;
  border-radius: var(--radius-md);
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(100%, 30rem);
  max-height: min(calc(100dvh - var(--space-8)), 760px);
  min-height: 0;
  overflow: hidden;

  // Keep the focus cue on the panel quiet; interactive controls retain the accent ring.
  &:focus-visible {
    outline: 1px solid var(--ui-border-color);
    outline-offset: -1px;
  }

  &.allow-overflow {
    overflow: visible;
  }

  &.size-sm {
    width: min(100%, 24rem);
  }

  &.size-lg {
    width: min(100%, 40rem);
  }

  &.is-fill {
    width: min(100%, 560px);
    height: min(calc(100dvh - var(--space-8)), 720px);
  }

  &.is-fill .app-modal-header {
    min-height: var(--space-12);
  }
}

.app-modal-header {
  @include panel-head;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 0;
  padding: var(--space-2) var(--dialog-inset);
  border-block-end: 0;

  h3 {
    @include text-ellipsis;
    font-size: var(--text-lg);
  }
}

.modal-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  color: var(--color-text-secondary);
}

.app-modal-actions {
  --radius-sm: var(--border-radius-xs);

  padding: var(--space-3) var(--dialog-inset) var(--dialog-inset);
}

.app-modal-actions,
.app-modal-actions :deep(.modal-actions) {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: var(--space-2);
  min-inline-size: 0;
}

.app-modal-actions :deep(.modal-actions) { flex: 1 1 100%; }

.app-modal-actions > :deep(.app-button:not(.icon)),
.app-modal-actions :deep(.modal-actions > .app-button:not(.icon)) {
  flex: 1 1 0;
  min-inline-size: min-content;
  white-space: normal;
}

.app-modal-actions :deep(.modal-actions__danger) {
  color: var(--color-error);

  &:hover:not(:disabled):not([data-disabled]) {
    color: var(--color-error);
  }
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
  --radius-md: var(--border-radius-xs);

  min-height: 0;
  padding: var(--space-3) var(--dialog-inset) var(--dialog-inset);
  color: var(--color-text-primary);
  overflow-y: auto;
  scrollbar-gutter: stable;

  // Keep the remaining gap outside the scrollport, even while content is clipped.
  &:has(+ .app-modal-actions):not(.is-fill) {
    padding-block-end: var(--space-1);
  }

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

@include ui-scrim-motion(modal-fade);
@include ui-surface-motion(modal-panel);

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
    align-items: flex-end;
    padding: max(var(--space-2), env(safe-area-inset-top, 0px)) 0 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .app-modal {
    --ui-motion-offset: 0 var(--motion-offset-sheet);
    --control-height-md: var(--touch-target);
    --control-icon-size: var(--touch-target);

    inline-size: 100%;
    max-inline-size: 100%;
    max-block-size: min(92dvh, 760px);
    @include ui-overlay-sheet;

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

  .app-modal-actions, .app-modal:not(:has(.app-modal-actions)) .app-modal-body {
    padding-block-end: max(var(--dialog-inset), env(safe-area-inset-bottom, 0px));
  }

  .app-modal-actions :deep(.app-button:not(.icon)) {
    padding-inline: var(--space-3);
  }

  .app-modal-body {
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

  .app-modal.modal-panel-enter-from,
  .app-modal.modal-panel-leave-to {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  @include mobile {
    .app-modal.modal-panel-enter-from,
    .app-modal.modal-panel-leave-to {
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
