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
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { onClickOutside, useEventListener } from '@vueuse/core'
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

let scene: { cleanup: () => void; register: () => void } | null = null
let registerScheduled = false
let ropeObserver: ResizeObserver | undefined

onMounted(() => {
  const board = boardRef.value
  scene = initScene(board)
  if (board) {
    syncRopes()
    ropeObserver = new ResizeObserver(syncRopes)
    ropeObserver.observe(board)
    board.querySelectorAll<HTMLElement>('[data-node]').forEach(card => ropeObserver?.observe(card))
  }
  scheduleRegister()
})

function scheduleRegister(): void {
  if (registerScheduled) return
  registerScheduled = true
  const afterReady = () => {
    requestAnimationFrame(() => requestAnimationFrame(() => scene?.register()))
  }
  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', afterReady)
  else afterReady()
  if (document.readyState !== 'complete') {
    window.addEventListener('load', () => scene?.register(), { once: true })
  }
}

onBeforeUnmount(() => {
  ropeObserver?.disconnect()
  scene?.cleanup()
  scene = null
})

function initScene(board: HTMLElement | null): { cleanup: () => void; register: () => void } | null {
  if (!board) return null

  const nodeEls = new Map<string, HTMLElement>()
  board.querySelectorAll<HTMLElement>('[data-node]').forEach((el) => {
    nodeEls.set(el.dataset.node as string, el)
  })
  const cursorEls = new Map<string, HTMLElement>()
  board
    .querySelectorAll<HTMLElement>('.collab-board__cursor')
    .forEach((el, index) => cursorEls.set(participants[index].key, el))

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const nodeB = nodeEls.get('b')
  const nodeD = nodeEls.get('d')
  const anya = cursorEls.get('anya')
  const maks = cursorEls.get('maks')
  const dima = cursorEls.get('dima')
  const ready = !!nodeB && !!anya && !!maks && !!dima

  if (!prefersReduced && ready) {
    const gsap = useGSAP()
    gsap.set([maks, dima], { opacity: 0 })
  }

  let revertAnim: (() => void) | null = null
  let registered = false
  const cleanup = () => {
    revertAnim?.()
  }
  if (prefersReduced || !ready) return { cleanup, register: () => {} }

  const register = () => {
    if (registered) return
    registered = true
    if (!nodeB || !anya || !maks || !dima) return
    const gsap = useGSAP()
    gsap.registerPlugin(ScrollTrigger)
    const matchMedia = gsap.matchMedia()
    matchMedia.add(
      '(prefers-reduced-motion: no-preference)',
      () => {
      const tl = gsap.timeline({
        repeat: -1,
        repeatDelay: 1.2,
        onRepeat: () => { stageComplete.value = false },
        defaults: { ease: 'power2.inOut' },
        scrollTrigger: {
          trigger: board,
          start: 'top 85%',
          end: 'bottom 15%',
          toggleActions: 'play pause resume pause',
          invalidateOnRefresh: true,
        },
      })

      const breath = [nodeEls.get('a'), nodeEls.get('b'), nodeEls.get('c'), nodeEls.get('d')]
      breath.forEach((el, index) => {
        if (!el) return
        tl.to(el, { y: '+=3', duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: 1, onUpdate: syncRopes }, index * 0.15)
      })

      const anyX = () => nodeB.offsetLeft + nodeB.offsetWidth * 0.60 - anya.offsetLeft
      const anyY = () => nodeB.offsetTop + nodeB.offsetHeight * 0.4 - anya.offsetTop
      tl.to(anya, { x: anyX, y: anyY, duration: 1.0 }, 0.65)
      tl.to(anya, { scale: 0.86, duration: 0.12, yoyo: true, repeat: 1 }, 1.7)
      tl.to(anya, { x: 0, y: 0, opacity: 0, duration: 0.8 }, 4.65)

      const nodeC = nodeEls.get('c')
      if (!nodeC) return
      tl.to(maks, { opacity: 1, duration: 0.4 }, 2.0)
      tl.to(
        maks,
        {
          x: () => nodeC.offsetLeft + nodeC.offsetWidth * 0.95 - maks.offsetLeft,
          y: () => nodeC.offsetTop + nodeC.offsetHeight * 0.5 - maks.offsetTop,
          duration: 1.0,
        },
        2.0,
      )
      tl.to(maks, { scale: 0.85, duration: 0.15 }, 3.03)
      tl.to(maks, { scale: 1, duration: 0.15 }, 3.18)

      tl.call(() => { stageComplete.value = true }, [], 3.25)

      tl.to(dima, { opacity: 1, duration: 0.6 }, 3.9)
      tl.to(
        dima,
        {
          x: () => (nodeD?.offsetWidth ? nodeD : nodeC).offsetLeft + (nodeD?.offsetWidth ? nodeD : nodeC).offsetWidth * 0.2 - dima.offsetLeft,
          y: () => (nodeD ?? nodeEls.get('c'))!.offsetTop + (nodeD ?? nodeEls.get('c'))!.offsetHeight * 0.5 - dima.offsetTop,
          duration: 0.8,
        },
        3.9,
      )

      tl.to(dima, { scale: 0.86, duration: 0.12, yoyo: true, repeat: 1 }, 4.75)
      tl.to(maks, { x: 0, y: 0, opacity: 0, duration: 0.85 }, 5.05)
      tl.to(dima, { x: 0, y: 0, opacity: 0, duration: 0.85 }, 5.55)

      return () => {
      }
    },
    )

    revertAnim = () => {
      matchMedia.revert()
    }
  }

  return { cleanup, register }
}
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
    min-block-size: 320px;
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
    &[data-node='a'] {
      left: 4%;
      top: 6%;
    }

    &[data-node='b'] {
      left: 28%;
      top: 40%;
    }

    &[data-node='c'] {
      left: 54%;
      top: 72%;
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
