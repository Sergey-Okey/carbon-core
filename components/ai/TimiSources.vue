<template>
  <section v-if="sources.length" class="timi-sources" aria-label="Источники">
    <h4><span class="timi-sources__head-icon" aria-hidden="true"><BookOpen :size="16" /></span> Источники</h4>
    <ul>
      <li v-for="source in sources" :key="source.url">
        <a :href="source.url" target="_blank" rel="noopener noreferrer" class="timi-sources__link">
          <span class="timi-sources__icon" aria-hidden="true"><Globe :size="16" /></span>
          <span>
            <strong>{{ source.title }}</strong>
            <small>{{ hostname(source.url) }}</small>
          </span>
          <ArrowUpRight :size="15" aria-hidden="true" />
        </a>
        <a v-if="source.imageUrl" :href="source.imageUrl" target="_blank" rel="noopener noreferrer" class="timi-sources__image">
          <ImageIcon :size="16" aria-hidden="true" /> Изображение на источнике <ArrowUpRight :size="14" aria-hidden="true" />
        </a>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import ArrowUpRight from 'lucide-vue-next/dist/esm/icons/arrow-up-right.js'
import BookOpen from 'lucide-vue-next/dist/esm/icons/book-open.js'
import Globe from 'lucide-vue-next/dist/esm/icons/globe.js'
import ImageIcon from 'lucide-vue-next/dist/esm/icons/image.js'
import { safeTimiSources, type TimiSource } from '~/composables/useTimi'

const props = defineProps<{ items?: TimiSource[] }>()
const sources = computed(() => safeTimiSources(props.items))
function hostname(url: string) {
  try { return new URL(url).hostname } catch { return '' }
}
</script>

<style scoped lang="scss">
.timi-sources {
  @include card-surface-surface;
  min-inline-size: 0;
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2);
  border-radius: var(--radius-lg);

  h4 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-1) var(--space-2) var(--space-2);
    font-size: var(--text-md);
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
  }

  ul {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    min-inline-size: 0;
    overflow: hidden;
    border-block-start: var(--ui-border);
  }

  a {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    min-block-size: var(--touch-target);
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    color: var(--color-text-primary);
    text-decoration: none;
    overflow-wrap: anywhere;

    @media (hover: hover) and (pointer: fine) {
      &:hover { background: var(--color-surface-2); }
    }
    &:focus-visible { @include focus-ring; }
  }

  &__head-icon,
  &__icon { @include card-head-icon; }
  a > svg { color: var(--color-text-secondary); }
  span {
    display: grid;
    min-inline-size: 0;
  }
  strong { font-weight: var(--weight-medium); }
  small {
    @include caption-text;
    color: var(--color-text-secondary);
  }

  &__image {
    border-block-start: var(--ui-border);
    font-size: var(--text-sm);
  }
}
</style>
