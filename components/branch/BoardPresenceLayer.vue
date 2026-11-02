<template>
  <div v-if="cursorIds.length" class="presence-layer" aria-hidden="true" :style="layerStyle">
    <div v-for="id in cursorIds" :key="id" :ref="(el) => bindCursorEl(id, el)" class="presence-cursor"
      :style="{ '--presence-color': colorOf(id) }">
      <span class="presence-cursor__pointer" aria-hidden="true">
        <svg viewBox="0 0 32 38" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M5.6 4.8C4.35 3.95 2.8 5 3.1 6.45L7.65 31.9C7.95 33.55 10.1 33.9 10.95 32.45L16.95 23.2C17.55 22.3 18.5 21.8 19.6 21.75L27.65 21.6C29.35 21.55 29.9 19.35 28.5 18.4L5.6 4.8Z" />
        </svg>
      </span>
      <span class="presence-cursor__label">{{ nameOf(id) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useVueFlow } from '@vue-flow/core'
import { useSharedBoardSync } from '~/composables/useSharedBoardSync'
import { useBranchesStore } from '~/stores/branches.store'

const FALLBACK_COLORS = ['#ef4444', '#22c55e', '#3b82f6', '#f59e0b', '#a855f7', '#14b8a6']
const STALE_MS = 12_000

type CursorTarget = {
  userId: string
  name: string
  accentColor: string
  x: number
  y: number
}

const sharedSync = useSharedBoardSync()
const branchesStore = useBranchesStore()
const { viewport } = useVueFlow()

const cursorIds = ref<string[]>([])
const names = ref<Record<string, string>>({})
const colors = ref<Record<string, string>>({})
const els = new Map<string, HTMLElement>()
const drawn = new Map<string, { x: number; y: number }>()
let frame = 0
let running = false

const layerStyle = computed(() => {
  const { x, y, zoom } = viewport.value
  return {
    transform: `translate(${x}px, ${y}px) scale(${zoom})`,
  }
})

function fallbackColor(userId: string) {
  let hash = 0
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]
}

function nameOf(id: string) {
  return names.value[id] || 'Участник'
}

function colorOf(id: string) {
  return colors.value[id] || FALLBACK_COLORS[0]
}

function bindCursorEl(id: string, el: unknown) {
  if (el instanceof HTMLElement) els.set(id, el)
  else els.delete(id)
}

function readTargets(): CursorTarget[] {
  const board = branchesStore.getActiveBoard()
  if (!board?.shared) return []

  const cutoff = Date.now() - STALE_MS
  return sharedSync.presenceUsers.value
    .filter((user) => {
      const seen = Date.parse(user.lastSeen || '')
      if (!Number.isFinite(seen) || seen < cutoff) return false
      return (
        typeof user.cursorX === 'number' &&
        typeof user.cursorY === 'number' &&
        Number.isFinite(user.cursorX) &&
        Number.isFinite(user.cursorY)
      )
    })
    .map((user) => ({
      userId: user.userId,
      name: user.name || 'Участник',
      accentColor: user.accentColor || fallbackColor(user.userId),
      x: user.cursorX as number,
      y: user.cursorY as number,
    }))
}

function writeTransform(id: string, x: number, y: number) {
  const el = els.get(id)
  if (!el) return
  el.style.transform = `translate(${x}px, ${y}px)`
}

function stopLoop() {
  running = false
  if (frame) window.cancelAnimationFrame(frame)
  frame = 0
}

function startLoop() {
  if (running) return
  running = true
  frame = window.requestAnimationFrame(tick)
}

function tick() {
  if (!running) return
  const targets = readTargets()
  const seen = new Set<string>()
  const nextIds: string[] = []
  const nextNames: Record<string, string> = {}
  const nextColors: Record<string, string> = { ...colors.value }

  for (const target of targets) {
    seen.add(target.userId)
    nextIds.push(target.userId)
    nextNames[target.userId] = target.name
    nextColors[target.userId] = target.accentColor || fallbackColor(target.userId)
    const prev = drawn.get(target.userId)
    const x = prev ? prev.x + (target.x - prev.x) * 0.28 : target.x
    const y = prev ? prev.y + (target.y - prev.y) * 0.28 : target.y
    drawn.set(target.userId, { x, y })
    writeTransform(target.userId, x, y)
  }

  for (const id of [...drawn.keys()]) {
    if (!seen.has(id)) {
      drawn.delete(id)
      els.delete(id)
    }
  }

  const idsChanged =
    nextIds.length !== cursorIds.value.length ||
    nextIds.some((id, index) => id !== cursorIds.value[index])
  if (idsChanged) cursorIds.value = nextIds

  const namesChanged = nextIds.some((id) => names.value[id] !== nextNames[id])
  if (namesChanged || idsChanged) names.value = nextNames

  const colorsChanged = nextIds.some((id) => colors.value[id] !== nextColors[id])
  if (colorsChanged || idsChanged) colors.value = nextColors

  if (idsChanged) {
    nextTick(() => {
      for (const [id, pos] of drawn) writeTransform(id, pos.x, pos.y)
    })
  }

  if (!targets.length && !drawn.size) {
    stopLoop()
    return
  }

  frame = window.requestAnimationFrame(tick)
}

watch(
  () =>
    [
      branchesStore.activeBoardId,
      branchesStore.getActiveBoard()?.shared,
      ...sharedSync.presenceUsers.value.map((user) => [
        user.userId,
        user.cursorX,
        user.cursorY,
        user.name,
        user.accentColor,
        user.lastSeen,
      ]),
    ] as const,
  () => {
    if (!branchesStore.getActiveBoard()?.shared) {
      cursorIds.value = []
      stopLoop()
      return
    }
    if (readTargets().length) startLoop()
  },
  { flush: 'post' }
)

onMounted(() => {
  if (readTargets().length) startLoop()
})

onBeforeUnmount(() => {
  stopLoop()
  els.clear()
  drawn.clear()
})
</script>

<style scoped lang="scss">
.presence-layer {
  position: absolute;
  inset: 0;
  z-index: 40;
  overflow: visible;
  pointer-events: none;
  transform-origin: 0 0;
}

.presence-cursor {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  will-change: transform;
  filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.2));
}

.presence-cursor__pointer {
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

.presence-cursor__label {
  max-width: 120px;
  margin-left: var(--space-2);
  padding: var(--space-1) var(--space-2);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--presence-color, var(--color-accent)) 88%, #000);
  // Белый, а не --color-bg: фон пилюли — акцент участника, а --color-bg в тёмной теме тёмный и давал 2,96–3,99:1.
  color: rgb(255, 255, 255);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
