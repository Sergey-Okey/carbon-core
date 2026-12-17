<template>
  <div
    class="toast-container"
    role="status"
    aria-live="polite"
    aria-relevant="additions"
  >
    <TransitionGroup name="toast">
      <div
        v-for="notif in notifications"
        :key="notif.id"
        :ref="bindToastRef(notif.id)"
        class="toast"
        :class="[
          notif.type,
          {
            'is-card': cardToastIds.has(notif.id) || Boolean(notif.state && notif.state.steps.length),
            'is-paused': isToastPaused(notif.id),
          },
        ]"
        :style="progressStyle(notif)"
        @click="removeNotification(notif.id)"
        @mouseenter="pauseToast(notif.id)"
        @mouseleave="resumeToast(notif.id)"
        @focusin="pauseToast(notif.id, 'focus')"
        @focusout="releaseFocus(notif.id, $event)"
        @keydown.esc.stop="removeNotification(notif.id)"
      >
        <span class="toast-type" aria-hidden="true">
          <svg v-if="isTimed(notif)" class="toast-ring" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="toast-ring__track" cx="12" cy="12" r="11" />
            <circle class="toast-ring__value" cx="12" cy="12" r="11" />
          </svg>
          <TimiAvatar v-if="isReminder(notif.title)" />
          <component v-else :is="typeIcons[notif.type]" />
        </span>
        <div class="copy">
          <div
            v-if="notif.title || notif.state?.status || notif.state?.steps.length"
            class="head"
          >
            <span v-if="notif.title || notif.state?.status" class="title">{{ toastTitle(notif.title) ?? notif.state?.status }}</span>
            <span
              v-if="notif.state && notif.state.steps.length"
              class="head-count"
            >
              {{ doneCount(notif) }} из {{ notif.state.steps.length }}
            </span>
          </div>
          <span class="message">{{ notif.message }}</span>
          <div
            v-if="notif.state && notif.state.steps.length"
            class="state"
            aria-hidden="true"
          >
            <span class="steps">
              <span
                v-for="(step, index) in notif.state.steps"
                :key="index"
                class="step"
                :class="step"
              >
                <Check v-if="step === 'done'" :size="10" />
              </span>
            </span>
            <span v-if="notif.title && notif.state.status" class="foot">
              <span class="foot-status">{{ notif.state.status }}</span>
            </span>
          </div>
        </div>
        <button
          v-if="notif.action"
          class="toast-action"
          type="button"
          @click.stop="runAction(notif)"
        >
          {{ notif.action.label }}
        </button>
        <button
          class="toast-close"
          type="button"
          aria-label="Закрыть уведомление"
          @click.stop="removeNotification(notif.id)"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Info from 'lucide-vue-next/dist/esm/icons/info.js'
import AlertTriangle from 'lucide-vue-next/dist/esm/icons/triangle-alert.js'
import XCircle from 'lucide-vue-next/dist/esm/icons/circle-x.js'
import type { NotificationType, ToastNotification } from '~/types/notification.types'

const typeIcons: Record<NotificationType, typeof Check> = {
  success: Check,
  info: Info,
  warning: AlertTriangle,
  error: XCircle,
}

function isReminder(title?: string) {
  return title?.startsWith('Тими · ') || title === 'Напоминание' || title === 'Пропущенное напоминание'
}

function toastTitle(title?: string) {
  return title && isReminder(title) && !title.startsWith('Тими · ') ? `Тими · ${title}` : title
}

const { notifications, removeNotification } = useNotification()
const notificationsStore = useNotificationsStore()
const { pauseToast, resumeToast, isToastPaused } = notificationsStore

type ToastId = ToastNotification['id']

const cardToastIds = reactive(new Set<ToastId>())
const toastIdsByMessage = new WeakMap<Element, ToastId>()
const messageNodesById = new Map<ToastId, Element>()
const toastBinders = new Map<ToastId, (el: unknown) => void>()
let toastResizeObserver: ResizeObserver | null = null

function startToastObserver() {
  if (toastResizeObserver || typeof ResizeObserver === 'undefined') return
  toastResizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const id = toastIdsByMessage.get(entry.target)
      if (!id) continue
      const box = entry.borderBoxSize?.[0]
      const height = box ? box.blockSize : entry.contentRect.height
      const lineHeight = parseFloat(getComputedStyle(entry.target).lineHeight)
      if (!Number.isFinite(lineHeight) || lineHeight <= 0) continue
      if (height > lineHeight * 1.5) cardToastIds.add(id)
      else cardToastIds.delete(id)
    }
  })
}

function bindToast(id: ToastId, el: unknown) {
  const node = el as Element | null
  if (!node) {
    const previous = messageNodesById.get(id)
    if (previous) toastResizeObserver?.unobserve(previous)
    messageNodesById.delete(id)
    cardToastIds.delete(id)
    toastBinders.delete(id)
    return
  }
  startToastObserver()
  const message = node.querySelector('.message')
  if (!message) return
  toastIdsByMessage.set(message, id)
  messageNodesById.set(id, message)
  toastResizeObserver?.observe(message)
}

function bindToastRef(id: ToastId) {
  let binder = toastBinders.get(id)
  if (!binder) {
    binder = (el: unknown) => bindToast(id, el)
    toastBinders.set(id, binder)
  }
  return binder
}

onScopeDispose(() => {
  toastResizeObserver?.disconnect()
  toastResizeObserver = null
})

function runAction(notif: ToastNotification) {
  notif.action?.handler()
  removeNotification(notif.id)
}

function isTimed(notif: ToastNotification) {
  return notif.duration > 0
}

function progressStyle(notif: ToastNotification): Record<string, string> {
  return { '--toast-progress': `${Math.max(0, notif.duration)}ms` }
}

function releaseFocus(id: ToastId, event: FocusEvent) {
  const host = event.currentTarget as Node | null
  const next = event.relatedTarget as Node | null
  if (host && next && host.contains(next)) return
  resumeToast(id, 'focus')
}

function doneCount(notif: ToastNotification) {
  return notif.state?.steps.filter((step) => step === 'done').length ?? 0
}
</script>

<style scoped lang="scss">
.toast-container.toast-container {
  position: fixed;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  pointer-events: none;
  inset-block-end: calc(
    max(var(--board-dock-end), var(--consent-clearance, 0px)) + var(--space-2)
  );
  inset-inline-end: max(var(--space-4), env(safe-area-inset-right, 0px));
  align-items: flex-end;
  inline-size: min(360px, calc(100dvw - var(--space-8)));

  @include mobile {
    inset-block-start: var(
      --app-main-pad-top,
      calc(env(safe-area-inset-top, 0px) + var(--space-11) + var(--space-4))
    );
    inset-block-end: auto;
    inset-inline-start: max(var(--space-3), env(safe-area-inset-left, 0px));
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    align-items: stretch;
    inline-size: auto;
  }
}

.toast {
  @include surface-panel;
  position: relative;
  pointer-events: auto;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  align-self: stretch;
  inline-size: 100%;
  max-inline-size: 100%;
  min-height: var(--touch-target);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  cursor: pointer;
  transition:
    transform var(--transition-standard),
    border-color var(--transition-standard);
  touch-action: pan-y;

  &.is-card {
    align-items: start;
  }

  @include mobile {
    gap: var(--space-2);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
    box-sizing: border-box;
    background: var(--color-surface-2);
    &.is-card .toast-type { margin-block-start: var(--space-2); }
    &.is-card .copy { padding-block: var(--space-1); }
  }

  .toast-type {
    position: relative;
    inline-size: var(--space-6);
    block-size: var(--space-6);
    border-radius: var(--radius-full);
    display: grid;
    place-items: center;

    :deep(svg:not(.toast-ring)) {
      inline-size: var(--space-4);
      block-size: var(--space-4);
    }
  }

  &.success .toast-type {
    color: var(--color-success);
    background: color-mix(in srgb, var(--color-success) 14%, transparent);
  }
  &.warning .toast-type {
    color: var(--color-warning);
    background: color-mix(in srgb, var(--color-warning) 14%, transparent);
  }
  &.error .toast-type {
    color: var(--color-error);
    background: color-mix(in srgb, var(--color-error) 14%, transparent);
  }
  &.info .toast-type {
    color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  }

  .copy {
    display: grid;
    gap: var(--space-1);
    justify-items: start;
    min-width: 0;
    inline-size: 100%;
  }

  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
    inline-size: 100%;
    min-width: 0;
  }

  .title {
    min-width: 0;
    max-inline-size: 100%;
    font-size: var(--text-xs);
    line-height: var(--leading-tight);
    font-weight: var(--weight-semibold);
    color: var(--color-text-secondary);
    @include text-ellipsis;
  }

  &.is-card .title {
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    color: var(--color-text-primary);
  }

  .head-count {
    flex: 0 0 auto;
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    color: var(--color-text-secondary);
    white-space: nowrap;
  }

  .message {
    min-width: 0;
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    font-weight: var(--weight-medium);
    overflow-wrap: anywhere;
    @include text-clamp(4);
  }

  .state {
    display: grid;
    gap: var(--space-2);
    inline-size: 100%;
    margin-block-start: var(--space-1);

    .steps {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      column-gap: var(--space-2);
      row-gap: var(--space-2);
    }

    .step {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      inline-size: var(--space-4);
      block-size: var(--space-4);
      border: var(--ui-border);
      border-radius: var(--radius-full);
      color: var(--color-bg);

      &.done {
        background: var(--color-success);
        border-color: transparent;
      }

      &.current {
        border-color: var(--color-accent);
      }
    }

    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      font-size: var(--text-xs);
      line-height: var(--leading-tight);
      color: var(--color-text-secondary);
      @include text-ellipsis;
    }

    .foot-status {
      min-width: 0;
      font-weight: var(--weight-medium);
      @include text-ellipsis;
    }
  }

  .toast-action {
    grid-row: 2;
    grid-column: 2 / -1;
    justify-self: start;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    background: transparent;
    color: var(--color-accent);
    border: var(--ui-border);
    border-radius: var(--radius-sm);
    padding: var(--space-2) var(--space-3);
    min-height: var(--touch-target);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    cursor: pointer;
    transition: opacity var(--transition-standard);

    &:focus-visible {
      @include focus-ring(var(--focus-ring-shadow), null);
    }

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        opacity: 0.8;
      }
    }
  }

  .toast-close {
    grid-row: 1;
    grid-column: 3;
    display: inline-grid;
    place-items: center;
    flex: 0 0 auto;
    inline-size: var(--space-6);
    block-size: var(--space-6);
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-secondary);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    svg {
      inline-size: var(--space-4);
      block-size: var(--space-4);
    }

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background: color-mix(in srgb, var(--color-accent) 10%, transparent);
        color: var(--color-text-primary);
      }
    }

    &:focus-visible {
      @include focus-ring(var(--focus-ring-shadow), null);
    }

    @media (pointer: coarse) {
      inline-size: var(--touch-target);
      block-size: var(--touch-target);
    }

    @include mobile {
      inline-size: var(--touch-target);
      block-size: var(--touch-target);
    }
  }
}

.toast-ring {
  position: absolute;
  inset: -3px;
  inline-size: calc(100% + 6px);
  block-size: calc(100% + 6px);
  max-inline-size: none;
  max-block-size: none;
  overflow: visible;
  pointer-events: none;
  transform: rotate(-90deg);
}

.toast-ring__track {
  fill: none;
  stroke: color-mix(in srgb, currentColor 18%, transparent);
  stroke-width: 2;
}

.toast-ring__value {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-dasharray: 69.12;
  stroke-dashoffset: 0;
  animation: toast-ring-countdown var(--toast-progress, 0ms) linear forwards;
}

.toast.is-paused .toast-ring__value {
  animation-play-state: paused;
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity var(--transition-emphasized),
    transform var(--transition-emphasized);
}
.toast-move {
  transition: transform var(--transition-standard);
}
.toast-enter-from {
  opacity: 0;
  transform: translateX(18px);
}
.toast-leave-to {
  opacity: 0;
  transform: translateX(18px);
}

@include mobile {
  .toast-enter-active,
  .toast-leave-active {
    transition:
      opacity var(--duration-normal) var(--ease-standard),
      transform var(--duration-slow) var(--ease-emphasized);
  }
  .toast-enter-from,
  .toast-leave-to {
    opacity: 0;
    transform: translateY(calc(-1 * var(--space-3)));
  }
}

@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active,
  .toast-move { transition: none; }
  .toast-ring { display: none; }
}

@keyframes toast-ring-countdown {
  from {
    stroke-dashoffset: 0;
  }

  to {
    stroke-dashoffset: 69.12;
  }
}

@media (prefers-reduced-motion: reduce) {
  .toast-enter-from,
  .toast-leave-to {
    transform: none;
  }
  .toast-move {
    transition: none;
  }
  .toast-ring__value {
    animation-timing-function: steps(12, end);
  }
}
</style>
