import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('archived tasks stay in the task list and skip horizon slots', async () => {
  const types = await read('types/task.types.ts')
  const store = await read('stores/tasks.store.ts')
  const helper = await read('utils/taskArchive.ts')

  assert.match(types, /archivedAt\?: number/)
  assert.match(helper, /export function isArchivedTask/)
  assert.match(store, /!isArchivedTask\(task\)/)
  assert.match(store, /function archiveTask/)
  assert.match(store, /function unarchiveTask/)
  assert.match(store, /if \(!task \|\| isArchivedTask\(task\)\) return/)
  assert.match(store, /if \(!archived && !canAddTask\(taskData\.type\)\) return null/)
})

test('tasks UI has a dedicated archive section and cannot complete there', async () => {
  const sections = await read('components/task/TaskSections.vue')
  const toolbar = await read('components/task/TaskToolbar.vue')
  const card = await read('components/task/TaskCard.vue')
  const list = await read('components/task/TaskList.vue')
  const store = await read('stores/tasks.store.ts')
  const filters = await read('composables/useTaskFilters.ts')

  assert.doesNotMatch(toolbar, /value: 'archive'/, 'в сортировке снова появился пункт архива — он вынесен отдельной секцией вниз')
  assert.match(filters, /showArchiveSection/)
  assert.match(filters, /getTasksByType\(type\)\s*\n\s*\.filter\(\(task\) => !isArchivedTask\(task\)\)/)
  assert.match(sections, /title="Архив"/)
  assert.match(sections, /restore-mode="archived"/)
  assert.match(list, /task-list--archive/)
  assert.match(list, /isArchive/)
  assert.match(card, /is-archive/)
  assert.match(card, /archived \? `Архив · \$\{typeTitle\}` : typeTitle/)
  assert.match(card, /v-else-if="archived"/)
  assert.match(card, /Вернуть в горизонт/)
  assert.match(card, /horizonButtons/)
  assert.match(card, /archive-move__dot/)
  assert.match(card, /emit\('move'/)
  assert.match(sections, /@add="\(type\) => emit\('add', type, true\)"/)
  assert.match(toolbar, /Сортировка/)
  assert.match(toolbar, /AppSegmentedControl/)
  assert.doesNotMatch(toolbar, /Сбросить/)
  assert.match(store, /function unarchiveTask\(id: string, type\?: TaskType\)/)
  assert.match(card, /emit\('archive'/)
})

test('milestone editor can bind archived tasks and create into archive', async () => {
  const milestoneEditor = await read('components/branch/NodeEditorModal.vue')
  const form = await read('components/task/TaskForm.vue')
  const picker = await read('components/branch/BoardTaskPicker.vue')

  assert.match(milestoneEditor, /isBoardLinkableTask/)
  assert.match(milestoneEditor, /allow-archive/)
  assert.match(milestoneEditor, /archivedAt: data\.archivedAt/)
  assert.match(form, /allowArchive/)
  assert.match(form, /Поместить в архив/)
  assert.match(form, /showTypeField/)
  assert.match(picker, /В архиве/)
  assert.match(picker, /task-picker__group-title/)
  assert.match(picker, /label: 'Архив'/)
  assert.match(picker, /task-picker__mark/)
  assert.match(picker, /showType/)
})
