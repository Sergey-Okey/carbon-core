<template>
  <div
    class="note-editor"
    :class="{ 'is-empty': isEmpty, 'is-focused': isFocused }"
    :style="{ minHeight: minHeight }"
  >
    <div class="note-editor__toolbar" role="toolbar" aria-label="Форматирование описания">
      <button
        type="button"
        class="note-editor__btn"
        :class="{ active: states.bold }"
        aria-label="Жирный"
        @mousedown.prevent="onToolbarPointer"
        @click="run('bold')"
      >
        <Bold :size="15" />
      </button>
      <button
        type="button"
        class="note-editor__btn"
        :class="{ active: states.italic }"
        aria-label="Курсив"
        @mousedown.prevent="onToolbarPointer"
        @click="run('italic')"
      >
        <Italic :size="15" />
      </button>
      <span class="note-editor__rule" />
      <button
        type="button"
        class="note-editor__btn"
        :class="{ active: states.ul }"
        aria-label="Маркированный список"
        @mousedown.prevent="onToolbarPointer"
        @click="run('ul')"
      >
        <List :size="15" />
      </button>
      <button
        type="button"
        class="note-editor__btn"
        :class="{ active: states.ol }"
        aria-label="Нумерованный список"
        @mousedown.prevent="onToolbarPointer"
        @click="run('ol')"
      >
        <ListOrdered :size="15" />
      </button>
      <button
        type="button"
        class="note-editor__btn"
        :class="{ active: states.check }"
        aria-label="Чек-лист"
        @mousedown.prevent="onToolbarPointer"
        @click="toggleChecklist"
      >
        <ListTodo :size="15" />
      </button>
    </div>

    <div
      :id="id"
      ref="surfaceRef"
      class="note-editor__surface"
      contenteditable="true"
      role="textbox"
      aria-multiline="true"
      :aria-label="label"
      :data-placeholder="placeholder"
      @input="onInput"
      @focus="isFocused = true"
      @blur="onBlur"
      @keydown="onKeydown"
      @click="onClick"
      @mouseup="syncStates"
      @keyup="syncStates"
      @paste="onPaste"
    />
  </div>
</template>

<script setup lang="ts">
import { Bold, Italic, List, ListOrdered, ListTodo } from 'lucide-vue-next'
import { htmlToNote, noteIsEmpty, noteToHtml } from '~/utils/noteMarkup'

const props = withDefaults(
  defineProps<{
    modelValue: string
    id?: string
    label?: string
    placeholder?: string
    minHeight?: string
  }>(),
  {
    id: undefined,
    label: 'Описание',
    placeholder: 'Описание',
    minHeight: '168px',
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const surfaceRef = ref<HTMLElement | null>(null)
const isFocused = ref(false)
const states = reactive({ bold: false, italic: false, ul: false, ol: false, check: false })
const isEmpty = computed(() => noteIsEmpty(props.modelValue))
let lastEmitted = props.modelValue
let emitRaf = 0
let savedRange: Range | null = null

function paint(source: string) {
  const surface = surfaceRef.value
  if (!surface) return
  const html = noteToHtml(source)
  surface.innerHTML = html || ''
}

function currentList(): HTMLElement | null {
  const node = window.getSelection()?.anchorNode
  const el = node instanceof HTMLElement ? node : node?.parentElement
  return el?.closest('ul, ol') || null
}

function syncStates() {
  try {
    states.bold = document.queryCommandState('bold')
    states.italic = document.queryCommandState('italic')
  } catch {
    states.bold = false
    states.italic = false
  }
  const list = currentList()
  states.ol = list?.tagName === 'OL'
  states.ul = list?.tagName === 'UL' && list.getAttribute('data-note') !== 'check'
  states.check = list?.getAttribute('data-note') === 'check'
}

function captureSelection() {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    savedRange = null
    return
  }
  const range = selection.getRangeAt(0)
  const surface = surfaceRef.value
  if (!surface || !surface.contains(range.commonAncestorContainer)) {
    savedRange = null
    return
  }
  savedRange = range.cloneRange()
}

function onToolbarPointer() {
  captureSelection()
}

function restoreSelection() {
  if (!savedRange || !surfaceRef.value) return
  const selection = window.getSelection()
  if (!selection) return
  selection.removeAllRanges()
  selection.addRange(savedRange)
}

function emitNote() {
  const surface = surfaceRef.value
  if (!surface) return
  const next = htmlToNote(surface.innerHTML)
  if (next === lastEmitted) {
    syncStates()
    return
  }
  lastEmitted = next
  emit('update:modelValue', next)
  syncStates()
}

function scheduleEmit() {
  if (emitRaf) cancelAnimationFrame(emitRaf)
  emitRaf = requestAnimationFrame(() => {
    emitRaf = 0
    emitNote()
  })
}

function onInput() {
  scheduleEmit()
}

function onBlur() {
  isFocused.value = false
  if (emitRaf) {
    cancelAnimationFrame(emitRaf)
    emitRaf = 0
  }
  emitNote()
}

function focusSurface() {
  surfaceRef.value?.focus({ preventScroll: true })
}

function run(command: 'bold' | 'italic' | 'ul' | 'ol') {
  captureSelection()
  focusSurface()
  restoreSelection()
  const map = {
    bold: 'bold',
    italic: 'italic',
    ul: 'insertUnorderedList',
    ol: 'insertOrderedList',
  } as const
  document.execCommand(map[command])
  if (command === 'ul' || command === 'ol') {
    const list = currentList()
    if (list) list.removeAttribute('data-note')
    unwrapChecks(list)
  }
  emitNote()
}

function unwrapChecks(list: HTMLElement | null) {
  list?.querySelectorAll('li').forEach((item) => {
    item.removeAttribute('data-checked')
    item.querySelectorAll('.note-check').forEach((mark) => mark.remove())
  })
}

function toggleChecklist() {
  captureSelection()
  focusSurface()
  restoreSelection()
  const list = currentList()
  if (list?.getAttribute('data-note') === 'check') {
    list.removeAttribute('data-note')
    unwrapChecks(list)
    emitNote()
    return
  }
  if (!list) document.execCommand('insertUnorderedList')
  const next = currentList()
  if (!next) return
  next.setAttribute('data-note', 'check')
  next.querySelectorAll('li').forEach((item) => {
    if (!item.querySelector('.note-check')) {
      item.insertAdjacentHTML(
        'afterbegin',
        '<span class="note-check" contenteditable="false" aria-hidden="true"></span>'
      )
    }
    if (!item.hasAttribute('data-checked')) item.setAttribute('data-checked', 'false')
  })
  emitNote()
}

function onClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  const mark = target?.closest('.note-check')
  const item = mark?.closest('li')
  if (!item) {
    syncStates()
    return
  }
  event.preventDefault()
  const checked = item.getAttribute('data-checked') === 'true'
  item.setAttribute('data-checked', checked ? 'false' : 'true')
  emitNote()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab') {
    event.preventDefault()
    document.execCommand(event.shiftKey ? 'outdent' : 'indent')
    emitNote()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    run('bold')
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'i') {
    event.preventDefault()
    run('italic')
  }
}

function onPaste(event: ClipboardEvent) {
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') || ''
  document.execCommand('insertText', false, text)
  emitNote()
}

watch(
  () => props.modelValue,
  (value) => {
    if (value === lastEmitted) return
    lastEmitted = value
    if (isFocused.value) return
    paint(value)
  }
)

function flush() {
  if (emitRaf) {
    cancelAnimationFrame(emitRaf)
    emitRaf = 0
  }
  emitNote()
}

onMounted(() => {
  paint(props.modelValue)
})

onBeforeUnmount(() => {
  if (emitRaf) cancelAnimationFrame(emitRaf)
})

defineExpose({ flush })
</script>

<style scoped lang="scss">
.note-editor {
  @include nest-shell(var(--radius-lg), var(--space-1));
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 168px;
  max-height: 420px;
  overflow: hidden;
  resize: vertical;
  gap: var(--space-1);
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;

  &.is-focused {
    border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    box-shadow:
      var(--shadow-sm),
      0 0 0 2px color-mix(in srgb, var(--color-accent) 18%, transparent);
  }
}

.note-editor__toolbar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  margin: calc(var(--nest-pad) * -1) calc(var(--nest-pad) * -1) 0;
  padding: var(--nest-pad);
  border: 0;
  border-bottom: var(--ui-border);
  background: transparent;
}

.note-editor__btn {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-9);
  height: var(--space-9);
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }

  &.active {
    background: color-mix(in srgb, var(--color-accent) 16%, transparent);
    color: var(--color-text-primary);
  }
}

.note-editor__rule {
  width: 1px;
  height: var(--space-5);
  margin-inline: var(--space-1);
  background: var(--ui-border-color);
}

.note-editor__surface {
  @include nest-item;
  flex: 1 1 auto;
  min-height: 96px;
  min-width: 0;
  overflow: auto;
  padding: var(--space-3);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--body-size);
  line-height: var(--body-leading);
  outline: none;

  :deep(p) {
    margin: 0 0 var(--space-2);
  }

  :deep(p:last-child) {
    margin-bottom: 0;
  }

  :deep(strong),
  :deep(b) {
    font-weight: var(--weight-semibold);
  }

  :deep(em),
  :deep(i) {
    font-style: italic;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 var(--space-2);
    padding-inline-start: var(--space-5);
  }

  :deep(li) {
    margin: 0 0 2px;
  }

  :deep(ul[data-note='check']) {
    padding-inline-start: 0;
    list-style: none;
  }

  :deep(ul[data-note='check'] li) {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }

  :deep(.note-check) {
    flex: 0 0 auto;
    width: var(--space-4);
    height: var(--space-4);
    margin-top: 3px;
    border: var(--ui-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    cursor: pointer;
  }

  :deep(li[data-checked='true'] .note-check) {
    border-color: var(--color-accent);
    background: var(--color-accent);
    box-shadow: inset 0 0 0 2px var(--color-surface-1);
  }

  :deep(li[data-checked='true']) {
    color: var(--color-text-muted);
    text-decoration: line-through;
  }
}

.note-editor.is-empty:not(.is-focused) .note-editor__surface:empty::before {
  color: var(--color-text-muted);
  content: attr(data-placeholder);
  pointer-events: none;
}
</style>
