<template>
  <div ref="boardRef" class="collab-board" role="img" aria-label="Общая доска: три гостя двигают карточки целей и ставят отметку о сделанном">
    <GlassCard
      v-for="node in nodes"
      :key="node.key"
      variant="frosted"
      class="collab-board__node"
      :class="`collab-board__node--${node.key}`"
      :data-node="node.key"
    >
      <span class="collab-board__avatar" aria-hidden="true" />
      <span class="collab-board__line collab-board__line--w60" aria-hidden="true" />
      <span class="collab-board__line collab-board__line--w85" aria-hidden="true" />
      <span class="collab-board__line collab-board__line--w40" aria-hidden="true" />
      <span v-if="node.key === 'c'" class="collab-board__badge-wrap" aria-hidden="true">
        <span class="collab-board__ring" data-collab-ring />
        <span class="collab-board__badge" data-collab-badge>
          <PhCheck :size="14" />
        </span>
      </span>
    </GlassCard>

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
import { PhCheck } from '@phosphor-icons/vue'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

const participants = [
  { key: 'anya', name: 'Аня', color: '#22c55e' },
  { key: 'maks', name: 'Макс', color: '#3b82f6' },
  { key: 'dima', name: 'Дима', color: '#f59e0b' },
]

const nodes = [
  { key: 'a' },
  { key: 'b' },
  { key: 'c' },
  { key: 'd' },
] as const

const boardRef = ref<HTMLElement | null>(null)

let scene: { cleanup: () => void; register: () => void } | null = null
let registerScheduled = false

onMounted(() => {
  scene = initScene(boardRef.value)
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
  const badge = board.querySelector<HTMLElement>('[data-collab-badge]')
  const ring = board.querySelector<HTMLElement>('[data-collab-ring]')

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const nodeB = nodeEls.get('b')
  const nodeD = nodeEls.get('d')
  const anya = cursorEls.get('anya')
  const maks = cursorEls.get('maks')
  const dima = cursorEls.get('dima')
  const ready = !!nodeB && !!badge && !!ring && !!anya && !!maks && !!dima

  if (!prefersReduced && ready) {
    const gsap = useGSAP()
    gsap.set(badge, { opacity: 0, scale: 0.6 })
    gsap.set(ring, { opacity: 0, scale: 0.6 })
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
    if (!nodeB || !badge || !ring || !anya || !maks || !dima) return
    const gsap = useGSAP()
    gsap.registerPlugin(ScrollTrigger)
    const matchMedia = gsap.matchMedia()
    matchMedia.add(
      '(prefers-reduced-motion: no-preference)',
      () => {
      const tl = gsap.timeline({
        repeat: -1,
        repeatDelay: 1.5,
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
        tl.to(el, { y: '+=3', duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: 1 }, index * 0.15)
      })

      const anyX = () => nodeB.offsetLeft + nodeB.offsetWidth * 0.45 - anya.offsetLeft
      const anyY = () => nodeB.offsetTop + nodeB.offsetHeight * 0.4 - anya.offsetTop
      tl.to(anya, { x: anyX, y: anyY, duration: 1.3 }, 1.5)

      const nodeC = nodeEls.get('c')
      if (!nodeC) return
      tl.to(maks, { opacity: 1, duration: 0.6 }, 5.9)
      tl.to(
        maks,
        {
          x: () => nodeC.offsetLeft + nodeC.offsetWidth * 0.95 - maks.offsetLeft,
          y: () => nodeC.offsetTop + nodeC.offsetHeight * 0.5 - maks.offsetTop,
          duration: 1.0,
        },
        5.9,
      )
      tl.to(maks, { scale: 0.85, duration: 0.15 }, 6.95)
      tl.to(maks, { scale: 1, duration: 0.15 }, 7.1)

      tl.fromTo(badge, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 7.2)
      tl.fromTo(badge, { scale: 0.6 }, { scale: 1, duration: 0.5, ease: 'back.out(2)' }, 7.2)
      tl.fromTo(ring, { opacity: 1, scale: 0.6 }, { opacity: 0, scale: 1.4, duration: 1.2 }, 7.2)

      tl.to(dima, { opacity: 1, duration: 0.6 }, 8.4)
      tl.to(
        dima,
        {
          x: () => (nodeD ?? nodeEls.get('c'))!.offsetLeft + (nodeD ?? nodeEls.get('c'))!.offsetWidth * 0.2 - dima.offsetLeft,
          y: () => (nodeD ?? nodeEls.get('c'))!.offsetTop + (nodeD ?? nodeEls.get('c'))!.offsetHeight * 0.5 - dima.offsetTop,
          duration: 0.8,
        },
        8.4,
      )

      const center = { x: () => board.clientWidth / 2, y: () => board.clientHeight / 2 }
      ;[anya, maks, dima].forEach((cursor, index) => {
        tl.to(
          cursor,
          { x: () => center.x() - cursor.offsetLeft, y: () => center.y() - cursor.offsetTop, duration: 0.7, ease: 'power1.out' },
          11.0 + index * 0.15,
        )
        tl.to(cursor, { y: '+=4', duration: 0.2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 11.75)
      })

      tl.to(badge, { opacity: 0, duration: 0.6 }, 12.4)
      ;[anya, maks, dima].forEach((cursor) => {
        tl.to(cursor, { x: 0, y: 0, scale: 1, duration: 1.4 }, 12.3)
      })
      tl.to([maks, dima], { opacity: 0, duration: 0.8 }, 12.9)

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

.collab-board__node {
  position: absolute;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  inline-size: clamp(140px, 18vw, 220px);
  will-change: transform;

  &--a {
    left: 6%;
    top: 12%;
  }

  &--b {
    left: 30%;
    top: 52%;
  }

  &--c {
    left: 57%;
    top: 10%;
  }

  &--d {
    left: 78%;
    top: 56%;
  }

  @media (max-width: 767px) {
    &--a {
      left: 4%;
      top: 6%;
    }

    &--b {
      left: 28%;
      top: 40%;
    }

    &--c {
      left: 54%;
      top: 72%;
    }

    &--d {
      display: none;
    }
  }
}

.collab-board__avatar {
  inline-size: var(--space-3);
  block-size: var(--space-3);
  border-radius: var(--radius-full);
  background: var(--color-border);
}

.collab-board__line {
  block-size: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--color-surface-3);

  &--w60 {
    inline-size: 60%;
  }

  &--w85 {
    inline-size: 85%;
  }

  &--w40 {
    inline-size: 40%;
  }
}

.collab-board__badge-wrap {
  position: absolute;
  top: calc(-1 * var(--space-3));
  right: calc(-1 * var(--space-3));
  display: grid;
  pointer-events: none;

  .collab-board__badge,
  .collab-board__ring {
    grid-area: 1 / 1 / 2 / 2;
  }
}

.collab-board__badge {
  display: grid;
  place-items: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-success) 78%, var(--color-surface-1));
  color: var(--color-bg);
  will-change: transform;
}

.collab-board__ring {
  inline-size: var(--space-7);
  block-size: var(--space-7);
  border: 1px solid color-mix(in srgb, var(--color-success) 70%, transparent);
  border-radius: var(--radius-full);
  will-change: transform;
}

.collab-board__cursor {
  position: absolute;
  z-index: 2;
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
