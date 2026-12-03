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
      <button
        v-if="canMoveUp || canMoveDown"
        type="button"
        class="widget-shell__action widget-shell__move"
        :aria-label="moveUpLabel"
        :disabled="!canMoveUp"
        @click="$emit('moveUp')"
      >
        <ChevronUp :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="canMoveUp || canMoveDown"
        type="button"
        class="widget-shell__action widget-shell__move"
        :aria-label="moveDownLabel"
        :disabled="!canMoveDown"
        @click="$emit('moveDown')"
      >
        <ChevronDown :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="hideable"
        type="button"
        class="widget-shell__action widget-shell__hide"
        :aria-label="hideLabel"
        @click="$emit('hide')"
      >
        <EyeOff :size="14" aria-hidden="true" />
      </button>
      <button
        v-if="draggable"
        type="button"
        class="widget-shell__action widget-shell__drag"
        draggable="true"
        :aria-label="dragLabel"
        @dragstart="$emit('dragstart', $event)"
        @dragend="$emit('dragend')"
      >
        <GripVertical :size="16" aria-hidden="true" />
      </button>
    </template>

    <slot />

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </CardShell>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import { ChevronDown, ChevronUp, EyeOff, GripVertical } from 'lucide-vue-next'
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
// Оболочка виджета — это карточка плюс поведение плитки: сетка, перетаскивание,
// скрытие и вход на экран. Всё оформление карточки живёт в CardShell.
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
    animation: widget-spin-soft 650ms var(--ease-emphasized) both;
  }

  &.enter-expand-blur {
    animation: widget-expand-blur 700ms var(--ease-emphasized) both;
  }

  &.enter-bounce-in {
    animation: widget-bounce-in 700ms cubic-bezier(0.34, 1.45, 0.64, 1) both;
  }

  &.enter-wipe-up {
    animation: widget-wipe-up 650ms var(--ease-emphasized) both;
  }

  &.enter-slide-right {
    animation: widget-slide-right var(--duration-emphasized) var(--ease-emphasized) both;
  }

  // В потоке панели карточка тянется, а тело не режем: содержимое остаётся видимым.
  &.is-fluid :deep(.card-shell__body) {
    overflow: visible;
  }
}

@keyframes widget-fade-up {
  from {
    opacity: 0;
    transform: translateY(18px);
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

// Перемещение не главное действие: 24×24 по минимуму WCAG 2.5.8, появляется
// при наведении или фокусе. На тач-указателе и без hover — видна всегда,
// иначе у пользователя останется только перетаскивание.
.widget-shell__move {
  width: var(--space-6);
  height: var(--space-6);
  border-radius: var(--radius-sm);

  &:disabled {
    cursor: default;

    &:hover {
      background: transparent;
      color: var(--color-text-secondary);
    }
  }
}

@media (hover: hover) and (pointer: fine) {
  .widget-shell__move {
    opacity: 0;
    transition: opacity var(--transition-standard);
  }

  .widget-shell:hover .widget-shell__move,
  .widget-shell:focus-within .widget-shell__move {
    opacity: 1;
  }

  .widget-shell:hover .widget-shell__move:disabled,
  .widget-shell:focus-within .widget-shell__move:disabled {
    opacity: 0.3;
  }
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

@media (max-width: 767px) {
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
    width: var(--space-7);
    height: var(--space-7);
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
