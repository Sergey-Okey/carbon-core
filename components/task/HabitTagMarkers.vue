<template>
  <div ref="root" class="habit-tag-markers" aria-label="Теги привычки" role="group" @pointerdown.stop @dragstart.stop.prevent @keydown.esc.stop="hide">
    <button
      v-for="tag in visibleTags"
      :key="tag.id"
      type="button"
      class="habit-tag-marker"
      :style="{ '--marker-color': tag.color || 'var(--color-accent)' }"
      :aria-label="tag.name"
      @pointerenter="showOnHover($event, tag.name)"
      @pointerleave="hideOnLeave"
      @focus="show($event, tag.name)"
      @blur="hide"
      @click.stop="show($event, tag.name, true)"
    >
      <span class="habit-tag-marker__dot" aria-hidden="true" />
    </button>
    <button
      v-if="hiddenTags.length"
      type="button"
      class="habit-tag-marker habit-tag-marker--overflow"
      :aria-label="'Ещё ' + hiddenTags.length + ': ' + hiddenNames"
      @pointerenter="showOnHover($event, hiddenNames)"
      @pointerleave="hideOnLeave"
      @focus="show($event, hiddenNames)"
      @blur="hide"
      @click.stop="show($event, hiddenNames, true)"
    >+{{ hiddenTags.length }}</button>
    <Teleport to="body">
      <div v-if="activeLabel" class="habit-tag-label" role="tooltip" :style="labelStyle">{{ activeLabel }}</div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { TaskTag } from '~/types/task.types'

const props = defineProps<{ tags: TaskTag[] }>()
const root = ref<HTMLElement | null>(null)
const availableWidth = ref(116)
const MAX_SLOTS = 4
const MARKER_WIDTH = 27
const OVERFLOW_WIDTH = 32
const visibleCount = computed(() => {
  const normal = Math.min(MAX_SLOTS, Math.floor(availableWidth.value / MARKER_WIDTH))
  if (props.tags.length <= normal) return props.tags.length
  return Math.max(0, Math.min(MAX_SLOTS - 1, Math.floor((availableWidth.value - OVERFLOW_WIDTH) / MARKER_WIDTH)))
})
const visibleTags = computed(() => props.tags.slice(0, visibleCount.value))
const hiddenTags = computed(() => props.tags.slice(visibleCount.value))
const hiddenNames = computed(() => hiddenTags.value.map(tag => tag.name).join(' · '))
const activeLabel = ref('')
const labelStyle = ref<Record<string, string>>({})
let pinned = false
let observer: ResizeObserver | null = null

function measure() {
  const width = root.value?.clientWidth
  if (!width) return
  availableWidth.value = width
}

function show(event: Event, label: string, keep = false) {
  const element = event.currentTarget as HTMLElement | null
  if (!element || !label) return
  const rect = element.getBoundingClientRect()
  const viewport = window.innerWidth
  const maxWidth = Math.min(240, viewport - 24)
  const left = Math.max(12, Math.min(viewport - maxWidth - 12, rect.left + rect.width / 2 - maxWidth / 2))
  const below = rect.top < 120
  labelStyle.value = { left: left + 'px', top: (below ? rect.bottom + 8 : rect.top - 8) + 'px', maxWidth: maxWidth + 'px', width: maxWidth + 'px', transform: below ? 'none' : 'translateY(-100%)' }
  activeLabel.value = label
  pinned = keep
}

function showOnHover(event: PointerEvent, label: string) {
  if (event.pointerType !== 'touch') show(event, label)
}

function hide() {
  activeLabel.value = ''
  pinned = false
}
function hideOnLeave() {
  if (!pinned) hide()
}
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) hide()
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    if (root.value) observer.observe(root.value)
  }
  measure()
  document.addEventListener('pointerdown', outside, true)
  window.addEventListener('scroll', hide, true)
  window.addEventListener('resize', hide)
})
onUnmounted(() => {
  observer?.disconnect()
  document.removeEventListener('pointerdown', outside, true)
  window.removeEventListener('scroll', hide, true)
  window.removeEventListener('resize', hide)
})
</script>

<style scoped lang="scss">
.habit-tag-markers {
  display: flex;
  flex: 1 1 0;
  align-items: center;
  flex-wrap: nowrap;
  min-inline-size: 32px;
  max-inline-size: 116px;
  gap: var(--space-1);
}

.habit-tag-marker {
  display: grid;
  place-items: center;
  flex: 0 0 23px;
  inline-size: 23px;
  block-size: 28px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  cursor: pointer;

  &:focus-visible { @include focus-ring; }

  &:hover { background: var(--color-surface-2); }
}

.habit-tag-marker__dot {
  inline-size: 9px;
  block-size: 9px;
  border-radius: var(--radius-full);
  background: var(--marker-color);
}

.habit-tag-marker--overflow {
  flex: 0 0 28px;
  inline-size: 28px;
  font: inherit;
  font-size: var(--text-xs);
  white-space: nowrap;
  font-weight: var(--weight-semibold);
}

.habit-tag-label {
  @include ui-overlay-surface;
  position: fixed;
  z-index: var(--z-modal);
  box-sizing: border-box;
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  text-align: center;
  overflow-wrap: anywhere;
  pointer-events: none;
}
</style>