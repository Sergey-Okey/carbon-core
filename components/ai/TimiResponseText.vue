<template>
  <div class="timi-response-text">
    <template v-for="(block, index) in responseBlocks" :key="index">
      <aside v-if="block.kind === 'callout' && block.callout" class="timi-response__callout" :data-tone="block.callout">
        <span class="timi-response__callout-icon" aria-hidden="true"><component :is="callouts[block.callout].icon" :size="18" /></span>
        <div>
          <strong>{{ block.title || callouts[block.callout].label }}</strong>
          <p v-for="(line, i) in block.lines" :key="i"><TimiTextParts :parts="line" /></p>
        </div>
      </aside>
      <h3 v-else-if="block.kind === 'heading'" :class="{ 'is-minor': block.level === 3 }">{{ block.lines[0].map(part => part.text).join('') }}</h3>
      <p v-else-if="block.kind === 'paragraph'"><TimiTextParts :parts="block.lines[0]" /></p>
      <component :is="block.kind === 'ordered' ? 'ol' : 'ul'" v-else class="timi-response__list">
        <li v-for="(line, lineIndex) in block.lines" :key="lineIndex"><TimiTextParts :parts="line" /></li>
      </component>
    </template>
  </div>
</template>

<script setup lang="ts">
import Info from 'lucide-vue-next/dist/esm/icons/info.js'
import Lightbulb from 'lucide-vue-next/dist/esm/icons/lightbulb.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import AlertTriangle from 'lucide-vue-next/dist/esm/icons/triangle-alert.js'
import CheckCircle from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import TimiTextParts from './TimiTextParts.vue'
import { parseTimiResponse } from '~/utils/timiResponseFormat'
import type { TimiSource } from '~/composables/useTimi'

const props = defineProps<{ text: string; sources?: TimiSource[] }>()
const callouts = {
  NOTE: { icon: Info, label: 'Контекст' },
  TIP: { icon: Lightbulb, label: 'Совет' },
  IMPORTANT: { icon: Target, label: 'Главное' },
  CAUTION: { icon: AlertTriangle, label: 'Обрати внимание' },
  SUCCESS: { icon: CheckCircle, label: 'Результат' },
}
const responseBlocks = computed(() => parseTimiResponse(props.text, props.sources?.flatMap(source => [source.url, ...(source.imageUrl ? [source.imageUrl] : [])])))
</script>

<style scoped lang="scss">
.timi-response-text {
  display: grid;
  min-inline-size: 0;
  gap: var(--space-3);
  overflow-wrap: anywhere;

  p, h3, ul, ol { margin: 0; }
  p { line-height: var(--leading-normal); }

  h3 {
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-normal);
    color: var(--color-text-primary);

    &.is-minor { font-size: var(--text-sm); }
  }

  h3:not(:first-child) { margin-block-start: var(--space-2); }

  ul, ol { padding-inline-start: var(--space-5); }
  li + li { margin-block-start: var(--space-2); }
  li::marker { color: var(--color-text-secondary); }
}

.timi-response__callout {
  --callout-tone: var(--color-text-secondary);

  @include card-surface-surface;

  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-2);
  align-items: start;
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  white-space: pre-wrap;

  &-icon {
    @include card-head-icon;
    color: var(--callout-tone);
  }
  strong {
    display: block;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
  }
  p {
    margin-block-start: var(--space-1);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
  }
  &[data-tone="CAUTION"] { --callout-tone: var(--color-error); }
  &[data-tone="SUCCESS"] { --callout-tone: var(--color-success); }
  &[data-tone="NOTE"] { --callout-tone: var(--color-text-secondary); }
}
</style>
