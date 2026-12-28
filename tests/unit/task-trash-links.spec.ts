import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useTaskFilters } from '~/composables/useTaskFilters'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'

describe('deleted task board linkage', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('shows a deleted personal task on its original board and restores its exact links', () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const board = boards.addBoard({ name:'План' }, {claimUnlinked:false})!
    boards.setActiveBoard(board.id)
    const branch = boards.addBranch('Этапы','target')
    const item = tasks.addTask({title:'Вернуть',type:'TASK_DAY',tagIds:[]})!
    const keep = tasks.addTask({title:'Остаться',type:'TASK_DAY',tagIds:[]})!
    const milestone=boards.addMilestone(branch.id,'Этап')
    boards.updateMilestone(milestone.id,{taskIds:[item.id]})
    boards.linkTaskToActiveBoard(keep.id)
    const links = boards.getTaskBoardLinks(item.id)
    expect(links.length).toBeGreaterThan(0)
    const filters = useTaskFilters()
    filters.taskView.value='all'
    tasks.deleteTask(item.id)
    expect(filters.visibleDeletedTasks.value.map(row=>row.id)).toContain(item.id)
    const other=boards.addBoard({name:'Другая'}, {claimUnlinked:false})!
    boards.setActiveBoard(other.id)
    expect(filters.visibleDeletedTasks.value.map(row=>row.id)).not.toContain(item.id)
    boards.setActiveBoard(board.id)
    expect(tasks.restoreTask(item.id)?.id).toBe(item.id)
    expect(boards.getTaskBoardLinks(item.id)).toEqual(links)
    expect(filters.visibleDayTasks.value.map(row=>row.id)).toContain(item.id)
  })
})

it('only restores an imported shared task to an existing editable original board', () => {
  setActivePinia(createPinia())
  const boards = useBranchesStore()
  const tasks = useTasksStore()
  const board = boards.addBoard({name:'Общая'}, {claimUnlinked:false})!
  boards.setActiveBoard(board.id)
  board.shared = true
  board.role = 'editor'
  const item = tasks.addTask({title:'Общее дело',type:'TASK_DAY',tagIds:[]})!
  boards.linkTaskToActiveBoard(item.id)
  item.sharedBoardIds=[board.id]
  const links = boards.getTaskBoardLinks(item.id)
  expect(tasks.deleteTask(item.id)).toBe(true)
  board.role = 'viewer'
  expect(tasks.restoreTask(item.id)).toBeNull()
  expect(tasks.deletedTasks.some(task=>task.id===item.id)).toBe(true)
  expect(boards.getTaskBoardLinks(item.id)).toEqual([])
  board.role = 'editor'
  expect(tasks.restoreTask(item.id)?.id).toBe(item.id)
  expect(boards.getTaskBoardLinks(item.id)).toEqual(links)
  board.role = 'viewer'
  expect(tasks.deleteTask(item.id)).toBe(false)
  expect(tasks.tasks.some(task=>task.id===item.id)).toBe(true)
})

it('uses the original board capacity rather than the selected board and permits restoring completed tasks', () => {
  setActivePinia(createPinia())
  const boards = useBranchesStore()
  const tasks = useTasksStore()
  const board = boards.addBoard({name:'Исходная'}, {claimUnlinked:false})!
  boards.setActiveBoard(board.id)
  const add = (title: string) => {
    const task=tasks.addTask({title,type:'TASK_DAY',tagIds:[]})!
    boards.linkTaskToActiveBoard(task.id)
    return task
  }
  const original=add('Удалить')
  tasks.deleteTask(original.id)
  const done=add('Выполнена')
  tasks.completeTask(done.id)
  tasks.deleteTask(done.id)
  add('1'); add('2'); const third=add('3')
  const other=boards.addBoard({name:'Свободная'}, {claimUnlinked:false})!
  boards.setActiveBoard(other.id)
  expect(tasks.restoreTask(original.id)).toBeNull()
  expect(tasks.restoreTask(done.id)?.done).toBe(true)
  expect(boards.getTaskBoardIds(done.id)).toEqual([board.id])
  tasks.archiveTask(third.id)
  expect(tasks.restoreTask(original.id)?.id).toBe(original.id)
  expect(boards.getTaskBoardIds(original.id)).toEqual([board.id])
  expect(boards.activeBoardId).toBe(other.id)
})

it('does not recreate a removed stage or consume trash when the old destination no longer exists', () => {
  setActivePinia(createPinia())
  const boards=useBranchesStore()
  const tasks=useTasksStore()
  const board=boards.addBoard({name:'Исходная'}, {claimUnlinked:false})!
  boards.setActiveBoard(board.id)
  const branch=boards.addBranch('Раздел','target')
  const milestone=boards.addMilestone(branch.id,'Этап')
  const item=tasks.addTask({title:'Удалить',type:'TASK_DAY',tagIds:[]})!
  boards.updateMilestone(milestone.id,{taskIds:[item.id]})
  tasks.deleteTask(item.id)
  boards.deleteMilestone(milestone.id)
  expect(tasks.restoreTask(item.id)).toBeNull()
  expect(tasks.deletedTasks.some(task=>task.id===item.id)).toBe(true)
  expect(tasks.tasks.some(task=>task.id===item.id)).toBe(false)
  expect(boards.branches.flatMap(item=>item.milestones).some(item=>item.id===milestone.id)).toBe(false)
})


it.each([false, true])('restores personal habit trash with exact board links (linked=%s)', (linked) => {
  setActivePinia(createPinia())
  const boards = useBranchesStore(), tasks = useTasksStore()
  const board = boards.addBoard({ name: 'Личная' }, { claimUnlinked: false })!
  boards.setActiveBoard(board.id)
  const habit = tasks.addTask({ title: 'Чтение', type: 'HABIT', tagIds: [] })!
  if (linked) {
    const branch = boards.addBranch('Раздел', 'target')
    const milestone = boards.addMilestone(branch.id, 'Этап')
    boards.updateMilestone(milestone.id, { taskIds: [habit.id] })
  }
  const original = boards.getTaskBoardLinks(habit.id)
  expect(original).toHaveLength(linked ? 1 : 0)
  const filters = useTaskFilters()
  filters.taskView.value = 'all'
  expect(tasks.deleteTask(habit.id)).toBe(true)
  expect(filters.visibleHabits.value).toHaveLength(0)
  expect(filters.visibleDeletedTasks.value.map(x => x.id)).toContain(habit.id)
  const other = boards.addBoard({ name: 'Общая' }, { claimUnlinked: false })!
  other.shared = true; other.role = 'viewer'
  boards.setActiveBoard(other.id)
  expect(filters.visibleDeletedTasks.value.map(x => x.id)).toContain(habit.id)
  expect(tasks.restoreTask(habit.id)?.id).toBe(habit.id)
  expect(filters.visibleDeletedTasks.value).toHaveLength(0)
  expect(filters.visibleHabits.value.map(x => x.id)).toContain(habit.id)
  expect(boards.getTaskBoardLinks(habit.id)).toEqual(original)
  expect(boards.activeBoardId).toBe(other.id)
  tasks.deleteTask(habit.id)
  const deleted = tasks.deletedTasks.find(x => x.id === habit.id)!
  deleted.deletedBoardId = other.id
  expect(filters.visibleDeletedTasks.value).toHaveLength(0)
  expect(tasks.restoreTask(habit.id)).toBeNull()
  expect(tasks.deletedTasks.map(x => x.id)).toContain(habit.id)
})
