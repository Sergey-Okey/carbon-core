<template>
  <div class="tasks-toolbar" :class="{ collapsed: isCollapsed }">
    <div v-if="mobile" class="toolbar-mobile-row">
      <button
        type="button"
        class="toolbar-toggle"
        :class="{ 'is-filtered': Boolean(collapsedSummary) }"
        :aria-expanded="!isCollapsed"
        aria-controls="tasks-filter-controls"
        :aria-label="collapsedSummary ? 'Поиск и фильтры: ' + collapsedSummary : 'Поиск и фильтры'"
        title="Поиск и фильтры"
        @click="isCollapsed = !isCollapsed"
      >
        <Search :size="19" aria-hidden="true" />
      </button>
      <TasksBoardSelect />
    </div>

    <div id="tasks-filter-controls" class="toolbar-body">
      <div class="search-field">
        <label for="task-search">Поиск</label>
        <div class="control-wrapper">
          <Search :size="16" class="control-icon" />
          <AppInput
            id="task-search"
            v-model="searchModel"
            type="search"
            size="sm"
            placeholder="Название или описание"
          />
          <button
            v-if="searchModel.trim()"
            type="button"
            class="search-clear"
            aria-label="Очистить поиск"
            @click="searchModel = ''"
          >
            <X :size="14" />
          </button>
        </div>
      </div>

      <div class="filter-field">
        <label for="task-tag">Тег</label>
        <AppSelect
          id="task-tag"
          v-model="tagModel"
          size="sm"
          :options="tagOptions"
          placeholder="Выберите тег"
        >
          <template #icon>
            <Tags :size="16" />
          </template>
        </AppSelect>
      </div>

      <div class="view-switch">
        <span class="control-label">Сортировка</span>
        <AppSegmentedControl
          v-model="viewModel"
          size="sm"
          :options="viewOptions"
          label="Сортировка задач"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Search from 'lucide-vue-next/dist/esm/icons/search.js'
import Tags from 'lucide-vue-next/dist/esm/icons/tags.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import type { AppSelectOption } from '~/types/ui.types'
import TasksBoardSelect from './TasksBoardSelect.vue'

type TaskView = 'active' | 'all' | 'completed' | 'archive'

const COLLAPSE_STORAGE_KEY = 'cof-tasks-toolbar-collapsed'

const isCollapsed = ref(true)

const props = defineProps<{
  mobile?: boolean
  search: string
  selectedTagId: string
  view: TaskView
  tagOptions: AppSelectOption[]
}>()

const emit = defineEmits<{
  (e: 'update:search', value: string): void
  (e: 'update:selectedTagId', value: string): void
  (e: 'update:view', value: TaskView): void
}>()

const viewOptions = [
  { label: 'Активные', shortLabel: 'Текущие', value: 'active' },
  { label: 'Все', value: 'all' },
  { label: 'Завершённые', shortLabel: 'Готово', value: 'completed' },
]

const activeTagLabel = computed(() => {
  const option = props.tagOptions.find((item) => item.value === props.selectedTagId)
  return option?.label ?? ''
})

const activeViewLabel = computed(() => {
  const option = viewOptions.find((item) => item.value === props.view)
  return option?.label ?? ''
})

const collapsedSummary = computed(() => {
  const parts: string[] = []

  if (props.search.trim()) {
    parts.push('Поиск: ' + props.search.trim())
  }

  if (props.selectedTagId !== 'all' && activeTagLabel.value) {
    parts.push(activeTagLabel.value)
  }

  if (props.view !== 'active' && activeViewLabel.value) {
    parts.push(activeViewLabel.value)
  }

  return parts.join(' · ')
})

const searchModel = computed({
  get: () => props.search,
  set: (value: string) => emit('update:search', value),
})

const tagModel = computed({
  get: () => props.selectedTagId,
  set: (value: string) => emit('update:selectedTagId', value),
})

const viewModel = computed({
  get: () => props.view,
  set: (value: string) => emit('update:view', value as TaskView),
})

onMounted(() => {
  if (!import.meta.client) return
  const saved = localStorage.getItem(COLLAPSE_STORAGE_KEY)
  if (saved !== null) {
    isCollapsed.value = saved === 'true'
    return
  }
})

watch(isCollapsed, (value) => {
  if (import.meta.client) {
    localStorage.setItem(COLLAPSE_STORAGE_KEY, String(value))
  }
})
</script>

<style scoped lang="scss">
.tasks-toolbar {
  @include collapse-panel(var(--space-4));

  @include mobile {
    --nest-pad: var(--space-2);
    padding: var(--nest-pad);

    &.collapsed {
      gap: 0;

      .toolbar-body {
        display: none;
      }
    }
  }
}

.toolbar-body {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(140px, 0.75fr) minmax(0, 1.35fr);
  gap: var(--panel-gap);
  align-items: end;

  @include mobile {
    grid-template-columns: 1fr;
    gap: var(--space-3);
  }
}

.search-field,
.filter-field,
.view-switch {
  min-width: 0;
}

.toolbar-toggle {
  display: none;
}

label,
.control-label {
  display: block;
  min-width: 0;
  margin-bottom: var(--space-2);
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.control-wrapper {
  position: relative;
  display: flex;
  align-items: center;

  :deep(.app-input) {
    padding-inline-start: var(--space-9);
    padding-inline-end: var(--touch-target);
    font-size: var(--text-sm);
  }
}

.control-icon {
  position: absolute;
  inset-inline-start: var(--space-3);
  z-index: 1;
  color: var(--color-text-muted);
  pointer-events: none;
}

.search-clear {
  position: absolute;
  inset-inline-end: var(--space-2);
  z-index: 1;
  display: grid;
  place-items: center;
  width: var(--space-6);
  height: var(--space-6);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;

  &::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (pointer: coarse), (max-width: 767px) {
    inset-inline-end: 0;
    width: var(--touch-target);
    height: var(--touch-target);
  }
}

@include mobile {
  .toolbar-mobile-row {
    display: grid;
    grid-template-columns: var(--touch-target) minmax(0, 1fr);
    gap: var(--space-2);
    align-items: center;
    min-inline-size: 0;
  }

  .toolbar-toggle {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
    padding: 0;
    border: var(--ui-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-2);
    color: var(--color-text-secondary);
    cursor: pointer;

    &[aria-expanded='true'],
    &.is-filtered {
      color: var(--color-accent);
      border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    }

    &.is-filtered::after {
      position: absolute;
      inset-inline-end: var(--space-1);
      inset-block-start: var(--space-1);
      inline-size: var(--space-2);
      block-size: var(--space-2);
      border-radius: var(--radius-full);
      background: var(--color-accent);
      content: '';
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
  }

  .view-switch {
    min-width: 0;

    :deep(.app-segmented) {
      --nest-pad: var(--space-1);
      min-height: var(--control-height-sm);
      padding: var(--nest-pad);
    }

    :deep(.segment-option.has-short .segment-option__full) {
      display: none;
    }

    :deep(.segment-option.has-short .segment-option__short) {
      display: inline;
    }
  }
}
</style>
