<template>
  <div ref="boardRef" class="collab-board" role="group" aria-label="Общая доска: три гостя двигают карточки целей и ставят отметку о сделанном">
    <svg class="collab-board__ropes" aria-hidden="true" focusable="false">
      <g v-for="rope in ropes" :key="rope.key">
        <path class="collab-board__rope-outline" :d="rope.path" />
        <path class="collab-board__rope" :d="rope.path" />
      </g>
    </svg>

    <svg class="collab-board__ports" aria-hidden="true" focusable="false">
      <g v-for="rope in ropes" :key="rope.key">
        <circle :cx="rope.x1" :cy="rope.y1" r="4" />
        <circle :cx="rope.x2" :cy="rope.y2" r="4" />
      </g>
    </svg>

    <BoardNodeCard
      v-for="node in nodes"
      :key="node.key"
      class="collab-board__node"
      :class="{ 'is-open': openStage === node.key, completed: doneFor(node) === node.total }"
      :data-node="node.key"
      :title-text="node.title"
      :details-label="`Задачи этапа «${node.title}»`"
      :details-id="`${detailsId}-${node.key}`"
      :expanded="openStage === node.key"
      :progress-done="doneFor(node)"
      :progress-total="node.total"
      plain-summary
      @pointerenter="enterStage($event, node.key)"
      @pointerleave="leaveStage(node.key)"
      @toggle-details="toggleStage(node.key)"
    >
      <template #icon><component :is="node.icon" :size="17" aria-hidden="true" /></template>
      <template #title>{{ node.title }}</template>
      <template #footer>
        <span class="collab-board__summary">{{ doneFor(node) }} / {{ node.total }} задачи</span>
      </template>
      <template #details>
        <Transition name="collab-tasks">
          <ul v-if="openStage === node.key" :id="`${detailsId}-${node.key}`"
            class="collab-board__task-list" :aria-label="`Задачи этапа «${node.title}»`">
            <li v-for="(task, index) in node.tasks" :key="task" class="collab-board__task-item"
              :class="{ 'is-done': index < doneFor(node) }">
              <span class="collab-board__task-number">{{ index + 1 }}</span>
              <span class="collab-board__task-title">{{ task }}</span>
            </li>
          </ul>
        </Transition>
      </template>
    </BoardNodeCard>

    <div
      v-for="person in participants"
      :key="person.name"
      class="collab-board__cursor"
      :class="`collab-board__cursor--${person.key}`"
      :style="{ '--presence-color': person.color }"
      aria-hidden="true"
    >
      <span class="collab-board__cursor-pointer">
        <svg viewBox="0 0 32 38" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M5.6 4.8C4.35 3.95 2.8 5 3.1 6.45L7.65 31.9C7.95 33.55 10.1 33.9 10.95 32.45L16.95 23.2C17.55 22.3 18.5 21.8 19.6 21.75L27.65 21.6C29.35 21.55 29.9 19.35 28.5 18.4L5.6 4.8Z"
          />
        </svg>
      </span>
      <span class="collab-board__cursor-label">{{ person.name }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import BoardNodeCard from '~/components/branch/BoardNodeCard.vue'
import { onClickOutside, useEventListener, useIntersectionObserver, useResizeObserver } from '@vueuse/core'
import Flag from 'lucide-vue-next/dist/esm/icons/flag.js'
import LayoutTemplate from 'lucide-vue-next/dist/esm/icons/layout-template.js'
import PenLine from 'lucide-vue-next/dist/esm/icons/pen-line.js'
import Rocket from 'lucide-vue-next/dist/esm/icons/rocket.js'

const participants = [
  { key: 'anya', name: 'Аня', color: '#22c55e' },
  { key: 'maks', name: 'Макс', color: '#3b82f6' },
  { key: 'dima', name: 'Дима', color: '#f59e0b' },
]

const nodes = [
  { key: 'a', title: 'Цель', task: 'Запустить лендинг', tasks: ['Согласовать цель', 'Подготовить материалы', 'Опубликовать лендинг'], icon: Flag, done: 1, total: 3 },
  { key: 'b', title: 'Контент', task: 'Подготовить тексты', tasks: ['Собрать черновик', 'Вычитать тексты'], icon: PenLine, done: 1, total: 2 },
  { key: 'c', title: 'Дизайн', task: 'Утвердить макет', tasks: ['Собрать макет', 'Утвердить дизайн'], icon: LayoutTemplate, done: 1, total: 2 },
  { key: 'd', title: 'Релиз', task: 'Проверить на телефоне', tasks: ['Проверить на телефоне', 'Протестировать форму'], icon: Rocket, done: 0, total: 2 },
] as const

const boardRef = ref<HTMLElement | null>(null)
const stageComplete = ref(false)

function doneFor(node: typeof nodes[number]) {
  return node.key === 'c' && stageComplete.value ? node.total : node.done
}
type StageKey = typeof nodes[number]['key']
const detailsId = useId()
const hoveredStage = ref<StageKey>()
const pinnedStage = ref<StageKey>()
const openStage = computed(() => hoveredStage.value ?? pinnedStage.value)

function enterStage(event: PointerEvent, stage: StageKey) {
  if (event.pointerType === 'mouse') hoveredStage.value = stage
}

function leaveStage(stage: StageKey) {
  if (hoveredStage.value === stage) hoveredStage.value = undefined
}

function closeStage() {
  hoveredStage.value = undefined
  pinnedStage.value = undefined
}

function toggleStage(stage: StageKey) {
  if (pinnedStage.value === stage) closeStage()
  else pinnedStage.value = stage
}

onClickOutside(boardRef, closeStage)
useEventListener('keydown', (event) => {
  if (event.key === 'Escape' && openStage.value) closeStage()
})
const ropePairs = [['a', 'b'], ['b', 'c'], ['c', 'd']] as const
const ropes = shallowRef<Array<{ key: string; path: string; x1: number; y1: number; x2: number; y2: number }>>([])

function syncRopes() {
  const board = boardRef.value
  if (!board?.isConnected) return
  const origin = board.getBoundingClientRect()
  const cards = new Map(
    Array.from(board.querySelectorAll<HTMLElement>('[data-node]'), card => [card.dataset.node, card.getBoundingClientRect()] as const),
  )
  const next = ropePairs.flatMap(([from, to]) => {
    const source = cards.get(from)
    const target = cards.get(to)
    if (!source?.width || !target?.width) return []
    const horizontal = target.left - source.right > 14
    const direction = target.top >= source.top ? 1 : -1
    const portOffset = 4
    const x1 = Math.round((horizontal ? source.right + portOffset : source.left + source.width / 2) - origin.left)
    const y1 = Math.round((horizontal ? source.top + source.height / 2 : direction > 0 ? source.bottom + portOffset : source.top - portOffset) - origin.top)
    const x2 = Math.round((horizontal ? target.left - portOffset : target.left + target.width / 2) - origin.left)
    const y2 = Math.round((horizontal ? target.top + target.height / 2 : direction > 0 ? target.top - portOffset : target.bottom + portOffset) - origin.top)
    const slack = Math.min(20, Math.max(5, Math.hypot(x2 - x1, y2 - y1) * 0.09))
    const pull = Math.min(94, Math.max(2, Math.abs(horizontal ? x2 - x1 : y2 - y1) * 0.48))
    const path = horizontal
      ? `M${x1} ${y1} C${x1 + pull} ${y1 + slack} ${x2 - pull} ${y2 + slack} ${x2} ${y2}`
      : `M${x1} ${y1} C${x1 + slack} ${y1 + pull * direction} ${x2 + slack} ${y2 - pull * direction} ${x2} ${y2}`
    return [{ key: from + to, path, x1, y1, x2, y2 }]
  })
  if (next.length !== ropes.value.length || next.some((rope, index) => rope.path !== ropes.value[index]?.path)) {
    ropes.value = next
  }
}

const visible = ref(false)
useIntersectionObserver(boardRef, ([entry]) => {
  visible.value = !!entry?.isIntersecting
}, { rootMargin: '-8% 0px' })

let stopScene: (() => void) | undefined
let updateTargets: (() => void) | undefined

const boardElements = computed(() => {
  const board = boardRef.value
  return board ? [board, ...board.querySelectorAll<HTMLElement>('[data-node]')] : []
})

useResizeObserver(boardElements, () => {
  updateTargets?.()
  syncRopes()
})

onMounted(() => {
  const board = boardRef.value
  if (!board) return
  syncRopes()
  const nodes = Array.from(board.querySelectorAll<HTMLElement>('[data-node]'))
  const [, content, design, release] = nodes
  const [anya, maks, dima] = board.querySelectorAll<HTMLElement>('.collab-board__cursor')
  if (!content || !design || !release || !anya || !maks || !dima) return

  const gsap = useGSAP()
  const media = gsap.matchMedia()
  media.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.set([maks, dima], { opacity: 0 })
    const tl = gsap.timeline({
      paused: true,
      repeat: -1,
      repeatDelay: 1.2,
      onRepeat: () => { stageComplete.value = false },
      defaults: { ease: 'power2.inOut' },
    })

    nodes.forEach((el, index) => {
      tl.to(el, { y: 3, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: 1, onUpdate: syncRopes }, index * 0.15)
    })

    // In the narrow layout the release card is hidden. Use the same visible card
    // for both axes and leave room for the participant's entire name tag.
    const moveTo = (cursor: HTMLElement, node: HTMLElement, x: number, y: number, start: number, duration: number) => {
      const target = () => node.offsetWidth ? node : design
      tl.to(cursor, {
        x: () => Math.min(target().offsetLeft + target().offsetWidth * x, board.clientWidth - cursor.offsetWidth) - cursor.offsetLeft,
        y: () => Math.min(target().offsetTop + target().offsetHeight * y, board.clientHeight - cursor.offsetHeight) - cursor.offsetTop,
        duration,
      }, start)
    }

    moveTo(anya, content, 0.60, 0.4, 0.65, 1)
    tl.to(anya, { scale: 0.86, duration: 0.12, yoyo: true, repeat: 1 }, 1.7)
    tl.to(anya, { x: 0, y: 0, opacity: 0, duration: 0.8 }, 4.65)

    tl.to(maks, { opacity: 1, duration: 0.4 }, 2)
    moveTo(maks, design, 0.95, 0.5, 2, 1)
    tl.to(maks, { scale: 0.85, duration: 0.15, yoyo: true, repeat: 1 }, 3.03)
    tl.call(() => { stageComplete.value = true }, [], 3.25)

    tl.to(dima, { opacity: 1, duration: 0.6 }, 3.9)
    moveTo(dima, release, 0.2, 0.5, 3.9, 0.8)
    tl.to(dima, { scale: 0.86, duration: 0.12, yoyo: true, repeat: 1 }, 4.75)
    tl.to(maks, { x: 0, y: 0, opacity: 0, duration: 0.85 }, 5.05)
    tl.to(dima, { x: 0, y: 0, opacity: 0, duration: 0.85 }, 5.55)

    updateTargets = () => {
      const elapsed = tl.totalTime()
      tl.totalTime(0, true).invalidate().totalTime(elapsed, true)
    }
    const stop = watch(visible, active => { tl.paused(!active) }, { immediate: true })
    return () => {
      stop()
      updateTargets = undefined
      stageComplete.value = false
      syncRopes()
    }
  })
  stopScene = () => media.revert()
})

onBeforeUnmount(() => stopScene?.())
</script>

<style scoped lang="scss">
.collab-board {
  position: relative;
  inline-size: 100%;
  min-block-size: clamp(360px, 52svh, 520px);

  &::before {
    content: '';
    position: absolute;
    inset: calc(-1 * var(--space-6));
    z-index: 0;
    background-image: radial-gradient(var(--ui-border-color) 1.5px, transparent 1.5px);
    background-size: 20px 20px;
    mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 78%);
    -webkit-mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 78%);
    pointer-events: none;
  }

  @media (max-width: 767px) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-6);
    min-block-size: 0;
  }
}

.collab-board__ropes,
.collab-board__ports {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;

  path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

.collab-board__rope-outline {
  stroke: var(--color-bg);
  stroke-width: 4;
}

.collab-board__rope {
  stroke: color-mix(in srgb, var(--color-text-secondary) 62%, var(--color-bg));
  stroke-width: 1.7;
}

.collab-board__ports {
  z-index: 4;
  overflow: visible;

  circle {
    fill: var(--color-success);
    stroke: var(--color-bg);
    stroke-width: 1.25;
  }
}

.collab-board > .collab-board__node {
  --node-pad: clamp(var(--space-2), 1.25vw, var(--space-3));

  position: absolute;
  z-index: 1;
  inline-size: clamp(140px, 18vw, 220px);
  will-change: transform;

  &.is-open { z-index: 3; }

  &[data-node='a'] {
    left: 6%;
    top: 12%;
  }

  &[data-node='b'] {
    left: 30%;
    top: 52%;
  }

  &[data-node='c'] {
    left: 57%;
    top: 10%;
  }

  &[data-node='d'] {
    left: 78%;
    top: 56%;
  }

  @media (max-width: 767px) {
    position: relative;
    inline-size: min(100%, 190px);

    &[data-node='a'] {
      inset: auto;
      justify-self: start;
    }

    &[data-node='b'] {
      inset: auto;
      justify-self: center;
    }

    &[data-node='c'] {
      inset: auto;
      justify-self: end;
    }

    &[data-node='d'] {
      display: none;
    }
  }
}

.collab-board__summary {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.collab-board__task-list {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.collab-board__task-item {
  @include board-task-strip;

  display: grid;
  grid-template-columns: var(--space-3) minmax(0, 1fr);
  column-gap: var(--space-2);
  align-items: center;
  font-size: var(--text-xs);

  &.is-done .collab-board__task-title {
    color: var(--color-text-secondary);
    text-decoration: line-through;
  }

  &.is-done .collab-board__task-number { color: var(--color-success); }
}

.collab-board__task-number {
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  text-align: end;
}

.collab-board__task-title {
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

@media (prefers-reduced-motion: no-preference) {
  .collab-tasks-enter-active,
  .collab-tasks-leave-active {
    transition: opacity var(--transition-standard), translate var(--transition-standard);
  }

  .collab-tasks-enter-from,
  .collab-tasks-leave-to {
    opacity: 0;
    translate: 0 calc(-1 * var(--space-1));
  }
}


.collab-board__cursor {
  position: absolute;
  z-index: 5;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  will-change: transform;
  filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.2));

  &--anya {
    left: 19%;
    top: 30%;
  }

  &--maks {
    left: 74%;
    top: 22%;
  }

  &--dima {
    left: 42%;
    top: 82%;
  }
}

.collab-board__cursor-pointer {
  display: block;
  width: 15px;
  height: 18px;

  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  path {
    fill: var(--presence-color, var(--color-accent));
    stroke: var(--color-bg);
    stroke-linejoin: round;
    stroke-linecap: round;
    stroke-width: 2.4;
  }
}

.collab-board__cursor-label {
  max-width: 120px;
  margin-left: var(--space-2);
  padding: var(--space-1) var(--space-2);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--presence-color, var(--color-accent)) 88%, var(--color-bg));
  color: rgb(255, 255, 255);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
