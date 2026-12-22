<template>
  <section v-if="sources.length" class="timi-sources" aria-label="Источники">
    <h4><BookOpen :size="16" aria-hidden="true" /> Источники</h4>
    <ul>
      <li v-for="source in sources" :key="source.url">
        <a :href="source.url" target="_blank" rel="noopener noreferrer" class="timi-sources__link">
          <Globe :size="18" aria-hidden="true" />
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
  min-inline-size: 0;
  display: grid;
  gap: var(--space-2);

  h4 {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-secondary);
    font-weight: var(--weight-medium);
  }

  ul {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    min-inline-size: 0;
    border: var(--ui-border);
    border-radius: var(--radius-md);
    overflow: hidden;
  }

  a {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    color: var(--color-text-primary);
    text-decoration: none;
    overflow-wrap: anywhere;

    &:hover { background: color-mix(in srgb, var(--color-text-primary) 6%, transparent); }
    &:focus-visible { @include focus-ring; }
  }

  a > svg:first-child { color: var(--timi-accent, var(--color-accent)); }
  span {
    display: grid;
    min-inline-size: 0;
  }
  strong { font-weight: var(--weight-medium); }
  small { color: var(--color-text-secondary); }

  &__image {
    border-block-start: var(--ui-border);
    font-size: var(--text-sm);
  }
}
</style>
