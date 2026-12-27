<template>
  <div v-if="verified.length" class="timi-answer-media">
    <figure v-for="media in verified" :key="media.url" class="timi-answer-media__card">
      <video v-if="media.kind === 'video' && activated.has(media.url) && !failed.has(media.url)"
        :src="media.url" :poster="failedPosters.has(media.url) ? undefined : media.poster" controls muted playsinline preload="metadata"
        class="timi-answer-media__visual" :aria-label="media.title" @error="markFailed(media.url)" />
      <button v-else-if="!failed.has(media.url)" type="button" class="timi-answer-media__visual timi-answer-media__preview"
        :aria-label="media.kind === 'image' ? 'Увеличить изображение: ' + media.title : 'Открыть видеоплеер: ' + media.title"
        @click="openMedia(media, $event)">
        <img v-if="media.kind === 'image' || (media.poster && !failedPosters.has(media.url))" :src="media.kind === 'image' ? media.url : media.poster"
          :alt="media.title" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="markPreviewFailed(media)" />
        <ImageIcon v-else :size="28" aria-hidden="true" class="timi-answer-media__placeholder" />
        <span v-if="media.kind === 'video'" class="timi-answer-media__play" aria-hidden="true"><Play :size="22" /></span>
      </button>
      <div v-else class="timi-answer-media__fallback" role="status">
        Не удалось загрузить {{ media.kind === 'image' ? 'изображение' : 'видео' }}
        <a :href="media.url" target="_blank" rel="noopener noreferrer">Открыть файл</a>
      </div>
      <figcaption class="timi-answer-media__caption">
        <span>{{ media.title }}</span>
        <a :href="media.sourceUrl" target="_blank" rel="noopener noreferrer">Wikimedia <ExternalLink :size="12" aria-hidden="true" /></a>
      </figcaption>
    </figure>

    <dialog ref="viewer" class="timi-answer-media__viewer" aria-label="Просмотр изображения" @close="closeViewer">
      <template v-if="selected">
        <button type="button" class="timi-answer-media__close" aria-label="Закрыть изображение" @click="viewer?.close()"><X :size="20" /></button>
        <img :src="selected.url" :alt="selected.title" referrerpolicy="no-referrer" />
        <p>{{ selected.title }}</p>
        <a :href="selected.sourceUrl" target="_blank" rel="noopener noreferrer">Открыть сведения о файле</a>
      </template>
    </dialog>
  </div>
</template>
<script setup lang="ts">
import Play from 'lucide-vue-next/dist/esm/icons/play.js'
import ImageIcon from 'lucide-vue-next/dist/esm/icons/image.js'
import ExternalLink from 'lucide-vue-next/dist/esm/icons/external-link.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { readTimiReplyMedia, type TimiReplyMedia } from '~/utils/timiReplyMedia'

const props = defineProps<{ sources?: unknown }>()
const verified = computed(() => readTimiReplyMedia(props.sources))
const activated = ref(new Set<string>())
const failed = ref(new Set<string>())
const failedPosters = ref(new Set<string>())
const viewer = ref<HTMLDialogElement>()
const selected = ref<TimiReplyMedia>()
let opener: HTMLButtonElement | null = null

function markFailed(url: string) { failed.value.add(url) }
function markPreviewFailed(media: TimiReplyMedia) {
  if (media.kind === 'video') failedPosters.value.add(media.url)
  else markFailed(media.url)
}
function openMedia(media: TimiReplyMedia, event: MouseEvent) {
  if (media.kind === 'video') {
    // A verified, bounded source is loaded only after explicit user interaction.
    activated.value.add(media.url)
    return
  }
  selected.value = media
  opener = event.currentTarget as HTMLButtonElement
  nextTick(() => viewer.value?.showModal())
}
function closeViewer() {
  selected.value = undefined
  opener?.focus()
  opener = null
}
watch(verified, () => {
  // Replaced answer must not retain an old player or image preview.
  viewer.value?.close()
  activated.value = new Set()
  failed.value = new Set()
  failedPosters.value = new Set()
})
onBeforeUnmount(() => viewer.value?.close())
</script>
<style scoped lang="scss">
.timi-answer-media {
  display: grid;
  min-inline-size: 0;
  inline-size: 100%;
  gap: var(--space-2);
  &__card {
    @include card-surface-surface;
    display: grid;
    gap: var(--space-1);
    min-inline-size: 0;
    margin: 0;
    padding: var(--space-1);
    border-radius: var(--radius-lg);
  }
  &__visual {
    display: grid;
    place-items: center;
    position: relative;
    inline-size: 100%;
    aspect-ratio: 16 / 10;
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    object-fit: contain;
  }
  &__preview {
    padding: 0;
    border: 0;
    cursor: pointer;
  }
  &__visual img {
    inline-size: 100%;
    block-size: 100%;
    max-block-size: 100%;
    object-fit: contain;
  }
  &__play {
    position: absolute;
    display: grid;
    place-items: center;
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
    border-radius: var(--radius-full);
    background-color: var(--timi-accent, var(--color-accent));
    color: var(--timi-accent-ink, var(--color-accent-ink, var(--color-text-inverse)));
  }
  &__placeholder { color: var(--color-text-secondary); }
  &__fallback {
    padding: var(--space-3);
    font-size: var(--text-sm);
    color: var(--color-text-secondary);
  }
  &__caption {
    min-inline-size: 0;
    padding: var(--space-1);
    display: grid;
    gap: calc(var(--space-1) / 2);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
    color: var(--color-text-primary);
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    justify-self: start;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    text-decoration: none;
  }
  a:focus-visible, button:focus-visible { @include focus-ring; }
  &__viewer {
    margin: auto;
    inline-size: min(94dvw, 900px);
    max-block-size: 94dvh;
    overflow: auto;
    padding: var(--space-3);
    background: var(--color-bg);
    color: var(--color-text-primary);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    @include hide-scrollbar;
    &[open] {
      display: grid;
      gap: var(--space-2);
      justify-items: center;
    }
    &::backdrop { background: color-mix(in srgb, var(--color-bg) 80%, transparent); }
    img {
      inline-size: 100%;
      max-block-size: 76dvh;
      object-fit: contain;
    }
    p {
      margin: 0;
      text-align: center;
      font-size: var(--text-sm);
    }
  }
  &__close {
    justify-self: end;
    display: grid;
    place-items: center;
    min-inline-size: var(--touch-target);
    min-block-size: var(--touch-target);
    background: var(--color-surface-1);
    color: var(--color-text-primary);
    border: var(--ui-border);
    border-radius: var(--radius-full);
    cursor: pointer;
  }
}
</style>
