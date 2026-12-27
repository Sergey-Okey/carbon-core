<template>
  <div class="timi-response-text" :class="{ 'is-compact': compact }">
    <template v-for="(block, index) in responseBlocks" :key="index">
      <aside v-if="block.kind === 'callout' && block.callout" class="timi-response__callout" :data-tone="block.callout">
        <span class="timi-response__callout-icon" aria-hidden="true"><component :is="callouts[block.callout].icon" :size="18" /></span>
        <div>
          <strong>{{ block.title || callouts[block.callout].label }}</strong>
          <p v-for="(line, i) in block.lines" :key="i"><TimiTextParts :parts="line" /></p>
        </div>
      </aside>
      <pre v-else-if="block.kind === 'code'" class="timi-response__code"><code>{{ block.lines[0][0].text }}</code></pre>
      <hr v-else-if="block.kind === 'separator'" />
      <h3 v-else-if="block.kind === 'heading'" :class="{ 'is-minor': (block.level ?? 0) >= 3 }">
        <component v-if="headingIcon(block)" :is="headingIcon(block)" :size="17" aria-hidden="true" class="timi-response__heading-icon" />
        <span>{{ block.lines[0].map(part => part.text).join('') }}</span>
      </h3>
      <div v-else-if="block.kind === 'table'" class="timi-response__table-wrap" tabindex="0" role="region" aria-label="Таблица ответа">
        <table>
          <thead><tr><th v-for="(cell, n) in block.columns" :key="n" scope="col"><TimiTextParts :parts="cell" /></th></tr></thead>
          <tbody><tr v-for="(row, n) in block.rows" :key="n"><td v-for="(cell, m) in row" :key="m"><TimiTextParts :parts="cell" /></td></tr></tbody>
        </table>
      </div>
      <p v-else-if="block.kind === 'paragraph'"><TimiTextParts :parts="block.lines[0]" /></p>
      <ol v-else-if="block.kind === 'ordered'" class="timi-response__list" :start="block.start">
        <li v-for="(line, lineIndex) in block.lines" :key="lineIndex"><TimiTextParts :parts="line" /></li>
      </ol>
      <ul v-else class="timi-response__list">
        <li v-for="(line, lineIndex) in block.lines" :key="lineIndex"><TimiTextParts :parts="line" /></li>
      </ul>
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
import { parseTimiResponse, timiHeadingIcon, type TimiResponseBlock } from '~/utils/timiResponseFormat'
import { timiInfoIcon } from '~/utils/timiInfoIcons'
import { readTimiReplyMedia, timiTextWithoutMediaLinks } from '~/utils/timiReplyMedia'
import type { TimiSource } from '~/composables/useTimi'

const props = defineProps<{ text: string; sources?: TimiSource[]; compact?: boolean }>()
const callouts = {
  NOTE: { icon: Info, label: 'Контекст' },
  TIP: { icon: Lightbulb, label: 'Совет' },
  IMPORTANT: { icon: Target, label: 'Главное' },
  CAUTION: { icon: AlertTriangle, label: 'Обрати внимание' },
  SUCCESS: { icon: CheckCircle, label: 'Результат' },
}
const responseBlocks = computed(() => parseTimiResponse(timiTextWithoutMediaLinks(props.text, readTimiReplyMedia(props.sources)), props.sources?.flatMap(source => [source.url, ...(source.imageUrl ? [source.imageUrl] : []), ...(source.videoUrl ? [source.videoUrl] : [])])))
function headingIcon(block: TimiResponseBlock) {
  const name = timiHeadingIcon(block.lines[0].map(part => part.text).join(''))
  return name ? timiInfoIcon(name) : undefined
}
</script>

<style scoped lang="scss">
.timi-response-text {
  display: grid;
  min-inline-size: 0;
  inline-size: min(100%, 72ch);
  gap: var(--space-3);
  overflow-wrap: anywhere;
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);

  p, h3, ul, ol { margin: 0; }
  p { line-height: var(--leading-relaxed); }

  h3 {
    display: flex;
    align-items: flex-start;
    gap: var(--space-1);
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    color: var(--color-text-primary);

    &.is-minor { font-size: var(--text-md); }
  }

  h3:not(:first-child) { margin-block-start: var(--space-3); }
  h3 + p, h3 + ul, h3 + ol { margin-block-start: calc(-1 * var(--space-1)); }

  ul, ol {
    padding-inline-start: var(--space-5);
    line-height: var(--leading-relaxed);
  }
  li { padding-inline-start: var(--space-1); }
  li + li { margin-block-start: var(--space-2); }
  li::marker { color: var(--color-text-secondary); }

  .timi-response__heading-icon {
    color: var(--timi-accent, var(--color-accent));
    flex: none;
    margin-block-start: var(--inline-glyph-optical-offset);
  }
  .timi-response__table-wrap {
    @include hide-scrollbar;
    max-inline-size: 100%;
    min-inline-size: 0;
    overflow-x: auto;
    border: var(--ui-border);
    border-radius: var(--radius-md);
    &:focus-visible { @include focus-ring; }
    table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--text-sm);
      line-height: var(--leading-normal);
    }
    th, td {
      min-inline-size: 94px;
      padding: var(--space-2);
      text-align: start;
      vertical-align: top;
      overflow-wrap: anywhere;
    }
    th {
      font-weight: var(--weight-semibold);
      background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
    }
    td { border-block-start: var(--ui-border); }
  }

  &.is-compact {
    gap: var(--space-2);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    p, ul, ol { line-height: var(--leading-normal); }
    h3 { font-size: var(--text-md); }
    h3.is-minor { font-size: var(--text-sm); }
    h3:not(:first-child) { margin-block-start: var(--space-2); }
  }

  .timi-response__code {
    @include hide-scrollbar;
    margin: 0;
    max-inline-size: 100%;
    overflow-x: auto;
    padding: var(--space-2) var(--space-3);
    border: var(--ui-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    white-space: pre;
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
  }
  hr {
    margin: var(--space-1) 0;
    border: 0;
    border-block-start: var(--ui-border);
  }

  @include mobile {
    inline-size: 100%;
    line-height: var(--leading-relaxed);
  }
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
