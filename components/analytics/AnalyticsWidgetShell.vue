<template>
  <CardShell
    v-motion="shellMotion"
    class="widget-shell"
    :class="[
      span ? `span-${span}` : null,
      enter ? `enter-${enter}` : null,
      {
        'is-dragging': dragging,
        'is-drop-target': dropTarget,
        'is-fluid': fluid,
        'is-compact-empty': compactEmpty,
      },
    ]"
    variant="surface"
    :title="title"
    :subtitle="subtitle"
    :icon="icon"
    :aside="aside"
    @dragover.prevent="$emit('dragover')"
    @dragenter.prevent="$emit('dragenter')"
    @dragleave="$emit('dragleave', $event)"
    @drop.prevent="$emit('drop')"
  >
    <template v-if="$slots.aside" #aside>
      <slot name="aside" />
    </template>

    <template #actions>
      <AppButton
        v-if="canMoveUp || canMoveDown"
        variant="ghost"
        size="sm"
        icon-only
        class="widget-shell__action widget-shell__move"
        :aria-label="moveUpLabel"
        :disabled="!canMoveUp"
        @click="$emit('moveUp')"
      >
        <ChevronUp :size="16" aria-hidden="true" />
      </AppButton>
      <AppButton
        v-if="canMoveUp || canMoveDown"
        variant="ghost"
        size="sm"
        icon-only
        class="widget-shell__action widget-shell__move"
        :aria-label="moveDownLabel"
        :disabled="!canMoveDown"
        @click="$emit('moveDown')"
      >
        <ChevronDown :size="16" aria-hidden="true" />
      </AppButton>
      <AppButton
        v-if="hideable"
        variant="ghost"
        size="sm"
        icon-only
        class="widget-shell__action widget-shell__hide"
        :aria-label="hideLabel"
        :title="hideLabel"
        @click="$emit('hide')"
      >
        <Minus :size="16" aria-hidden="true" />
      </AppButton>
      <AppButton
        v-if="draggable"
        variant="ghost"
        size="sm"
        icon-only
        class="widget-shell__action widget-shell__drag"
        draggable="true"
        :aria-label="dragLabel"
        :title="dragLabel"
        @dragstart="$emit('dragstart', $event)"
        @dragend="$emit('dragend')"
      >
        <GripVertical :size="16" aria-hidden="true" />
      </AppButton>
    </template>

    <slot />

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </CardShell>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import ChevronUp from 'lucide-vue-next/dist/esm/icons/chevron-up.js'
import Minus from 'lucide-vue-next/dist/esm/icons/minus.js'
import GripVertical from 'lucide-vue-next/dist/esm/icons/grip-vertical.js'
import { springHover } from '~/utils/motionPresets'

export type WidgetEnterMotion =
  | 'fade-up'
  | 'slide-left'
  | 'scale-pop'
  | 'spin-soft'
  | 'expand-blur'
  | 'bounce-in'
  | 'wipe-up'
  | 'slide-right'

withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    aside?: string
    icon?: Component
    draggable?: boolean
    hideable?: boolean
    hideLabel?: string
    dragLabel?: string
    canMoveUp?: boolean
    canMoveDown?: boolean
    moveUpLabel?: string
    moveDownLabel?: string
    dragging?: boolean
    dropTarget?: boolean
    span?: 4 | 6 | 8 | 12 | 1
    enter?: WidgetEnterMotion
    fluid?: boolean
    compactEmpty?: boolean
  }>(),
  {
    subtitle: undefined,
    aside: undefined,
    icon: undefined,
    draggable: true,
    hideable: false,
    hideLabel: 'Скрыть виджет',
    dragLabel: 'Перетащить виджет',
    canMoveUp: false,
    canMoveDown: false,
    moveUpLabel: 'Переместить виджет выше',
    moveDownLabel: 'Переместить виджет ниже',
    dragging: false,
    dropTarget: false,
    span: 6,
    enter: undefined,
    fluid: false,
    compactEmpty: false,
  }
)

const shellMotion = springHover()

defineEmits<{
  dragstart: [event: DragEvent]
  dragend: []
  dragover: []
  dragenter: []
  dragleave: [event: DragEvent]
  drop: []
  hide: []
  moveUp: []
  moveDown: []
}>()
</script>

<style scoped lang="scss">
.widget-shell {
  height: var(--tile-h);
  overflow: hidden;
  box-shadow: var(--shadow-xs);
  transition:
    outline-color var(--transition-standard),
    box-shadow var(--transition-standard),
    opacity var(--transition-standard),
    border-color var(--transition-standard);

  &.span-12 {
    grid-column: span 12;
  }

  &.span-8 {
    grid-column: span 8;
  }

  &.span-6 {
    grid-column: span 6;
  }

  &.span-4 {
    grid-column: span 4;
  }

  &.is-dragging {
    opacity: 0.45;
  }

  &.is-drop-target {
    outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
  }

  &.is-fluid {
    height: var(--tile-h);
    flex: 1 1 auto;
    min-height: 0;
    overflow: visible;
  }

  &.enter-fade-up {
    animation: widget-fade-up var(--transition-emphasized) both;
  }

  &.enter-slide-left {
    animation: widget-slide-left var(--duration-emphasized) var(--ease-emphasized) both;
  }

  &.enter-scale-pop {
    animation: widget-scale-pop var(--transition-emphasized) both;
  }

  &.enter-spin-soft {
    animation: widget-spin-soft var(--duration-widget-reveal) var(--ease-emphasized) both;
  }

  &.enter-expand-blur {
    animation: widget-expand-blur var(--duration-widget-expressive) var(--ease-emphasized) both;
  }

  &.enter-bounce-in {
    animation: widget-bounce-in var(--duration-widget-expressive) var(--ease-widget-bounce) both;
  }

  &.enter-wipe-up {
    animation: widget-wipe-up var(--duration-widget-reveal) var(--ease-emphasized) both;
  }

  &.enter-slide-right {
    animation: widget-slide-right var(--duration-emphasized) var(--ease-emphasized) both;
  }

  &.is-fluid :deep(.card-shell__body) {
    overflow: visible;
  }
}

@keyframes widget-fade-up {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes widget-slide-left {
  from {
    opacity: 0;
    transform: translateX(28px);
  }

  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes widget-scale-pop {
  from {
    opacity: 0;
    transform: scale(0.88);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes widget-spin-soft {
  from {
    opacity: 0;
    transform: rotate(-4deg) scale(0.92);
  }

  to {
    opacity: 1;
    transform: rotate(0) scale(1);
  }
}

@keyframes widget-expand-blur {
  from {
    opacity: 0;
    filter: blur(8px);
    transform: scale(0.94);
  }

  to {
    opacity: 1;
    filter: blur(0);
    transform: scale(1);
  }
}

@keyframes widget-bounce-in {
  0% {
    opacity: 0;
    transform: translateY(24px) scale(0.96);
  }

  60% {
    opacity: 1;
    transform: translateY(-4px) scale(1.02);
  }

  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes widget-wipe-up {
  from {
    opacity: 0;
    clip-path: inset(18% 0 0 0);
    transform: translateY(12px);
  }

  to {
    opacity: 1;
    clip-path: inset(0 0 0 0);
    transform: translateY(0);
  }
}

@keyframes widget-slide-right {
  from {
    opacity: 0;
    transform: translateX(-28px);
  }

  to {
    opacity: 1;
    transform: translateX(0);
  }
}

// Long widget names stay readable without shrinking icons or touch targets.
.widget-shell :deep(.card-shell__copy h2) {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: break-word;
}
@include desktop {
  .widget-shell.is-compact-empty:not(.is-fluid) {
    height: auto;
    min-block-size: var(--analytics-empty-tile-height);
    align-self: stretch;
  }
}

.widget-shell__move {
  width: var(--space-6);
  height: var(--space-6);
  border-radius: var(--radius-sm);
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  opacity: 0;

  &:disabled {
    cursor: default;

    &:hover {
      background: transparent;
      color: var(--color-text-secondary);
    }
  }
}

.widget-shell__move:focus-visible {
  position: static;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  margin: 0;
  overflow: visible;
  clip-path: none;
  white-space: normal;
  opacity: 1;
}

.widget-shell__action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.widget-shell__hide,
.widget-shell__drag {
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  border-radius: var(--radius-sm);
}

.widget-shell__drag {
  cursor: grab;
  touch-action: none;

  &:active {
    cursor: grabbing;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }
}

@media (max-width: 1100px) {
  .widget-shell.span-12 {
    grid-column: span 6;
  }

  .widget-shell.span-8 {
    grid-column: span 6;
  }

  .widget-shell.span-6,
  .widget-shell.span-4 {
    grid-column: span 3;
  }
}

@include mobile {
  .widget-shell,
  .widget-shell.span-12,
  .widget-shell.span-8,
  .widget-shell.span-6,
  .widget-shell.span-4 {
    grid-column: span 1;
    height: auto;
    min-height: var(--space-16);
  }

  .widget-shell.is-fluid {
    height: auto;
    min-height: var(--space-16);
  }

  .widget-shell__drag {
    display: none;
  }

  .widget-shell__hide {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}

@media (max-width: 420px) {
  .widget-shell,
  .widget-shell.span-12,
  .widget-shell.span-8,
  .widget-shell.span-6,
  .widget-shell.span-4 {
    min-height: var(--space-16);
  }
}
</style>
