<template>
  <div ref="rootRef" class="task-picker" @keydown.esc="onEscape">
    <AppButton class="task-picker__trigger" :aria-expanded="isOpen" :aria-controls="isOpen ? menuId : undefined" @click="toggle">
      <component :is="isHabitsPicker ? Repeat2 : ListTodo" :size="16" class="task-picker__glyph" aria-hidden="true" />
      <span class="task-picker__value" :title="triggerLabel">{{ triggerLabel }}</span>
      <ChevronDown :size="16" class="task-picker__arrow" aria-hidden="true" />
    </AppButton>

    <div v-if="isOpen" :id="menuId" ref="menuRef" class="task-picker__menu" role="group" :aria-label="label">
      <div class="task-picker__search">
        <Search :size="16" aria-hidden="true" />
        <AppInput v-model="query" size="lg" type="search" :placeholder="searchPlaceholder"
          :aria-label="searchPlaceholder" @keydown.enter.prevent />
      </div>
      <div class="task-picker__list" @wheel.stop>
        <AppButton v-if="single && allowEmpty" variant="ghost" size="sm" class="task-picker__option"
          :class="{ selected: !modelValue.length }" :aria-pressed="!modelValue.length" @click="clearSelection">
          <span v-if="numbered" class="task-picker__index" aria-hidden="true">—</span>
          <span class="task-picker__copy"><span class="task-picker__title">{{ emptyLabel }}</span></span>
          <Check v-if="!modelValue.length" :size="16" class="task-picker__chosen" aria-hidden="true" />
        </AppButton>
        <p v-if="!groupedTasks.length" class="task-picker__empty" role="status">
          {{ query.trim() ? 'Ничего не найдено' : emptyListLabel }}
        </p>
        <div v-for="group in groupedTasks" :key="group.id" class="task-picker__group" role="group"
          :aria-labelledby="`${menuId}-${group.id}`">
          <div :id="`${menuId}-${group.id}`" class="task-picker__group-title">{{ group.label }}</div>
          <AppButton v-for="task in group.tasks" :key="task.id" variant="ghost" size="sm" class="task-picker__option"
            :class="{ selected: modelValue.includes(task.id) }" :aria-pressed="modelValue.includes(task.id)"
            :data-task-id="task.id" :disabled="task.elsewhere" @click="toggleTask(task.id, $event)">
            <span v-if="numbered" class="task-picker__index" aria-hidden="true">{{ optionIndex(task.id) }}</span>
            <span class="task-picker__copy">
              <span class="task-picker__title" :title="task.title">{{ task.title }}</span>
              <span v-if="task.meta" class="task-picker__hint">{{ task.meta }}</span>
            </span>
            <span v-if="showType && !modelValue.includes(task.id)" class="task-picker__mark"
              role="img" :aria-label="TYPE_GROUP_LABELS[task.type]">{{ typeLetter(task.type) }}</span>
            <Check v-if="modelValue.includes(task.id)" :size="16" class="task-picker__chosen" aria-hidden="true" />
          </AppButton>
        </div>
      </div>
      <div v-if="!hideCreate" class="task-picker__actions">
        <AppButton variant="ghost" size="sm" class="task-picker__create" @click="createTask">
          <Plus :size="16" aria-hidden="true" />
          Создать и привязать
        </AppButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import ListTodo from 'lucide-vue-next/dist/esm/icons/list-todo.js'
import Repeat2 from 'lucide-vue-next/dist/esm/icons/repeat-2.js'
import Search from 'lucide-vue-next/dist/esm/icons/search.js'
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
const menuId = useId()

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

function open() {
  isOpen.value = true
  nextTick(() => menuRef.value?.querySelector('input')?.focus())
}

function close(restoreFocus = false) {
  isOpen.value = false
  query.value = ''
  if (restoreFocus) rootRef.value?.querySelector('button')?.focus()
}

function toggle() {
  if (isOpen.value) close()
  else open()
}

function toggleTask(id: string, event: MouseEvent) {
  if (elsewhere.value.has(id) && !props.modelValue.includes(id)) return
  if (props.single) {
    const next = props.modelValue.includes(id) && props.allowEmpty ? [] : [id]
    emit('update:modelValue', next)
    close(true)
    return
  }
  const next = props.modelValue.includes(id)
    ? props.modelValue.filter((item) => item !== id)
    : [...props.modelValue, id]
  emit('update:modelValue', next)
  if (event.detail === 0) {
    nextTick(() => {
      const button = Array.from(menuRef.value?.querySelectorAll<HTMLButtonElement>('[data-task-id]') ?? [])
        .find(option => option.dataset.taskId === id)
      button?.focus()
    })
  }
}

function clearSelection() {
  emit('update:modelValue', [])
  close(true)
}

function createTask() {
  close(true)
  emit('create')
}

function onEscape(event: KeyboardEvent) {
  if (!isOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  close(true)
}

function handleDocumentPointerDown(event: PointerEvent) {
  if (isOpen.value && event.target instanceof Node && !rootRef.value?.contains(event.target)) close()
}

onMounted(() => document.addEventListener('pointerdown', handleDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', handleDocumentPointerDown))
</script>

<style scoped lang="scss">
.task-picker {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
}

.task-picker__trigger {
  width: 100%;
  padding-inline: var(--space-3);

  &[aria-expanded='true'] {
    background: var(--color-surface-2);
  }
}

.task-picker__trigger,
.task-picker__option {
  :deep(.label) {
    justify-content: flex-start;
    width: 100%;
    text-align: start;
  }
}

.task-picker__value {
  @include text-ellipsis;
  flex: 1;
  min-width: 0;
}

.task-picker__glyph,
.task-picker__arrow {
  flex: 0 0 auto;
  color: var(--color-text-secondary);
}

.task-picker__arrow {
  transition: transform var(--transition-standard);

  [aria-expanded='true'] & {
    transform: rotate(180deg);
  }
}

.task-picker__menu {
  @include ui-matte-inset;
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
}

.task-picker__search {
  position: relative;

  svg {
    position: absolute;
    inset-inline-start: var(--space-3);
    inset-block-start: 50%;
    z-index: 1;
    color: var(--color-text-secondary);
    transform: translateY(-50%);
    pointer-events: none;
  }

  :deep(.app-input) {
    padding-inline-start: var(--space-9);
  }
}

.task-picker__list {
  display: grid;
  gap: var(--space-2);
  max-block-size: min(14rem, 34dvh);
  padding: var(--space-1);
  overflow: auto;
  overscroll-behavior: contain;
}

.task-picker__group {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.task-picker__group-title {
  @include meta-text;
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.task-picker__empty {
  @include meta-text;
  margin: 0;
  padding: var(--space-3);
  text-align: center;
}

.task-picker__option {
  justify-content: stretch;
  width: 100%;
  padding: var(--space-2);
  color: var(--color-text-primary);

  &.selected {
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }

  &:focus-visible {
    outline-offset: -2px;
  }
}

.task-picker__index,
.task-picker__mark {
  display: grid;
  flex: 0 0 var(--space-5);
  place-items: center;
  height: var(--space-5);
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

.task-picker__chosen {
  flex: 0 0 auto;
  color: var(--color-accent);
}

.task-picker__copy {
  display: grid;
  flex: 1;
  gap: var(--space-1);
  min-width: 0;
}

.task-picker__title {
  @include text-ellipsis;
  font-size: var(--control-font-md);
  line-height: var(--body-leading);
}

.task-picker__hint {
  @include meta-text;
  @include text-ellipsis;
  font-size: var(--caption-size);
}

.task-picker__actions {
  padding-block-start: var(--space-1);
  border-block-start: var(--ui-border);
}

.task-picker__create {
  width: 100%;
}

@media (pointer: coarse), (max-width: 767px) {
  .task-picker__option,
  .task-picker__create {
    min-height: var(--touch-target);
  }
}
</style>
