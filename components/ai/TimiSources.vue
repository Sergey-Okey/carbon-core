<template>
  <section v-if="sources.length" class="timi-sources" aria-label="Источники">
    <ul>
      <li v-for="(source, index) in sources" :key="source.url">
        <a :href="source.url" target="_blank" rel="noopener noreferrer"
          class="timi-sources__link" :title="source.title" :aria-label="`Источник ${index + 1}: ${source.title} (${hostname(source.url)})`">
          [{{ index + 1 }}] {{ hostname(source.url) }}
        </a>
        <a v-if="source.imageUrl" :href="source.imageUrl" target="_blank" rel="noopener noreferrer"
          class="timi-sources__image" :title="source.title" :aria-label="`Изображение из источника ${index + 1}: ${source.title}`">
          Изображение [{{ index + 1 }}]
        </a>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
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
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);

  ul,
  li {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    gap: 0 var(--space-2);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  a {
    min-inline-size: 0;
    padding-block: var(--space-1);
    color: inherit;
    text-decoration: none;
    white-space: normal;
    overflow-wrap: anywhere;

    @media (hover: hover) and (pointer: fine) {
      &:hover { color: var(--color-text-primary); }
    }

    &:focus-visible { @include focus-ring; }
  }
}
</style>
