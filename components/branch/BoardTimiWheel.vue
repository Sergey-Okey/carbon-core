<template>
  <span ref="anchor" class="node-wheel-anchor" :class="{ 'opens-left': opensLeft, 'near-top': nearTop }" aria-hidden="true" />
  <Teleport to="body">
  <div
    v-if="placement"
    ref="wheel"
    :style="placement"
    class="node-wheel nodrag nopan"
    :class="{ 'opens-left': opensLeft, 'near-top': nearTop }"
    role="group"
    :aria-label="label"
    @click.stop
    @dblclick.stop
    @pointerdown.stop
    @mousedown.stop
    @keydown.esc.stop="close"
  >
    <AppButton
      variant="ghost"
      icon-only
      type="button"
      class="node-wheel__trigger"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="open ? actionsId : undefined"
      :aria-busy="busy || undefined"
      @click="toggleActions"
    >
      <TimiAvatar ref="orb" :size="24" spin :thinking="busy" />
    </AppButton>

    <Transition name="node-wheel-list" :css="motionAllowed">
      <div v-if="open" :id="actionsId" class="node-wheel__actions" :data-count="visibleActions.length">
        <AppButton
          v-for="(action, index) in visibleActions"
          :key="action.id"
          variant="ghost"
          icon-only
          type="button"
          class="node-wheel__action"
          :data-slot="index"
          :aria-label="action.label"
          :disabled="action.disabled"
          @click.stop="select(action.id)"
        >
          <component :is="action.icon" :size="16" aria-hidden="true" />
        </AppButton>
      </div>
    </Transition>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useVueFlow } from '@vue-flow/core'
import { onClickOutside } from '@vueuse/core'
import type { Component } from 'vue'
import { useTimiThinking } from '~/composables/useTimi'

export type BoardWheelAction = { id: string; label: string; icon: Component; disabled?: boolean }

const props = defineProps<{ label: string; actions: BoardWheelAction[]; working?: boolean }>()
const thinking = useTimiThinking()
const busy = computed(() => props.working || thinking.value)
const emit = defineEmits<{ action: [id: string, opener: HTMLButtonElement] }>()
const wheel = ref<HTMLElement | null>(null)
const anchor = ref<HTMLElement | null>(null)
const placement = shallowRef<{ left: string; top: string; '--node-menu-zoom': number } | null>(null)
const open = ref(false)
const visibleActions = computed(() => props.actions.slice(0, 3))
const orb = ref<{ playBurst: () => void } | null>(null)
const settings = useSettingsStore()
const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const motionAllowed = computed(() => settings.animationsEnabled && !reduceMotion.value)

function toggleActions() {
  orb.value?.playBurst()
  open.value = !open.value
}
const opensLeft = ref(false)
const nearTop = ref(false)

onClickOutside(wheel, () => { open.value = false })
const actionsId = useId()
const { viewport } = useVueFlow()

async function place() {
  const marker = anchor.value
  const node = marker?.closest('.vue-flow__node')
  const board = node?.closest('.vue-flow')
  if (!marker || !node || !board) return

  const bounds = node.getBoundingClientRect()
  const frame = board.getBoundingClientRect()
  const roomOnRight = frame.right - bounds.right
  const roomOnLeft = bounds.left - frame.left
  const size = marker.getBoundingClientRect().width
  nearTop.value = bounds.top - frame.top < size * 1.7
  const roomNeeded = size * 2.1
  opensLeft.value = roomOnRight < roomNeeded && roomOnLeft > roomOnRight
  await nextTick()
  if (anchor.value !== marker || !marker.isConnected) return

  const corner = marker.getBoundingClientRect()
  const centerX = corner.left + corner.width / 2
  const centerY = corner.top + corner.height / 2
  if (centerX < frame.left || centerX > frame.right || centerY < frame.top || centerY > frame.bottom) {
    placement.value = null
    open.value = false
    return
  }

  placement.value = { left: corner.left + 'px', top: corner.top + 'px', '--node-menu-zoom': viewport.value.zoom }
}

function trigger() { return wheel.value?.querySelector<HTMLButtonElement>('.node-wheel__trigger') }

function close() {
  open.value = false
  trigger()?.focus({ preventScroll: true })
}

function select(id: string) {
  const opener = trigger()
  if (!open.value || !opener) return
  emit('action', id, opener)
  open.value = false
  nextTick(() => {
    if (opener.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true })
  })
}

let resizeObserver: ResizeObserver | undefined
let nodeObserver: MutationObserver | undefined
watch(() => [viewport.value.x, viewport.value.y, viewport.value.zoom], place, { flush: 'post' })
onMounted(() => {
  const node = anchor.value?.closest('.vue-flow__node')
  const board = node?.closest('.vue-flow')
  if (node && board) {
    resizeObserver = new ResizeObserver(place)
    resizeObserver.observe(node)
    resizeObserver.observe(board)
    nodeObserver = new MutationObserver(place)
    nodeObserver.observe(node, { attributes: true, attributeFilter: ['style'] })
  }
  void place()
  window.addEventListener('resize', place)
  window.addEventListener('scroll', place, true)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  nodeObserver?.disconnect()
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
})
</script>

<style scoped lang="scss">
.node-wheel,
.node-wheel-anchor {
  --context-trigger-size: var(--space-8);
  --context-action-size: var(--space-7);
  inline-size: var(--context-trigger-size);
  block-size: var(--context-trigger-size);

  @media (pointer: coarse) {
    --context-trigger-size: var(--touch-target);
    --context-action-size: var(--touch-target);
  }
}

.node-wheel-anchor {
  --corner-nudge: calc(var(--node-radius, var(--radius-md)) / 4);
  --corner-x: calc(var(--corner-nudge) + var(--context-trigger-size) / 2);
  position: absolute;
  inset-inline-start: calc(100% - var(--corner-x));
  inset-block-start: calc(var(--corner-nudge) - var(--context-trigger-size) / 2);
  pointer-events: none;

  &.opens-left {
    inset-inline-start: auto;
    inset-inline-end: calc(100% - var(--corner-x));
  }

  &.near-top {
    inset-block-start: var(--space-3);
  }
}

.node-wheel {
  --fan-step: var(--space-2);
  --fan-side: 1;
  position: fixed;
  z-index: calc(var(--z-sticky) + 1);
  pointer-events: none;
  transform: scale(var(--node-menu-zoom, 1));
  transform-origin: 0 0;

  &.opens-left { --fan-side: -1; }

  @media (pointer: coarse) {
    --fan-step: var(--space-3);
  }
}

.node-wheel .node-wheel__trigger,
.node-wheel .node-wheel__action {
  @include ui-matte-surface;
  border: var(--ui-border);
  pointer-events: auto;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      @include ui-matte-surface(var(--color-surface-2));
    }
  }
}

.node-wheel__trigger {
  inline-size: var(--context-trigger-size);
  block-size: var(--context-trigger-size);
  min-block-size: var(--context-trigger-size);
}

.node-wheel__actions {
  position: absolute;
  inset-inline-start: 50%;
  inset-block-start: 50%;
  inline-size: 0;
  block-size: 0;
}

.node-wheel .node-wheel__action {
  /* AppButton scales with transform on :active. Keep its hit area anchored
     between pointerdown and pointerup by positioning the fan independently. */
  position: absolute;
  inset:
    calc(var(--fan-step) * var(--fan-y))
    auto
    auto
    calc(var(--fan-step) * var(--fan-x) * var(--fan-side));
  inline-size: var(--context-action-size);
  block-size: var(--context-action-size);
  min-block-size: var(--context-action-size);
  translate: -50% -50%;

  &[data-slot='0'] { --fan-x: -2; --fan-y: -4; }
  &[data-slot='1'] { --fan-x: 2.5; --fan-y: -3; }
  &[data-slot='2'] { --fan-x: 4; --fan-y: 2; }
}

.node-wheel__actions[data-count='1'] .node-wheel__action {
  --fan-x: 5;
  --fan-y: -1;
}

/* A pair takes opposite sides of the orb instead of using two upper slots. */
.node-wheel__actions[data-count='2'] .node-wheel__action[data-slot='1'] {
  --fan-x: 4;
  --fan-y: 2;
}

.near-top .node-wheel__actions .node-wheel__action {
  &[data-slot='0'] { --fan-x: -4.25; --fan-y: -1; }
  &[data-slot='1'] { --fan-x: 4.25; --fan-y: -1; }
  &[data-slot='2'] { --fan-x: 0; --fan-y: 4.25; }
}

.near-top .node-wheel__actions[data-count='2'] .node-wheel__action[data-slot='1'] { --fan-y: 2; }

.node-wheel-list-enter-active,
.node-wheel-list-leave-active {
  transition: opacity var(--transition-standard);
}

.node-wheel-list-enter-active .node-wheel__action,
.node-wheel-list-leave-active .node-wheel__action {
  transition: scale var(--transition-standard);
}

.node-wheel-list-enter-from,
.node-wheel-list-leave-to {
  opacity: 0;

  .node-wheel__action { scale: 0.75; }
}

.node-wheel-list-leave-active .node-wheel__action { pointer-events: none; }
</style>
