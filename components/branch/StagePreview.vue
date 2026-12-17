<template>
  <div class="timi-preview">
    <svg class="timi-preview__edges" aria-hidden="true">
      <StagePulse v-for="ghost in ghosts" :key="ghost.step" :path="ghost.path" />
    </svg>
    <MilestoneNode
      v-for="ghost in ghosts"
      :key="ghost.step"
      class="timi-ghost"
      ghost
      :data="ghost.data"
      :preview="ghost.preview"
      :style="{
        transform: `translate(${ghost.x}px, ${ghost.y}px)`,
        inlineSize: `${ghost.width}px`,
      }"
    />
  </div>
</template>

<script setup lang="ts">
import StagePulse from './StagePulse.vue'
import MilestoneNode from './MilestoneNode.vue'
import { planStageLook } from '~/utils/planLook'
import type { StageFrame, StageChange } from '~/utils/stageContinuation'

const props = defineProps<{ branchId: string; frames: StageFrame[]; items: StageChange[] }>()
// Frames reserve layout space. Use rendered heights for ports, including
// wrapped titles and the extra row on renamed stages, independent of zoom.
const heights = reactive<Record<number, number>>({})
watch(() => props.frames, (frames, _, cleanup) => {
  if (!import.meta.client) return
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      const index = frames.findIndex((frame, i) =>
        entry.target.id === 'node-' + (frame.id ?? 'preview-' + (i - 1)))
      if (index >= 0) heights[index] = entry.borderBoxSize[0]?.blockSize ?? (entry.target as HTMLElement).offsetHeight
    }
  })
  let disposed = false
  cleanup(() => {
    disposed = true
    observer.disconnect()
  })
  nextTick(() => {
    if (disposed || !frames.some(frame => !frame.id)) return
    frames.forEach((frame, i) => {
      const node = document.getElementById('node-' + (frame.id ?? 'preview-' + (i - 1)))
      if (node) observer.observe(node, { box: 'border-box' })
    })
  })
}, { immediate: true, flush: 'post' })
const ghosts = computed(() => props.frames.slice(1).flatMap((frame, i) => {
  if (frame.id) return []
  const source = props.frames[i]
  const x = source.x + source.width
  const y = source.y + (heights[i] ?? source.height) / 2
  const endY = frame.y + (heights[i + 1] ?? frame.height) / 2
  const bend = (x + frame.x) / 2
  const item = props.items[i]
  return [{
    ...frame, step: i + 1,
    preview: { ...item, step: i + 1 },
    data: {
      type: 'milestone' as const, branchId: props.branchId,
      milestone: {
        ...planStageLook(item.title, i), id: 'preview-' + i, name: item.title,
        status: 'pending' as const, taskIds: [], position: { x: frame.x, y: frame.y },
      },
    },
    path: `M${x},${y} C${bend},${y} ${bend},${endY} ${frame.x},${endY}`,
  }]
}))
</script>

<style scoped lang="scss">
.timi-preview {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
}

.timi-preview__edges {
  position: absolute;
  inset: 0;
  overflow: visible;
}

.timi-preview .timi-ghost {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  pointer-events: none;
}
</style>
