import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import TaskSections from '~/components/task/TaskSections.vue'
import { useTaskActions } from '~/composables/useTaskActions'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import type { TaskType } from '~/types/task.types'

function task(title: string, type: TaskType) {
  const tasks = useTasksStore()
  const item = tasks.addTask({ title, type, tagIds: [] })!
  useBranchesStore().linkTaskToActiveBoard(item.id)
  return item
}

describe('task horizon invariant', () => {
  let pinia: ReturnType<typeof createPinia>
  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
  })

  it('refuses moving an existing active task into a full horizon through the form', () => {
    const branches = useBranchesStore()
    const tasks = useTasksStore()
    const board = branches.addBoard({ name: 'План' }, { claimUnlinked: false })!
    branches.setActiveBoard(board.id)
    task('День 1','TASK_DAY')
    task('День 2','TASK_DAY')
    task('День 3','TASK_DAY')
    const week = task('Неделя','TASK_WEEK')
    expect(useTaskActions().saveTask({type:'TASK_DAY'}, {editingTask:week})).toBe(false)
    expect(week.type).toBe('TASK_WEEK')
    expect(tasks.getTasksByType('TASK_DAY')).toHaveLength(3)
    expect(useTaskActions().saveTask({title:'Новое название'}, {editingTask:week})).toBe(true)
    // An obsolete editor must not tell the user that an absent task was saved.
    expect(useTaskActions().saveTask({title:'Не существует'}, {editingTask:{...week,id:'absent'}})).toBe(false)
  })

  it('drag-to-full swaps only with a task on the selected board', async () => {
    const branches = useBranchesStore()
    const tasks = useTasksStore()
    const other = branches.addBoard({ name: 'Другая' }, { claimUnlinked: false })!
    branches.setActiveBoard(other.id)
    const foreign = task('Чужая задача','TASK_DAY')
    const board = branches.addBoard({ name: 'План' }, { claimUnlinked: false })!
    branches.setActiveBoard(board.id)
    const days = [task('День 1','TASK_DAY'),task('День 2','TASK_DAY'),task('День 3','TASK_DAY')]
    const week = task('Неделя','TASK_WEEK')
    const wrapper = mount(TaskSections, {
      props: { showActiveSections: true, showCompletedSection: false, showArchiveSection: false, showDeletedSection: false,
        habits: [], dayTasks: days, weekTasks: [week], monthTasks: [], yearTasks: [],
        completedTasks: [], archivedTasks: [], deletedTasks: [] },
      global: { plugins: [pinia], stubs: { TaskCard: true } },
    })
    try {
      await wrapper.get('[data-task-type="TASK_DAY"]').trigger('drop', {
        dataTransfer: { getData: () => week.id },
      })
      expect(foreign.type).toBe('TASK_DAY')
      expect(week.type).toBe('TASK_DAY')
      expect(tasks.getTasksByType('TASK_DAY')).toHaveLength(3)
      expect(tasks.getTasksByType('TASK_WEEK')).toHaveLength(1)
      // A stale/foreign ID copied into a drag payload cannot move another board's task.
      await wrapper.get('[data-task-type="TASK_MONTH"]').trigger('drop', {
        dataTransfer: { getData: () => foreign.id },
      })
      expect(foreign.type).toBe('TASK_DAY')
    } finally { wrapper.unmount() }
  })
})

it('unarchive and reopen use the task’s original board rather than the current selection', () => {
  setActivePinia(createPinia())
  const boards=useBranchesStore()
  const tasks=useTasksStore()
  const original=boards.addBoard({name:'Полная'}, {claimUnlinked:false})!
  boards.setActiveBoard(original.id)
  const archived=task('Архив','TASK_DAY')
  tasks.archiveTask(archived.id)
  const completed=task('Выполнена','TASK_DAY')
  tasks.completeTask(completed.id)
  task('1','TASK_DAY'); task('2','TASK_DAY'); const third=task('3','TASK_DAY')
  const other=boards.addBoard({name:'Свободная'}, {claimUnlinked:false})!
  boards.setActiveBoard(other.id)
  expect(tasks.unarchiveTask(archived.id)).toBeNull()
  expect(tasks.reopenTask(completed.id)).toBeNull()
  tasks.archiveTask(third.id)
  expect(tasks.unarchiveTask(archived.id)?.id).toBe(archived.id)
  expect(tasks.reopenTask(completed.id)).toBeNull()
  expect(boards.activeBoardId).toBe(other.id)
})
