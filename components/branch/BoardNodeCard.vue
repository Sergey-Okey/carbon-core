<template>
  <GlassCard as="article" class="board-node-card nopan" variant="surface" no-padding>
    <div class="node-main">
      <header class="node-header">
        <span class="node-icon" aria-hidden="true"><slot name="icon" /></span>
        <div class="node-title-row"><h4 ref="titleEl" class="node-title" :title="titleHint"><slot name="title" /></h4></div>
        <slot name="status" />
        <div class="node-edit-slot" :class="{ 'can-edit': editLabel }">
          <span class="node-marker" :class="{ 'is-square': markerShape === 'square' }" aria-hidden="true" />
          <AppButton
            v-if="editLabel"
            variant="ghost"
            icon-only
            type="button"
            class="node-action node-edit nodrag"
            :aria-label="editLabel"
            @click.stop="emit('edit')"
          >
            <PenSquare :size="16" aria-hidden="true" />
          </AppButton>
        </div>
      </header>

      <footer v-if="$slots.footer || detailsLabel" class="node-foot" :class="{ 'node-foot--inset': !plainSummary }">
        <div class="node-summary">
          <slot name="footer" />
          <progress v-if="progressTotal" class="node-progress" aria-label="Выполнено задач"
            :value="progressDone" :max="progressTotal" />
        </div>
        <AppButton
          v-if="detailsLabel"
          variant="ghost"
          icon-only
          type="button"
          class="node-action nodrag"
          :aria-label="detailsLabel"
          :aria-expanded="expanded"
          :aria-controls="expanded ? detailsId : undefined"
          @click.stop="emit('toggle-details')"
        >
          <ChevronDown :size="16" :class="{ rotated: expanded }" aria-hidden="true" />
        </AppButton>
      </footer>

      <slot name="details" />
      <slot name="content" />
    </div>
    <slot />
  </GlassCard>
</template>

<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import PenSquare from 'lucide-vue-next/dist/esm/icons/square-pen.js'

const props = withDefaults(defineProps<{
  titleText: string
  markerShape?: 'circle' | 'square'
  editLabel?: string
  detailsLabel?: string
  detailsId?: string
  expanded?: boolean
  plainSummary?: boolean
  progressTotal?: number
  progressDone?: number
}>(), { markerShape: 'circle', progressTotal: 0, progressDone: 0 })
const emit = defineEmits<{ edit: []; 'toggle-details': [] }>()

const titleEl = ref<HTMLElement | null>(null)
const titleHint = ref<string>()

function syncTitleHint() {
  const title = titleEl.value
  titleHint.value = title && title.scrollWidth > title.clientWidth ? props.titleText : undefined
}

useResizeObserver(titleEl, syncTitleHint)
watch(() => props.titleText, syncTitleHint, { flush: 'post' })
</script>

<style scoped lang="scss">
.board-node-card {
  --node-pad: var(--space-3);
  --node-action-size: var(--space-7);
  --node-radius: var(--radius-md);
  @include nest-geometry(var(--node-radius), var(--node-pad), var(--ui-border-width));
  --node-inset-radius: var(--radius-nested);
  --node-tone: var(--node-marker-color, var(--color-accent));
  display: flex;
  flex-direction: column;
  position: relative;
  box-sizing: border-box;
  min-block-size: var(--space-16);
  overflow: visible;
  border: var(--ui-border);
  border-radius: var(--node-radius);
  transition: background var(--transition-standard), border-color var(--transition-standard);

  &.completed { --node-tone: var(--color-success); }

  &.selected {
    border-color: color-mix(in srgb, var(--color-text-secondary) 42%, var(--ui-border-color));
  }

  @media (pointer: coarse) {
    --node-action-size: var(--touch-target);
  }
}

.node-main {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  padding: var(--node-pad);
}

.node-header,
.node-foot {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
}

.node-title-row {
  flex: 1;
  min-inline-size: 0;
}

.node-edit-slot {
  position: relative;
  display: grid;
  flex: 0 0 var(--node-action-size);
  place-items: center;
  inline-size: var(--node-action-size);
  block-size: var(--node-action-size);
}

.node-marker,
.node-edit {
  grid-area: 1 / 1;
}

.node-marker {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--node-tone);
  pointer-events: none;
  transition: opacity var(--transition-standard);
}

.node-marker.is-square { border-radius: calc(var(--space-1) / 2); }

.node-edit-slot.can-edit .node-marker { opacity: 0; }

@media (hover: hover) and (pointer: fine) {
  .node-edit-slot.can-edit .node-marker { opacity: 1; }
  .node-edit {
    opacity: 0;
    pointer-events: none;
  }
  .board-node-card:hover .node-edit,
  .node-edit-slot:focus-within .node-edit {
    opacity: 1;
    pointer-events: auto;
  }
  .board-node-card:hover .node-edit-slot.can-edit .node-marker,
  .node-edit-slot.can-edit:focus-within .node-marker { opacity: 0; }
}

.node-foot--inset { @include board-node-inset; }

.node-summary {
  display: grid;
  flex: 1;
  gap: var(--space-1);
  min-inline-size: 0;
}

.node-icon {
  display: grid;
  flex: 0 0 var(--space-7);
  place-items: center;
  block-size: var(--space-7);
  border-radius: var(--radius-xs);
  color: var(--node-tone);
  background: color-mix(in srgb, currentColor 12%, transparent);
}

.node-title {
  @include text-ellipsis;
  min-inline-size: 0;
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.node-progress {
  display: block;
  appearance: none;
  inline-size: 100%;
  block-size: var(--space-1);
  border: 0;
  border-radius: var(--radius-full);
  overflow: hidden;
  color: var(--node-tone);
  background: var(--ui-border-color);

  &::-webkit-progress-bar { background: transparent; }
  &::-webkit-progress-value { background: currentColor; }
  &::-moz-progress-bar { background: currentColor; }
}

.node-action {
  flex: 0 0 var(--node-action-size);
  inline-size: var(--node-action-size);
  block-size: var(--node-action-size);
  min-block-size: var(--node-action-size);

  .rotated { transform: rotate(180deg); }
}
</style>
