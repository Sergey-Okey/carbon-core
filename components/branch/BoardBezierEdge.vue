<template>
  <path class="board-rope-outline" :d="path" aria-hidden="true" />
  <BaseEdge
    :id="id"
    :path="path"
    :style="style"
    :marker-start="markerStart"
    :marker-end="markerEnd"
    :interaction-width="interactionWidth"
  />
  <StagePulse v-if="activeEdges?.has(id) || previewEdges?.has(id)" :path="path" />
</template>

<script setup lang="ts">
import StagePulse from './StagePulse.vue'
import { computed } from 'vue'
import { BaseEdge, useVueFlow, type EdgeProps } from '@vue-flow/core'

const props = defineProps<EdgeProps>()
const activeEdges = inject<Readonly<Ref<Set<string> | undefined>>>('timi-active-edges')
const previewEdges = inject<Readonly<Ref<Set<string>>>>('timi-preview-edges')
const flow = useVueFlow()

const path = computed(() => {
  const dx = props.targetX - props.sourceX
  const dy = props.targetY - props.sourceY
  const distance = Math.hypot(dx, dy)
  const control = Math.min(104, Math.max(10, distance * 0.42))
  const normalX = distance ? -dy / distance : 0
  const normalY = distance ? dx / distance : 1
  const hasReverse = flow.getEdges.value.some(
    (edge) => edge.id !== props.id && edge.source === props.target && edge.target === props.source,
  )
  const curveOffset = hasReverse ? Math.min(18, Math.max(8, distance * 0.075)) : 0
  const sourceVector = sideVector(props.sourcePosition)
  const targetVector = sideVector(props.targetPosition)
  const control1X = props.sourceX + sourceVector.x * control + normalX * curveOffset
  const control1Y = props.sourceY + sourceVector.y * control + normalY * curveOffset
  const control2X = props.targetX + targetVector.x * control + normalX * curveOffset
  const control2Y = props.targetY + targetVector.y * control + normalY * curveOffset

  return `M${props.sourceX},${props.sourceY} C${control1X},${control1Y} ${control2X},${control2Y} ${props.targetX},${props.targetY}`
})

function sideVector(side: EdgeProps['sourcePosition']) {
  if (side === 'left') return { x: -1, y: 0 }
  if (side === 'right') return { x: 1, y: 0 }
  if (side === 'top') return { x: 0, y: -1 }
  return { x: 0, y: 1 }
}
</script>

<style scoped lang="scss">
.board-rope-outline {
  fill: none;
  stroke: var(--color-bg);
  stroke-width: 4;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}
</style>
