<template>
  <div
    v-if="cursorIds.length"
    class="presence-layer"
    aria-hidden="true"
    :style="layerStyle"
  >
    <div
      v-for="id in cursorIds"
      :key="id"
      :ref="(el) => bindCursorEl(id, el)"
      class="presence-cursor"
      :style="{ '--presence-color': colorOf(id) }"
    >
      <span class="presence-cursor__pointer" />
      <span class="presence-cursor__label">{{ nameOf(id) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useVueFlow } from '@vue-flow/core'
import { useSharedBoardSync } from '~/composables/useSharedBoardSync'

const PRESENCE_COLORS = ['#ef4444', '#22c55e', '#3b82f6', '#f59e0b', '#a855f7', '#14b8a6']

type CursorTarget = {
  userId: string
  name: string
  x: number
  y: number
}

const sharedSync = useSharedBoardSync()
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

function presenceColor(userId: string) {
  let hash = 0
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0
  }
  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length]
}

function nameOf(id: string) {
  return names.value[id] || 'Участник'
}

function colorOf(id: string) {
  return colors.value[id] || PRESENCE_COLORS[0]
}

function bindCursorEl(id: string, el: Element | null) {
  if (el instanceof HTMLElement) els.set(id, el)
  else els.delete(id)
}

function readTargets(): CursorTarget[] {
  return sharedSync.presenceUsers.value
    .filter(
      (user) =>
        typeof user.cursorX === 'number' &&
        typeof user.cursorY === 'number' &&
        Number.isFinite(user.cursorX) &&
        Number.isFinite(user.cursorY)
    )
    .map((user) => ({
      userId: user.userId,
      name: user.name || 'Участник',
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
    if (!nextColors[target.userId]) nextColors[target.userId] = presenceColor(target.userId)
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
    sharedSync.presenceUsers.value.map((user) => [
      user.userId,
      user.cursorX,
      user.cursorY,
      user.name,
    ]),
  () => {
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
  gap: 2px;
  will-change: transform;
}

.presence-cursor__pointer {
  width: 12px;
  height: 12px;
  border: 2px solid #fff;
  border-radius: 2px 10px 10px 10px;
  background: var(--presence-color, var(--color-accent));
  box-shadow: 0 1px 4px color-mix(in srgb, #000 28%, transparent);
  transform: rotate(-12deg);
}

.presence-cursor__label {
  max-width: 120px;
  margin-left: 10px;
  padding: 2px 6px;
  overflow: hidden;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--presence-color, var(--color-accent)) 88%, #111);
  color: #fff;
  font-size: 10px;
  font-weight: var(--weight-medium);
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
  box-shadow: 0 1px 3px color-mix(in srgb, #000 22%, transparent);
}
</style>
