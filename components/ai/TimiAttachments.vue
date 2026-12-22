<template>
  <div v-if="open && !previewOnly" class="attachments" @keydown.esc.stop="emit('dismiss')">
    <span class="attachments__heading">Вложения</span>
    <input ref="fileInput" type="file" hidden aria-label="Выбрать текстовый файл"
      accept=".txt,.md,.csv,.json" @change="pick($event, 'file')">
    <button type="button" class="attachments__pick" :disabled="loading" @click="fileInput?.click()">
      <LoaderCircle v-if="loading" :size="17" class="attachments__spinner" aria-hidden="true" />
      <Paperclip v-else :size="17" aria-hidden="true" />
      <span>Выбрать текстовый файл<small>TXT, MD, CSV, JSON · до 1600 символов</small></span>
    </button>
    <input v-if="photos" ref="photoInput" type="file" hidden aria-label="Выбрать фото"
      accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.heic,.heif" @change="pick($event, 'photo')">
    <button type="button" class="attachments__pick" :disabled="loading || !photos" @click="photoInput?.click()">
      <ImageIcon :size="18" aria-hidden="true" />
      <span>Выбрать фото<small>{{ photos ? 'Отправить Тими на анализ' : photoReason }}</small></span>
    </button>
    <span v-if="loading" class="sr-only" role="status">Читаю файл…</span>
  </div>
  <div v-if="previewOnly && attachment" class="attachments__selected">
    <template v-if="attachment.kind === 'photo'">
      <img :src="attachment.url" alt="">
      <span>Фото<small>Готово к отправке</small></span>
    </template>
    <template v-else>
      <Paperclip :size="16" aria-hidden="true" />
      <span>{{ attachment.name }}</span>
    </template>
    <button type="button" class="attachments__remove"
      :aria-label="attachment.kind === 'photo' ? 'Убрать фото' : 'Убрать вложение'"
      @click="attachment = null; error = ''">
      <X :size="16" aria-hidden="true" />
    </button>
  </div>
</template>

<script lang="ts">
import ImageIcon from 'lucide-vue-next/dist/esm/icons/image.js'
import Paperclip from 'lucide-vue-next/dist/esm/icons/paperclip.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'

export type ComposerAttachment =
  | { kind: 'file'; name: string; text: string }
  | { kind: 'photo'; url: string }
</script>

<script setup lang="ts">
const props = defineProps<{ photos: boolean; previewOnly?: boolean; photoReason?: string }>()
const emit = defineEmits<{ dismiss: [] }>()
const attachment = defineModel<ComposerAttachment | null>({ required: true })
const open = defineModel<boolean>('open', { required: true })
const error = defineModel<string>('error', { required: true })
const loading = defineModel<boolean>('loading', { required: true })
const fileInput = ref<HTMLInputElement>()
const photoInput = ref<HTMLInputElement>()

function readPhoto(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// JSON/base64 expands by roughly 4/3. Keep the final image below the existing
// 1 MiB edge request limit, even with a long question and JSON overhead.
const MAX_PHOTO_BYTES = 740_000
const MAX_SOURCE_BYTES = 20 * 1024 * 1024

function imageBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
}

async function preparePhoto(file: File) {
  if (file.size <= MAX_PHOTO_BYTES && ['image/jpeg', 'image/png'].includes(file.type)) return readPhoto(file)

  const localUrl = URL.createObjectURL(file)
  const image = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = reject
      image.src = localUrl
    })
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    let scale = Math.min(1, 1500 / Math.max(image.naturalWidth, image.naturalHeight))
    for (let attempt = 0; attempt < 4; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.88, 0.72, 0.56]) {
        const blob = await imageBlob(canvas, quality)
        if (blob?.size && blob.size <= MAX_PHOTO_BYTES) return readPhoto(blob)
      }
      scale *= 0.72
    }
    throw new Error('Could not compress image')
  } finally {
    URL.revokeObjectURL(localUrl)
  }
}
let generation = 0
function invalidate() {
  if (props.previewOnly) return
  generation++
  loading.value = false
}
watch(open, invalidate)
onBeforeUnmount(invalidate)

async function pick(event: Event, kind: 'photo' | 'file') {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || loading.value || !open.value) return
  const current = ++generation
  loading.value = true
  error.value = ''
  try {
    if (kind === 'photo') {
      if (!props.photos) return
      const raster = /^image\/(?:png|jpeg|webp|heic|heif|avif)$/i.test(file.type) ||
        (!file.type && /\.(?:png|jpe?g|webp|heic|heif|avif)$/i.test(file.name))
      if (!file.size || !raster) {
        error.value = 'Выберите фотографию или изображение (JPEG, PNG, WebP, HEIC).'
        return
      }
      if (file.size > MAX_SOURCE_BYTES) {
        error.value = 'Фото больше 20 МБ. Выберите снимок поменьше.'
        return
      }
      const url = await preparePhoto(file)
      if (generation !== current || !props.photos) return
      if (!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)/.test(url)) {
        error.value = 'Не удалось открыть фото.'
        return
      }
      attachment.value = { kind, url }
    } else {
      if (!/\.(?:txt|md|csv|json)$/i.test(file.name)) {
        error.value = 'Выберите текстовый файл: TXT, MD, CSV или JSON.'
        return
      }
      if (file.size > 64 * 1024) {
        error.value = 'Файл больше 64 КБ. Выберите текст поменьше.'
        return
      }
      const text = (await file.text()).trim()
      if (generation !== current) return
      if (!text || text.includes('\u0000')) {
        error.value = 'В файле нет читаемого текста.'
        return
      }
      if (text.length > 1600) {
        error.value = 'Можно приложить до 1600 символов. Сократите файл.'
        return
      }
      attachment.value = { kind, name: file.name.slice(0, 100), text }
    }
    open.value = false
  } catch {
    if (generation === current) {
      error.value = kind === 'file' ? 'Не удалось прочитать файл.' : 'Не удалось обработать фото. Выберите JPEG или PNG.'
    }
  } finally {
    if (generation === current) loading.value = false
  }
}
</script>

<style scoped lang="scss">
.attachments {
  display: grid;
  gap: var(--space-1);
  padding: 0;
  border: 0;
  background: transparent;
}

.attachments__heading {
  margin: var(--space-2) var(--space-2) var(--space-1);
}

.attachments__pick,
.attachments__remove {
  border-radius: var(--radius-md);
  border: 0;
  background: transparent;
  cursor: pointer;
  touch-action: manipulation;

  &:focus-visible { @include input-focus; }
  &:disabled { opacity: 0.55; }
}

.attachments__pick,
.attachments__selected {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-block-size: var(--space-12);
  padding-inline: var(--space-2);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  text-align: start;

  > span {
    flex: 1;
    min-inline-size: 0;
  }
}

.attachments__heading,
.attachments__pick small,
.attachments__selected small {
  display: block;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.attachments__selected {
  min-block-size: var(--space-11);

  img {
    inline-size: var(--space-10);
    block-size: var(--space-10);
    border-radius: var(--radius-xs);
    object-fit: cover;
  }

  > span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.attachments__spinner {
  flex: 0 0 auto;
  color: var(--color-text-secondary);

  @media (prefers-reduced-motion: no-preference) {
    animation: timi-attachment-read 0.75s linear infinite;
  }
}

@keyframes timi-attachment-read {
  to { transform: rotate(1turn); }
}

.attachments__remove {
  display: grid;
  place-items: center;
  inline-size: var(--space-11);
  block-size: var(--space-11);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
}
</style>
