<template>
  <div ref="rootRef" class="task-picker" :class="{ open: isOpen }">
    <button
      type="button"
      class="task-picker__trigger"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="toggle"
    >
      <span class="task-picker__value" :class="{ muted: single && !modelValue.length }">{{ triggerLabel }}</span>
      <ChevronDown :size="16" class="task-picker__arrow" />
    </button>

    <Teleport v-if="isOpen" to="body">
      <div
        ref="menuRef"
        class="task-picker__menu"
        :class="menuPlacement"
        :style="menuStyle"
        role="listbox"
        :aria-multiselectable="!single"
        :aria-label="label"
      >
          <div class="task-picker__search">
            <AppInput
              v-model="query"
              size="lg"
              type="search"
              :placeholder="searchPlaceholder"
              :aria-label="searchPlaceholder"
              @keydown.stop
            />
          </div>

          <div class="task-picker__list" @wheel.stop>
            <button
              v-if="single && allowEmpty"
              type="button"
              class="task-picker__option"
              :class="{ selected: !modelValue.length, 'has-index': numbered }"
              role="option"
              :aria-selected="!modelValue.length"
              @click="clearSelection"
            >
              <span v-if="numbered" class="task-picker__index" aria-hidden="true">—</span>
              <span class="task-picker__copy">
                <span class="task-picker__title">{{ emptyLabel }}</span>
              </span>
            </button>
            <p v-if="!groupedTasks.length" class="task-picker__empty">
              {{ query.trim() ? 'Ничего не найдено' : emptyListLabel }}
            </p>
            <section
              v-for="group in groupedTasks"
              :key="group.id"
              class="task-picker__group"
            >
              <h5 class="task-picker__group-title">{{ group.label }}</h5>
              <button
                v-for="task in group.tasks"
                :id="optionId(task.id)"
                :key="task.id"
                type="button"
                class="task-picker__option"
                :class="{
                  selected: modelValue.includes(task.id),
                  elsewhere: task.elsewhere,
                  'has-index': numbered,
                }"
                role="option"
                :aria-selected="modelValue.includes(task.id)"
                :disabled="task.elsewhere"
                @click="toggleTask(task.id)"
              >
                <span v-if="numbered" class="task-picker__index" aria-hidden="true">
                  {{ optionIndex(task.id) }}
                </span>
                <span class="task-picker__copy">
                  <span class="task-picker__title">{{ task.title }}</span>
                  <span v-if="task.meta" class="task-picker__hint">{{ task.meta }}</span>
                </span>
                <span
                  v-if="showType"
                  class="task-picker__mark"
                  :class="task.type"
                  role="img"
                  :aria-label="TYPE_GROUP_LABELS[task.type]"
                >{{ typeLetter(task.type) }}</span>
              </button>
            </section>
          </div>

          <button v-if="!hideCreate" type="button" class="task-picker__create" @click="createTask">
            <Plus :size="16" />
            Создать и привязать
          </button>
        </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import type { Task, TaskType } from '~/types/task.types'
import { isArchivedTask } from '~/utils/taskArchive'

const props = withDefaults(
  defineProps<{
    modelValue: string[]
    tasks: Task[]
    label?: string
    retainLabel?: boolean
    showType?: boolean
    elsewhereIds?: string[]
    single?: boolean
    hideCreate?: boolean
    allowEmpty?: boolean
    emptyLabel?: string
    numbered?: boolean
  }>(),
  {
    label: 'Выбрать задачи',
    showType: false,
    elsewhereIds: () => [],
    single: false,
    hideCreate: false,
    allowEmpty: false,
    emptyLabel: 'Без задачи',
    numbered: false,
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string[]): void
  (e: 'create'): void
}>()

const rootRef = ref<HTMLElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const query = ref('')
const menuPlacement = ref<'top' | 'bottom'>('bottom')
const menuStyle = ref<Record<string, string>>({})

const elsewhere = computed(() => new Set(props.elsewhereIds))

const TYPE_GROUP_ORDER: TaskType[] = [
  'HABIT',
  'TASK_DAY',
  'TASK_WEEK',
  'TASK_MONTH',
  'TASK_YEAR',
  'PURCHASE',
]

const TYPE_GROUP_LABELS: Record<TaskType, string> = {
  HABIT: 'Привычки',
  TASK_DAY: 'День',
  TASK_WEEK: 'Неделя',
  TASK_MONTH: 'Месяц',
  TASK_YEAR: 'Год',
  PURCHASE: 'Покупки',
}

type PickerTask = Task & { elsewhere: boolean; meta: string }

const groupedTasks = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const selected: PickerTask[] = []
  const archived: PickerTask[] = []
  const taken: PickerTask[] = []
  const byType = new Map<TaskType, PickerTask[]>()

  for (const task of props.tasks) {
    if (needle && !task.title.toLowerCase().includes(needle)) continue

    const isSelected = props.modelValue.includes(task.id)
    const isTaken = elsewhere.value.has(task.id) && !isSelected
    const archivedTask = isArchivedTask(task)
    const typeLabel = TYPE_GROUP_LABELS[task.type]
    const metaParts: string[] = []

    if (isTaken) metaParts.push('Уже привязана')
    else if (archivedTask && isSelected) metaParts.push('В архиве')
    if (isSelected && typeLabel && !archivedTask) metaParts.push(typeLabel)

    const item: PickerTask = {
      ...task,
      elsewhere: isTaken,
      meta: metaParts.join(' · '),
    }

    if (isSelected && !props.single) {
      selected.push(item)
      continue
    }
    if (isTaken) {
      taken.push(item)
      continue
    }
    if (archivedTask) {
      archived.push(item)
      continue
    }

    const bucket = byType.get(task.type) || []
    bucket.push(item)
    byType.set(task.type, bucket)
  }

  return [
    { id: 'selected', label: 'Выбрано', tasks: selected },
    ...TYPE_GROUP_ORDER.map((type) => ({
      id: type,
      label: TYPE_GROUP_LABELS[type],
      tasks: byType.get(type) || [],
    })),
    { id: 'archive', label: 'Архив', tasks: archived },
    { id: 'elsewhere', label: 'Уже привязаны', tasks: taken },
  ].filter((group) => group.tasks.length)
})

const isHabitsPicker = computed(() => {
  if ((props.label || '').toLowerCase().includes('привыч')) return true
  return props.tasks.length > 0 && props.tasks.every((task) => task.type === 'HABIT')
})

const searchPlaceholder = computed(() =>
  isHabitsPicker.value ? 'Найти привычку' : 'Найти задачу или привычку'
)

const emptyListLabel = computed(() =>
  isHabitsPicker.value ? 'Нет доступных привычек' : 'Нет доступных задач'
)

const triggerLabel = computed(() => {
  if (props.single) {
    const selectedId = props.modelValue[0]
    if (!selectedId) return props.emptyLabel
    return props.tasks.find((task) => task.id === selectedId)?.title || props.emptyLabel
  }
  const count = props.modelValue.length
  if (!count) return props.retainLabel ? (props.label || 'Выбрать задачи') : 'Выбрать'
  return props.retainLabel ? `${props.label} · ${count}` : `Выбрано: ${count}`
})

function typeLetter(type: TaskType) {
  const map: Partial<Record<TaskType, string>> = {
    HABIT: 'П',
    TASK_DAY: 'Д',
    TASK_WEEK: 'Н',
    TASK_MONTH: 'М',
    TASK_YEAR: 'Г',
    PURCHASE: 'К',
  }
  return map[type] || type.charAt(0).toUpperCase()
}

const flatTaskIds = computed(() =>
  groupedTasks.value.flatMap((group) => group.tasks.map((task) => task.id))
)

function optionIndex(id: string) {
  const index = flatTaskIds.value.indexOf(id)
  return index >= 0 ? index + 1 : ''
}

function optionId(id: string) {
  return `board-task-${id}`
}

function open() {
  isOpen.value = true
  nextTick(() => {
    updateMenuPosition()
    const input = menuRef.value?.querySelector('input')
    input?.focus()
  })
}

function close() {
  isOpen.value = false
  query.value = ''
}

function toggle() {
  if (isOpen.value) close()
  else open()
}

function toggleTask(id: string) {
  if (elsewhere.value.has(id) && !props.modelValue.includes(id)) return
  if (props.single) {
    const next = props.modelValue.includes(id) && props.allowEmpty ? [] : [id]
    emit('update:modelValue', next)
    close()
    return
  }
  const next = props.modelValue.includes(id)
    ? props.modelValue.filter((item) => item !== id)
    : [...props.modelValue, id]
  emit('update:modelValue', next)
}

function clearSelection() {
  emit('update:modelValue', [])
  close()
}

function createTask() {
  close()
  emit('create')
}

function updateMenuPosition() {
  const root = rootRef.value
  if (!root || !isOpen.value) return

  const rect = root.getBoundingClientRect()
  const rootStyles = getComputedStyle(document.documentElement)
  const gap = Number.parseFloat(rootStyles.getPropertyValue('--space-2')) || 8
  const gutter = Number.parseFloat(rootStyles.getPropertyValue('--space-3')) || 12
  const maxMenu = Number.parseFloat(rootStyles.getPropertyValue('--space-16')) * 5 || 320

  const modalBody = root.closest('.app-modal-body') as HTMLElement | null
  const modal = (modalBody ||
    root.closest('.app-modal') ||
    root.closest('[role="dialog"]')) as HTMLElement | null
  const modalOverlay = root.closest('.app-modal-overlay') as HTMLElement | null

  let width = rect.width
  let left = rect.left

  if (modalBody) {
    const bodyRect = modalBody.getBoundingClientRect()
    const padL = Number.parseFloat(getComputedStyle(modalBody).paddingLeft) || 0
    const padR = Number.parseFloat(getComputedStyle(modalBody).paddingRight) || 0
    width = Math.max(0, bodyRect.width - padL - padR)
    left = bodyRect.left + padL
  } else if (modal) {
    const modalRect = modal.getBoundingClientRect()
    width = modalRect.width
    left = modalRect.left
  }

  width = Math.min(width, window.innerWidth - gutter * 2)
  left = Math.min(
    Math.max(gutter, left),
    Math.max(gutter, window.innerWidth - width - gutter)
  )

  const bounds = modalBody?.getBoundingClientRect()
  const topBound = Math.max(0, bounds?.top ?? 0)
  const bottomBound = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight)
  const availableBelow = Math.max(0, bottomBound - rect.bottom - gap)
  const availableAbove = Math.max(0, rect.top - topBound - gap)
  const openUp = availableAbove > availableBelow
  const space = openUp ? availableAbove : availableBelow
  const menuHeight = Math.min(maxMenu, space)
  const modalLayer = Number.parseInt(
    modalOverlay ? getComputedStyle(modalOverlay).zIndex : '',
    10
  )

  menuPlacement.value = openUp ? 'top' : 'bottom'
  menuStyle.value = {
    left: `${left}px`,
    top: openUp ? `${rect.top - gap}px` : `${rect.bottom + gap}px`,
    width: `${width}px`,
    height: `${menuHeight}px`,
    maxHeight: `${menuHeight}px`,
    zIndex: modalOverlay
      ? String((Number.isFinite(modalLayer) ? modalLayer : 5000) + 1)
      : 'calc(var(--z-modal) - 1)',
  }
}

function handleDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (rootRef.value?.contains(target) || menuRef.value?.contains(target)) return
  close()
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !isOpen.value) return
  event.stopPropagation()
  close()
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
  window.addEventListener('resize', updateMenuPosition)
  window.addEventListener('scroll', updateMenuPosition, true)
})

onBeforeUnmount(() => {
  close()
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
  window.removeEventListener('resize', updateMenuPosition)
  window.removeEventListener('scroll', updateMenuPosition, true)
})
</script>

<style scoped lang="scss">
.task-picker {
  position: relative;
  width: 100%;
  min-width: 0;
}

.task-picker__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
  @include form-control;
  font: inherit;
  height: var(--control-height-lg);
  min-height: var(--control-height-lg);
  padding-inline: var(--control-inset-lg);
  font-size: var(--control-font-lg);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  color: var(--color-text-primary);
  text-align: start;
  cursor: pointer;

  &:hover,
  &:focus-visible,
  .open & {
    border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
  }
}

.task-picker__value {
  @include text-ellipsis;

  &.muted {
    color: var(--color-text-muted);
  }
}

.task-picker__arrow {
  flex: 0 0 auto;
  color: var(--color-text-secondary);
  transition: transform var(--transition-standard);

  .open & {
    transform: rotate(180deg);
  }
}

.task-picker__menu {
  @include frosted;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  overflow: hidden;
  background-color: var(--color-surface-1);
  box-shadow: var(--shadow-md);

  &.top {
    transform: translateY(-100%);
  }
}

.task-picker__search {
  flex: 0 0 auto;
  padding: var(--space-1);
}

.task-picker__list {
  @include hide-scrollbar;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.task-picker__group {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.task-picker__group-title {
  @include meta-text;
  margin: 0;
  padding: var(--space-2) var(--space-2) var(--space-1);
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-picker__empty {
  @include meta-text;
  padding: var(--space-3);
  text-align: center;
}

.task-picker__option {
  @include nest-item;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
  min-height: var(--control-height-sm);
  padding: var(--space-2);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  text-align: start;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  &.selected {
    background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  }

  &.elsewhere {
    cursor: default;
    opacity: 0.62;
  }
}

.task-picker__option.has-index {
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.task-picker__index {
  display: grid;
  place-items: center;
  width: var(--control-glyph);
  height: var(--control-glyph);
  flex: 0 0 var(--control-glyph);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  line-height: 1;

  .selected & {
    color: var(--color-accent);
  }
}

.task-picker__mark {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-5);
  height: var(--space-5);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 16%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1;
  letter-spacing: 0;
}

.task-picker__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.task-picker__title {
  @include text-ellipsis;
  font-size: var(--body-size);
  line-height: var(--body-leading);
}

.task-picker__hint {
  @include meta-text;
  min-width: 0;
  overflow: hidden;
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-picker__create {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--control-height-sm);
  padding: var(--space-2);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--body-size);
  font-weight: var(--weight-medium);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }
}

@media (pointer: coarse), (max-width: 767px) {
  .task-picker__option {
    min-height: var(--touch-target);
  }
}
</style>
