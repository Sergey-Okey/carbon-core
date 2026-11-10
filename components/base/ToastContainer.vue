<template>
  <div class="toast-container" aria-live="polite" aria-relevant="additions">
    <TransitionGroup name="toast">
      <div
        v-for="notif in notifications"
        :key="notif.id"
        class="toast"
        :class="notif.type"
        role="status"
        @click="removeNotification(notif.id)"
      >
        <span class="indicator" aria-hidden="true"></span>
        <span class="message">{{ notif.message }}</span>
        <button
          v-if="notif.action"
          class="toast-action"
          type="button"
          @click.stop="runAction(notif)"
        >
          {{ notif.action.label }}
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import type { ToastNotification } from '~/types/notification.types'

const { notifications, removeNotification } = useNotification()

function runAction(notif: ToastNotification) {
  notif.action?.handler()
  removeNotification(notif.id)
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
    inset-block-start: calc(env(safe-area-inset-top, 0px) + var(--space-1));
    inset-block-end: auto;
    inset-inline: var(--space-2);
    align-items: stretch;
    inline-size: auto;
  }
}

.toast {
  @include surface-panel;
  pointer-events: auto;
  display: grid;
  grid-template-columns: var(--space-1) minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  align-self: flex-end;
  width: fit-content;
  min-inline-size: 168px;
  max-inline-size: 100%;
  min-height: var(--control-height-sm);
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  cursor: pointer;
  transition:
    transform var(--transition-standard),
    border-color var(--transition-standard);
  touch-action: pan-y;

  @include mobile {
    align-self: stretch;
    width: auto;
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-md);
  }

  .indicator {
    width: 5px;
    height: 5px;
    border-radius: var(--radius-full);
  }

  &.success .indicator {
    background: var(--color-success);
  }
  &.warning .indicator {
    background: var(--color-warning);
  }
  &.error .indicator {
    background: var(--color-error);
  }
  &.info .indicator {
    background: var(--color-accent);
  }

  .message {
    min-width: 0;
    font-size: var(--text-sm);
    line-height: var(--leading-tight);
    font-weight: var(--weight-medium);
    overflow-wrap: break-word;
    @include text-clamp(2);
  }

  .toast-action {
    background: var(--color-accent);
    color: var(--color-bg);
    border: none;
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-sm);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    cursor: pointer;
    transition: opacity var(--transition-standard);

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        opacity: 0.8;
      }
    }
  }
}

@media (pointer: coarse), (max-width: 767px) {
  .toast,
  .toast-action {
    min-height: var(--space-11);
  }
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
    transform: translateY(-24px) scale(0.98);
  }
}
</style>
