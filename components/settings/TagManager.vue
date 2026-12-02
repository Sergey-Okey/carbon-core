<template>
  <div class="tag-manager">
    <form class="tag-create" @submit.prevent="createTag">
      <AppFormField
        class="tag-create__name"
        label="Название тега"
        for-id="tag-create-name"
        :error="nameError"
      >
        <AppInput
          id="tag-create-name"
          v-model="newTagName"
          placeholder="Например, работа"
          autocomplete="off"
          :invalid="Boolean(nameError)"
        />
      </AppFormField>
      <AppCustomColorPicker v-model="newTagColor" label="Цвет" compact />
      <AppButton
        class="tag-create__submit"
        type="submit"
        variant="primary"
        :disabled="!newTagName.trim() || Boolean(duplicateError)"
      >
        <Plus :size="16" />
        Создать
      </AppButton>
    </form>

    <div v-if="sortedTags.length" class="tag-list">
      <div v-for="tag in sortedTags" :key="tag.id" class="tag-row">
        <template v-if="editingId === tag.id">
          <div class="tag-edit">
            <AppInput v-model="draftName" aria-label="Название тега" @keydown.enter.prevent="saveEdit(tag.id)" />
            <AppCustomColorPicker v-model="draftColor" label="Цвет" compact />
          </div>
          <div class="tag-actions">
            <button type="button" aria-label="Отменить" @click="cancelEdit">
              <X :size="16" />
            </button>
            <button type="button" aria-label="Сохранить" @click="saveEdit(tag.id)">
              <Check :size="16" />
            </button>
          </div>
        </template>

        <template v-else>
          <div class="tag-summary">
            <span class="tag-marker" :style="{ '--tag-color': tag.color || 'var(--accent)' }" />
            <div>
              <strong>{{ tag.name }}</strong>
              <span>{{ usageLabel(tag.id) }}</span>
            </div>
          </div>
          <div class="tag-actions">
            <button type="button" aria-label="Редактировать тег" @click="startEdit(tag)">
              <Pencil :size="16" />
            </button>
            <button
              type="button"
              class="danger"
              aria-label="Удалить тег"
              @click="removeTag(tag.id, tag.name)"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </template>
      </div>
    </div>

    <EmptyState
      v-else
      size="sm"
      title="Тегов пока нет"
      description="Создайте первый, чтобы группировать задачи и привычки."
    >
      <template #icon>
        <Tags :size="18" />
      </template>
      <template #action>
        <AppButton type="button" variant="secondary" size="sm" @click="focusNewTag">
          Создать тег
        </AppButton>
      </template>
    </EmptyState>
  </div>
</template>

<script setup lang="ts">
import { Check, Pencil, Plus, Tags, Trash2, X } from 'lucide-vue-next'
import type { Tag } from '~/types/tag.types'

const tagsStore = useTagsStore()
const tasksStore = useTasksStore()
const { confirm } = useConfirm()
const { success, warning } = useNotification()

const newTagName = ref('')
const newTagColor = ref('var(--accent)')
const blankNameError = ref(false)
const editingId = ref<string | null>(null)
const draftName = ref('')
const draftColor = ref('var(--accent)')

const sortedTags = computed(() => [...tagsStore.tags].sort((a, b) => a.order - b.order))

// Ошибка видна до отправки: дубль по имени подсвечивается прямо в поле.
const duplicateError = computed(() => {
  const name = newTagName.value.trim()
  if (!name) return ''
  return tagsStore.findTagByName(name) ? 'Тег с таким названием уже есть' : ''
})

// Пустое имя — ошибка только после попытки отправить, не на пустом поле.
const nameError = computed(() => {
  if (duplicateError.value) return duplicateError.value
  return blankNameError.value ? 'Введите название тега' : ''
})

watch(newTagName, () => {
  blankNameError.value = false
})

function focusNewTag() {
  if (!import.meta.client) return
  document.getElementById('tag-create-name')?.focus()
}

function createTag() {
  const name = newTagName.value.trim()
  if (!name) {
    blankNameError.value = true
    warning('Введите название тега')
    focusNewTag()
    return
  }
  blankNameError.value = false

  const existing = tagsStore.findTagByName(name)
  if (existing) {
    warning('Такой тег уже существует')
    return
  }

  tagsStore.addTag({
    name,
    color: newTagColor.value,
    branchId: '',
    order: tagsStore.tags.length,
  })
  newTagName.value = ''
  newTagColor.value = 'var(--accent)'
  success(`Тег «${name}» создан`)
}

function startEdit(tag: Tag) {
  editingId.value = tag.id
  draftName.value = tag.name
  draftColor.value = tag.color || 'var(--accent)'
}

function cancelEdit() {
  editingId.value = null
}

function saveEdit(id: string) {
  const name = draftName.value.trim()
  if (!name) {
    warning('Название тега не может быть пустым')
    return
  }

  tagsStore.updateTag(id, { name, color: draftColor.value }, tasksStore.tasks)
  editingId.value = null
  success('Тег обновлён')
}

async function removeTag(id: string, name: string) {
  const usage = usageCount(id)
  const message = usage
    ? `Удалить тег «${name}» и отвязать его от ${usage} элементов?`
    : `Удалить тег «${name}»?`
  if (!(await confirm(message))) return

  tagsStore.deleteTag(id, tasksStore.tasks)
  success('Тег удалён')
}

function usageCount(id: string) {
  return tasksStore.tasks.filter((task) => {
    return task.tagIds.includes(id) || task.tags?.some((tag) => tag.id === id)
  }).length
}

function usageLabel(id: string) {
  const count = usageCount(id)
  return count ? `Используется: ${count}` : 'Не используется'
}
</script>

<style scoped lang="scss">
.tag-manager {
  display: grid;
  gap: var(--form-group-gap);
  flex: 1 1 auto;
  align-content: start;
  min-height: 0;
  height: 100%;
}

.tag-manager:has(.empty-state) {
  grid-template-rows: auto 1fr;
}

.tag-manager :deep(.empty-state) {
  display: grid;
  place-content: center;
  align-self: stretch;
  min-height: 0;
  height: 100%;
}

.tag-create {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) auto;
  align-items: end;
  gap: var(--form-field-gap);
  min-width: 0;

  :deep(.custom-color-picker),
  :deep(.app-button) {
    width: 100%;
  }

  :deep(.color-picker-stack),
  :deep(.color-trigger-row),
  :deep(.color-trigger) {
    width: 100%;
    height: 100%;
  }

  :deep(.color-trigger) {
    min-height: var(--control-height-md);
  }

  :deep(.app-button) {
    min-height: var(--control-height-md);
  }
}

.tag-list {
  display: grid;
}

.tag-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: var(--space-12);
  padding-block: var(--space-1);
  border-bottom: var(--ui-border);

  &:last-child {
    border-bottom: 0;
  }
}

.tag-summary {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;

  div {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
  }

  strong {
    overflow: hidden;
    color: var(--text);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    @include meta-text;
  }
}

.tag-marker {
  width: var(--space-3);
  height: var(--space-3);
  flex: 0 0 auto;
  border-radius: var(--border-radius-pill);
  background: var(--tag-color);
}

.tag-edit {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  flex: 1;
}

.tag-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);

  button {
    display: inline-grid;
    place-items: center;
    width: var(--control-icon-size);
    height: var(--control-icon-size);
    padding: 0;
    border: 0;
    border-radius: var(--border-radius-pill);
    background: transparent;
    color: var(--dim);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &:hover {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      color: var(--text);
    }

    // Единственный индикатор фокуса — то же кольцо, что у полей и кнопок.
    &:focus-visible {
      outline: 0;
      box-shadow: var(--focus-ring-shadow);
      color: var(--text);
    }

    &:disabled,
    &[disabled] {
      opacity: 0.45;
      cursor: not-allowed;
    }

    &.danger:hover {
      background: color-mix(in srgb, var(--error) 10%, transparent);
      color: var(--error);
    }
  }
}

@include mobile {
  .tag-create {
    grid-template-columns: minmax(0, 1fr) auto;

    :deep(.app-button) {
      grid-column: 1 / -1;
      width: 100%;
      min-height: var(--touch-target);
    }
  }

  .tag-row {
    min-height: var(--space-12);
  }

  .tag-actions button {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
</style>
