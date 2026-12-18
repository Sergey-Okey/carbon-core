<template>
  <div class="tag-manager">
    <header class="tag-toolbar">
      <div class="tag-toolbar__heading"><slot name="heading" /></div>
      <AppButton type="button" variant="primary" @click="openCreate">
        <Plus :size="16" aria-hidden="true" />
        Новый тег
      </AppButton>
    </header>

    <ul v-if="sortedTags.length" class="tag-list" aria-label="Теги">
      <li v-for="tag in sortedTags" :key="tag.id" class="tag-row">
        <span class="tag-marker" :style="{ backgroundColor: tag.color || 'var(--accent)' }" aria-hidden="true" />
        <span class="tag-name" :title="tag.name">{{ tag.name }}</span>
        <AppBadge variant="eyebrow" size="sm" class="tag-count"
          :aria-label="`Связано элементов: ${usageCount(tag.id)}`" title="Связано элементов">
          {{ usageCount(tag.id) }}
        </AppBadge>
        <div class="tag-actions">
          <AppButton type="button" variant="ghost" icon-only :aria-label="`Редактировать тег «${tag.name}»`"
            @click="openEdit(tag)">
            <Pencil :size="16" aria-hidden="true" />
          </AppButton>
          <AppButton type="button" variant="ghost" icon-only class="tag-remove" :aria-label="`Удалить тег «${tag.name}»`"
            @click="removeTag(tag)">
            <Trash2 :size="16" aria-hidden="true" />
          </AppButton>
        </div>
      </li>
    </ul>
    <p v-else class="tag-empty">Нет тегов</p>

    <AppModal v-if="editorOpen" :title="editingTag ? 'Редактировать тег' : 'Новый тег'" size="sm" as-form editor
      @close="closeEditor" @submit="saveTag">
      <div class="tag-form">
        <AppFormField label="Название" hide-label :for-id="nameId" :error="nameError">
          <AppInput :id="nameId" v-model="draftName" placeholder="Название" size="md" autocomplete="off" :invalid="Boolean(nameError)" />
        </AppFormField>
        <AppSettingsRow label="Цвет">
          <AppCustomColorPicker v-model="draftColor" label="Выбрать цвет" compact inline />
        </AppSettingsRow>
      </div>
      <template #footer>
        <div class="modal-actions">
          <AppButton type="button" variant="secondary" @click="closeEditor">Отмена</AppButton>
          <AppButton type="submit" variant="primary" :disabled="!draftName.trim() || Boolean(nameError)">
            {{ editingTag ? 'Сохранить' : 'Создать' }}
          </AppButton>
        </div>
      </template>
    </AppModal>
  </div>
</template>

<script setup lang="ts">
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import type { Tag } from '~/types/tag.types'

const tagsStore = useTagsStore()
const tasksStore = useTasksStore()
const { confirm } = useConfirm()
const { success } = useNotification()
const nameId = useId()
const editorOpen = ref(false)
const editingTag = ref<Tag | null>(null)
const draftName = ref('')
const draftColor = ref('var(--accent)')
const sortedTags = computed(() => [...tagsStore.tags].sort((a, b) => a.order - b.order))
const nameError = computed(() => {
  const name = draftName.value.trim()
  if (!name) return ''
  const duplicate = tagsStore.findTagByName(name, editingTag.value?.branchId ?? '')
  return duplicate && duplicate.id !== editingTag.value?.id ? 'Тег с таким названием уже есть' : ''
})

function openCreate() {
  editingTag.value = null
  draftName.value = ''
  draftColor.value = 'var(--accent)'
  editorOpen.value = true
}

function openEdit(tag: Tag) {
  editingTag.value = tag
  draftName.value = tag.name
  draftColor.value = tag.color || 'var(--accent)'
  editorOpen.value = true
}

function closeEditor() {
  editorOpen.value = false
}

function saveTag() {
  const name = draftName.value.trim()
  if (!name || nameError.value) return
  const editing = editingTag.value
  if (editing) {
    if (!tagsStore.updateTag(editing.id, { name, color: draftColor.value }, tasksStore.tasks)) return
    success('Тег обновлён')
  } else {
    tagsStore.addTag({ name, color: draftColor.value, branchId: '', order: tagsStore.tags.length })
    success(`Тег «${name}» создан`)
  }
  closeEditor()
}

async function removeTag(tag: Tag) {
  const usage = usageCount(tag.id)
  const message = usage
    ? `Удалить тег «${tag.name}» и отвязать его от ${usage} элементов?`
    : `Удалить тег «${tag.name}»?`
  if (!(await confirm(message))) return
  tagsStore.deleteTag(tag.id, tasksStore.tasks)
  success('Тег удалён')
}

function usageCount(id: string) {
  return tasksStore.tasks.filter(task =>
    task.tagIds.includes(id) || task.tags?.some(tag => tag.id === id)
  ).length
}
</script>

<style scoped lang="scss">
.tag-manager {
  display: grid;
  gap: var(--space-3);
  grid-template-columns: minmax(0, 1fr);
  min-inline-size: 0;
}

.tag-toolbar {
  min-block-size: var(--control-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.tag-toolbar__heading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.tag-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  margin: 0;
  padding: 0;
  list-style: none;
}

.tag-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
  min-block-size: var(--touch-target);
  padding-block: var(--space-2);

  & + & { border-block-start: var(--ui-border); }
}

.tag-name {
  @include text-ellipsis;
  min-inline-size: 0;
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
}

.tag-marker {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
}

.tag-count {
  min-inline-size: var(--space-5);
  font-variant-numeric: tabular-nums;
}

.tag-actions {
  display: flex;
  gap: var(--space-1);
  justify-self: end;

  :deep(.app-button) {
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
  }
}
.tag-remove { color: var(--color-error); }

.tag-empty {
  @include meta-text;
  margin: 0;
  padding-block: var(--space-3);
}

.tag-form {
  display: grid;
  gap: var(--form-field-gap);
}
</style>
