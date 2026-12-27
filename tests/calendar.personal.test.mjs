import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import { computed, ref } from 'vue'

async function composable(file, dependencies) {
  const code = await readFile(new URL('../composables/' + file + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  })
  const exports = {}
  runInNewContext(outputText, { exports, require: () => dependencies, ...dependencies })
  return exports[file]()
}

test('личный календарь исключает общие задачи и привычки при любой роли', async () => {
  const date = '2026-12-16'
  const task = id => ({ id, title: id, type: 'TASK_DAY', targetDate: date })
  const board = {
    id: 'group', shared: true, role: 'owner', tasks: [{ id: 'snapshot' }],
    branches: [],
  }
  const store = {
    boards: [board, { id: 'mine', branches: [{ taskIds: ['mine'] }] }],
    activeBoardId: 'group',
    branches: [{ taskIds: ['linked'], directTaskIds: ['direct'], milestones: [{ taskIds: ['stage', 'habit'] }] }],
  }
  const tasks = [
    ...['mine', 'mine', 'unlinked', 'direct', 'linked', 'stage', 'snapshot'].map(task),
    { ...task('imported'), sharedBoardIds: ['group'] },
    { ...task('habit'), type: 'HABIT' },
    { ...task('mine-habit'), type: 'HABIT' },
  ]
  const calendar = await composable('useCalendarData', {
    ref, computed, useDayKey: () => ref(date), useBranchesStore: () => store,
    useTagsStore: () => ({}), useCalendarEventsStore: () => ({ events: [] }),
    useTasksStore: () => ({ tasks, completionLog: [] }), isArchivedTask: () => false,
    isDateKey: () => true, computeHabitStat: () => ({ streak: 0 }),
  })
  assert.deepEqual(Array.from(calendar.tasksByDay.value.get(date), item => item.id), ['mine', 'unlinked'])
  assert.deepEqual(Array.from(calendar.habitEntriesForDay(date), item => item.id), ['mine-habit'])
  for (const id of ['direct', 'linked', 'stage', 'snapshot', 'imported', 'habit']) {
    assert.equal(calendar.canEditTask(id), false)
  }
})

test('на общей доске календарь не публикует личную задачу, обычное создание сохраняет поведение', async () => {
  const writes = []
  const actions = await composable('useTaskActions', {
    useTasksStore: () => ({ addTask: input => input, canCreateTaskOnActiveBoard: () => true }),
    useBranchesStore: () => ({
      getActiveBoard: () => ({ id: 'team', shared: true }),
      linkTaskToActiveBoard: id => writes.push(id),
    }),
    useNotification: () => ({ success() {} }),
    useFeedback: () => ({}),
    useGuidedTourStore: () => ({}),
    useSharedBoardSync: () => ({ flushPush: id => writes.push(id) }),
  })
  assert.equal(actions.saveTask({ id: 'private' }, { personalOnly: true }), true)
  assert.deepEqual(writes, [])
  assert.equal(actions.saveTask({ id: 'normal' }), true)
  assert.deepEqual(writes, ['normal', 'team'])
})
