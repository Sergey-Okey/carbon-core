<template>
  <div v-if="open" class="attachments">
    <span class="attachments__heading">Вложения</span>
    <input ref="fileInput" type="file" hidden aria-label="Выбрать текстовый файл"
      accept=".txt,.md,.csv,.json" @change="pick($event, 'file')">
    <button type="button" class="attachments__pick" :disabled="loading" @click="fileInput?.click()">
      <Paperclip :size="17" aria-hidden="true" />
      <span>Выбрать текстовый файл<small>TXT, MD, CSV, JSON · до 1600 символов</small></span>
    </button>
    <template v-if="photos">
      <input ref="photoInput" type="file" hidden aria-label="Выбрать фото"
        accept="image/jpeg,image/png" @change="pick($event, 'photo')">
      <button type="button" class="attachments__pick" :disabled="loading" @click="photoInput?.click()">
        <ImageIcon :size="18" aria-hidden="true" />
        <span>Выбрать фото<small>Отправить Тими на анализ</small></span>
      </button>
    </template>
    <div v-if="loading" class="attachments__progress" role="status">
      <span>Читаю файл…</span>
      <progress aria-label="Чтение файла" />
    </div>
  </div>
  <div v-if="attachment" class="attachments__selected">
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
import X from 'lucide-vue-next/dist/esm/icons/x.js'

export type ComposerAttachment =
  | { kind: 'file'; name: string; text: string }
  | { kind: 'photo'; url: string }
</script>

<script setup lang="ts">
const props = defineProps<{ photos: boolean }>()
const attachment = defineModel<ComposerAttachment | null>({ required: true })
const open = defineModel<boolean>('open', { required: true })
const error = defineModel<string>('error', { required: true })
const loading = defineModel<boolean>('loading', { required: true })
const fileInput = ref<HTMLInputElement>()
const photoInput = ref<HTMLInputElement>()

function readPhoto(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

let generation = 0
function invalidate() {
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
      if (!file.size || !['image/png', 'image/jpeg'].includes(file.type)) {
        error.value = 'Не удалось открыть фото.'
        return
      }
      if (file.size > 1_500_000) {
        error.value = 'Фото слишком большое. Попробуйте снимок до 1,5 МБ.'
        return
      }
      const url = await readPhoto(file)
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
      error.value = kind === 'file' ? 'Не удалось прочитать файл.' : 'Не удалось выбрать фото.'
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
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 32%, transparent);
}

.attachments__heading {
  margin: var(--space-2) var(--space-2) var(--space-1);
}

.attachments__pick,
.attachments__remove {
  border-radius: var(--radius-md);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-2) 56%, transparent);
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

.attachments__progress {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);

  progress {
    inline-size: 100%;
    block-size: var(--space-2);
    accent-color: var(--color-accent);
  }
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
