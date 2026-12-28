<template>
  <div class="note-editor" :class="{ 'is-empty': isEmpty, 'is-focused': isFocused }" :style="{ minHeight: minHeight }">
    <div class="note-editor__toolbar" role="toolbar" aria-label="Форматирование описания">
      <button type="button" class="note-editor__btn" :class="{ active: states.bold }" :aria-pressed="states.bold" aria-label="Жирный"
        @mousedown.prevent="onToolbarPointer" @click="run('bold')">
        <Bold :size="15" />
      </button>
      <button type="button" class="note-editor__btn" :class="{ active: states.italic }" :aria-pressed="states.italic" aria-label="Курсив"
        @mousedown.prevent="onToolbarPointer" @click="run('italic')">
        <Italic :size="15" />
      </button>
      <span class="note-editor__rule" />
      <button type="button" class="note-editor__btn" :class="{ active: states.ul }" :aria-pressed="states.ul" aria-label="Маркированный список"
        @mousedown.prevent="onToolbarPointer" @click="run('ul')">
        <List :size="15" />
      </button>
      <button type="button" class="note-editor__btn" :class="{ active: states.ol }" :aria-pressed="states.ol" aria-label="Нумерованный список"
        @mousedown.prevent="onToolbarPointer" @click="run('ol')">
        <ListOrdered :size="15" />
      </button>
      <button type="button" class="note-editor__btn" :class="{ active: states.check }" :aria-pressed="states.check" aria-label="Чек-лист"
        @mousedown.prevent="onToolbarPointer" @click="toggleChecklist">
        <ListTodo :size="15" />
      </button>
    </div>

    <div :id="id" ref="surfaceRef" class="note-editor__surface" contenteditable="true" role="textbox"
      aria-multiline="true" :aria-label="label" :data-placeholder="placeholder" @input="onInput"
      @focus="isFocused = true" @blur="onBlur" @keydown="onKeydown" @click="onClick" @mouseup="syncStates"
      @keyup="syncStates" @paste="onPaste" />
  </div>
</template>

<script setup lang="ts">
import Bold from 'lucide-vue-next/dist/esm/icons/bold.js'
import Italic from 'lucide-vue-next/dist/esm/icons/italic.js'
import List from 'lucide-vue-next/dist/esm/icons/list.js'
import ListOrdered from 'lucide-vue-next/dist/esm/icons/list-ordered.js'
import ListTodo from 'lucide-vue-next/dist/esm/icons/list-todo.js';
import { htmlToNote, noteIsEmpty, noteToHtml } from '~/utils/noteMarkup';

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
  surface.innerHTML = noteToHtml(source) || ''
}

function focusSurface() {
  surfaceRef.value?.focus({ preventScroll: true })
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

function activeRange(): Range | null {
  restoreSelection()
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const surface = surfaceRef.value
  if (!surface || !surface.contains(range.commonAncestorContainer)) return null
  return range
}

function nodeElement(node: Node | null | undefined): HTMLElement | null {
  if (!node) return null
  return node instanceof HTMLElement ? node : node.parentElement
}

function currentList(): HTMLElement | null {
  return nodeElement(window.getSelection()?.anchorNode)?.closest('ul, ol') || null
}

function markAncestor(tag: 'strong' | 'em'): HTMLElement | null {
  const surface = surfaceRef.value
  const el = nodeElement(window.getSelection()?.anchorNode)
  if (!surface || !el || !surface.contains(el)) return null
  const found = el.closest(tag)
  return found instanceof HTMLElement && surface.contains(found) ? found : null
}

function unwrapElement(el: HTMLElement) {
  const parent = el.parentNode
  if (!parent) return
  while (el.firstChild) parent.insertBefore(el.firstChild, el)
  parent.removeChild(el)
}

function syncStates() {
  states.bold = !!markAncestor('strong') || !!nodeElement(window.getSelection()?.anchorNode)?.closest('b')
  states.italic = !!markAncestor('em') || !!nodeElement(window.getSelection()?.anchorNode)?.closest('i')
  const list = currentList()
  states.ol = list?.tagName === 'OL'
  states.ul = list?.tagName === 'UL' && list.getAttribute('data-note') !== 'check'
  states.check = list?.getAttribute('data-note') === 'check'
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

function placeCaretIn(node: Node, atEnd = true) {
  const selection = window.getSelection()
  if (!selection) return
  const range = document.createRange()
  range.selectNodeContents(node)
  range.collapse(!atEnd)
  selection.removeAllRanges()
  selection.addRange(range)
  savedRange = range.cloneRange()
}

function toggleInline(tag: 'strong' | 'em') {
  focusSurface()
  const range = activeRange()
  const surface = surfaceRef.value
  if (!surface || !range) return

  const existing =
    nodeElement(range.commonAncestorContainer)?.closest(tag) ||
    nodeElement(range.commonAncestorContainer)?.closest(tag === 'strong' ? 'b' : 'i')
  if (existing instanceof HTMLElement && surface.contains(existing)) {
    unwrapElement(existing)
    emitNote()
    return
  }

  if (range.collapsed) {
    const mark = document.createElement(tag)
    mark.appendChild(document.createTextNode('\u200b'))
    range.insertNode(mark)
    placeCaretIn(mark, true)
    emitNote()
    return
  }

  try {
    const mark = document.createElement(tag)
    range.surroundContents(mark)
    placeCaretIn(mark, true)
  } catch {
    const contents = range.extractContents()
    const mark = document.createElement(tag)
    mark.appendChild(contents)
    range.insertNode(mark)
    placeCaretIn(mark, true)
  }
  emitNote()
}

function unwrapChecks(list: HTMLElement | null) {
  list?.querySelectorAll('li').forEach((item) => {
    item.removeAttribute('data-checked')
    item.querySelectorAll('.note-check').forEach((mark) => mark.remove())
  })
}

function decorateChecks(list: HTMLElement) {
  list.querySelectorAll(':scope > li').forEach((item) => {
    if (!(item instanceof HTMLElement)) return
    if (!item.querySelector('.note-check')) {
      item.insertAdjacentHTML(
        'afterbegin',
        '<span class="note-check" contenteditable="false" aria-hidden="true"></span>'
      )
    }
    if (!item.hasAttribute('data-checked')) item.setAttribute('data-checked', 'false')
  })
}

function unwrapList(list: HTMLElement) {
  const parent = list.parentNode
  if (!parent) return
  const items = [...list.children].filter(
    (child) => child instanceof HTMLElement && child.tagName === 'LI'
  ) as HTMLElement[]
  items.forEach((li) => {
    const p = document.createElement('p')
      ;[...li.childNodes].forEach((node) => {
        if (node instanceof HTMLElement && node.classList.contains('note-check')) return
        if (node instanceof HTMLElement && (node.tagName === 'UL' || node.tagName === 'OL')) return
        p.appendChild(node)
      })
    if (!p.childNodes.length) p.appendChild(document.createElement('br'))
    parent.insertBefore(p, list)
  })
  list.remove()
}

function currentBlock(): HTMLElement | null {
  const surface = surfaceRef.value
  const el = nodeElement(window.getSelection()?.anchorNode)
  if (!surface || !el || !surface.contains(el)) return null
  return el.closest('p, li, div') as HTMLElement | null
}

function ensureEditableBlock() {
  const surface = surfaceRef.value
  if (!surface) return null
  if (!surface.childNodes.length) {
    const p = document.createElement('p')
    p.appendChild(document.createElement('br'))
    surface.appendChild(p)
    placeCaretIn(p, false)
    return p
  }
  return currentBlock()
}

function toggleList(kind: 'ul' | 'ol' | 'check') {
  focusSurface()
  restoreSelection()
  const surface = surfaceRef.value
  if (!surface) return

  const list = currentList()
  const sameUl = kind === 'ul' && list?.tagName === 'UL' && list.getAttribute('data-note') !== 'check'
  const sameOl = kind === 'ol' && list?.tagName === 'OL'
  const sameCheck = kind === 'check' && list?.getAttribute('data-note') === 'check'

  if (sameUl || sameOl || sameCheck) {
    if (list) unwrapList(list)
    emitNote()
    return
  }

  if (list) {
    const next = document.createElement(kind === 'ol' ? 'ol' : 'ul')
    if (kind === 'check') next.setAttribute('data-note', 'check')
    while (list.firstChild) next.appendChild(list.firstChild)
    list.replaceWith(next)
    if (kind === 'check') decorateChecks(next)
    else unwrapChecks(next)
    placeCaretIn(next.querySelector('li') || next, true)
    emitNote()
    return
  }

  const block = ensureEditableBlock()
  if (!block || block === surface) return

  const next = document.createElement(kind === 'ol' ? 'ol' : 'ul')
  if (kind === 'check') next.setAttribute('data-note', 'check')
  const li = document.createElement('li')
  if (block.tagName === 'LI') {
    while (block.firstChild) li.appendChild(block.firstChild)
    const parentList = block.parentElement
    parentList?.replaceWith(next)
    next.appendChild(li)
  } else {
    while (block.firstChild) li.appendChild(block.firstChild)
    if (!li.childNodes.length) li.appendChild(document.createElement('br'))
    next.appendChild(li)
    block.replaceWith(next)
  }
  if (kind === 'check') decorateChecks(next)
  placeCaretIn(li, true)
  emitNote()
}

function run(command: 'bold' | 'italic' | 'ul' | 'ol') {
  if (command === 'bold') {
    toggleInline('strong')
    return
  }
  if (command === 'italic') {
    toggleInline('em')
    return
  }
  toggleList(command)
}

function toggleChecklist() {
  toggleList('check')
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

function insertPlainText(text: string) {
  const range = activeRange()
  if (!range) return
  range.deleteContents()
  const node = document.createTextNode(text)
  range.insertNode(node)
  range.setStartAfter(node)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  savedRange = range.cloneRange()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab') {
    event.preventDefault()
    focusSurface()
    restoreSelection()
    insertPlainText('  ')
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
  focusSurface()
  restoreSelection()
  insertPlainText(event.clipboardData?.getData('text/plain') || '')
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
  @include nest-shell(var(--radius-md), var(--space-1), var(--ui-border-width));
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: 420px;
  overflow: hidden;
  gap: var(--space-1);
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;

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
  width: var(--touch-target);
  height: var(--touch-target);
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
  min-height: var(--space-12);
  min-width: 0;
  overflow: auto;
  padding: var(--space-3);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-lg);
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
    margin-bottom: var(--space-1);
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
    margin-top: 0;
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
