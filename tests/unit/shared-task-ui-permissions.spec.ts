import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TaskList from '~/components/task/TaskList.vue'
import { useTaskActions } from '~/composables/useTaskActions'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useUserStore } from '~/stores/user.store'

const sharedPush=vi.hoisted(()=>vi.fn())
vi.mock('~/composables/useSharedBoardSync',()=>({
  useSharedBoardSync:()=>({flushPush:sharedPush}),
}))

function createShared() {
  const boards=useBranchesStore()
  const tasks=useTasksStore()
  const board=boards.addBoard({name:'Общая'}, {claimUnlinked:false})!
  boards.setActiveBoard(board.id)
  const actual=boards.boards.find(item=>item.id===board.id)!
  actual.shared=true
  actual.role='editor'
  const task=tasks.addTask({title:'Чужая задача',type:'TASK_DAY',tagIds:[]})!
  boards.linkTaskToActiveBoard(task.id)
  task.sharedBoardIds=[actual.id]
  return {boards,tasks,board:actual,task}
}

describe('shared task local UI permissions',()=>{
  let pinia:ReturnType<typeof createPinia>
  beforeEach(()=>{
    pinia=createPinia()
    setActivePinia(pinia)
    sharedPush.mockClear()
  })

  it.each(['viewer','copy'] as const)('does not mutate a %s task, even through stale handlers',async role=>{
    const {boards,tasks,board,task}=createShared()
    const actions=useTaskActions()
    const user=useUserStore()
    const beforePoints=user.leaguePoints
    board.role=role
    expect(actions.saveTask({title:'Нельзя'}, {editingTask:task})).toBe(false)
    expect(task.title).toBe('Чужая задача')
    tasks.updateTask(task.id,{title:'Нельзя напрямую'})
    tasks.completeTask(task.id)
    tasks.archiveTask(task.id)
    expect(task.title).toBe('Чужая задача')
    expect(task.done).toBe(false)
    expect(task.archivedAt).toBeUndefined()
    expect(user.leaguePoints).toBe(beforePoints)
    expect(tasks.completionLog).toHaveLength(0)
    expect(tasks.deleteTask(task.id)).toBe(false)
    expect(actions.saveTask({title:'Нельзя создать',type:'TASK_DAY'})).toBe(false)
    expect(tasks.tasks).toHaveLength(1)
    expect(actions.saveTask({title:'Личное событие',type:'TASK_DAY'},{personalOnly:true,skipLimit:true})).toBe(true)
    const personal=tasks.tasks.find(item=>item.title==='Личное событие')!
    expect(boards.getTaskBoardIds(personal.id)).toEqual([])
    const habit=tasks.addTask({title:'Личная привычка',type:'HABIT',tagIds:[]})!
    expect(actions.toggleTask(habit.id)).toBe(true)
    expect(habit.lastCompletedAt).toBeDefined()
    expect(boards.getTaskBoardIds(habit.id)).toEqual([])
    expect(sharedPush).not.toHaveBeenCalled()

    const wrapper=mount(TaskList,{
      props:{title:'Сегодня',taskType:'TASK_DAY',tasksOverride:[task],externalForm:true},
      global:{plugins:[pinia],stubs:{TimiAskButton:true}},
    })
    try {
      expect(wrapper.get('.add-btn').attributes('disabled')).toBeDefined()
      expect(wrapper.find('button[aria-label="Редактировать"]').exists()).toBe(false)
      expect(wrapper.find('button[aria-label="Выполнить"]').exists()).toBe(false)
      expect(wrapper.get('.task-card').attributes('draggable')).toBe('false')
      expect(wrapper.text()).toContain('Только просмотр')
      await wrapper.get('.add-btn').trigger('click')
      expect(wrapper.emitted('add')).toBeUndefined()
      board.role='editor'
      await wrapper.vm.$nextTick()
      expect(wrapper.find('button[aria-label="Редактировать"]').exists()).toBe(true)
      expect(wrapper.get('.add-btn').attributes('disabled')).toBeUndefined()
    } finally {wrapper.unmount()}
    expect(actions.saveTask({title:'Разрешено'}, {editingTask:task})).toBe(true)
    expect(task.title).toBe('Разрешено')
  })

  it('rejects a revoked orphan but keeps an explicitly linked, surviving personal task editable',()=>{
    const boards=useBranchesStore()
    const tasks=useTasksStore()
    const personal=boards.addBoard({name:'Личная'}, {claimUnlinked:false})!
    boards.setActiveBoard(personal.id)
    const orphan=tasks.addTask({title:'Бывшая общая',type:'TASK_DAY',tagIds:[],sharedBoardIds:['revoked']})!
    const actions=useTaskActions()
    expect(actions.saveTask({title:'Нельзя'}, {editingTask:orphan})).toBe(false)
    tasks.completeTask(orphan.id)
    tasks.archiveTask(orphan.id)
    expect(orphan.done).toBe(false)
    expect(orphan.archivedAt).toBeUndefined()
    expect(tasks.deleteTask(orphan.id)).toBe(false)
    // A revoked orphan cannot be re-claimed as a personal task.
    boards.linkTaskToActiveBoard(orphan.id)
    expect(boards.getTaskBoardIds(orphan.id)).toEqual([])
    expect(boards.getActiveBoardTaskIds()).not.toContain(orphan.id)
    // An explicit surviving personal link is independent proof of local ownership.
    const surviving=tasks.addTask({title:'Личная задача',type:'TASK_DAY',tagIds:[]})!
    boards.linkTaskToActiveBoard(surviving.id)
    surviving.sharedBoardIds=['revoked']
    expect(actions.saveTask({title:'Личное изменение'}, {editingTask:surviving})).toBe(true)
    expect(boards.getTaskBoardIds(surviving.id)).toEqual([personal.id])
    expect(boards.boards.some(item=>item.id==='revoked')).toBe(false)
  })

  it('cannot change a cross-linked personal task while it still belongs to a read-only shared board',()=>{
    const {boards,tasks,board,task}=createShared()
    const personal=boards.addBoard({name:'Личная'}, {claimUnlinked:false})!
    boards.setActiveBoard(personal.id)
    boards.linkTaskToActiveBoard(task.id)
    board.role='viewer'
    expect(boards.getTaskBoardIds(task.id).sort()).toEqual([board.id,personal.id].sort())
    expect(useTaskActions().saveTask({title:'Нельзя'}, {editingTask:task})).toBe(false)
    tasks.completeTask(task.id)
    expect(task.done).toBe(false)
    expect(tasks.deleteTask(task.id)).toBe(false)
    expect(task.title).toBe('Чужая задача')
    board.role='editor'
    expect(useTaskActions().saveTask({title:'Разрешено'}, {editingTask:task})).toBe(true)
  })

  it('removes a restore action from a stale deleted-card view after access changes', async () => {
    const {tasks,board,task}=createShared()
    expect(tasks.deleteTask(task.id)).toBe(true)
    const deleted=tasks.deletedTasks.find(item=>item.id===task.id)!
    const wrapper=mount(TaskList,{
      props:{title:'Удалённые',taskType:'TASK_DAY',tasksOverride:[deleted],restoreMode:'deleted',hideAdd:true},
      global:{plugins:[pinia],stubs:{TimiAskButton:true}},
    })
    try {
      expect(wrapper.find('button[aria-label="Восстановить задачу"]').exists()).toBe(true)
      board.role='viewer'
      await wrapper.vm.$nextTick()
      expect(wrapper.find('button[aria-label="Восстановить задачу"]').exists()).toBe(false)
      expect(tasks.restoreTask(task.id)).toBeNull()
      expect(tasks.deletedTasks.some(item=>item.id===task.id)).toBe(true)
      expect(tasks.tasks.some(item=>item.id===task.id)).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('refuses to reopen or unarchive a task after its role has been revoked',()=>{
    const {boards,tasks,board,task}=createShared()
    tasks.completeTask(task.id)
    const archived=tasks.addTask({title:'Архив',type:'TASK_DAY',tagIds:[],archivedAt:Date.now()})!
    boards.linkTaskToActiveBoard(archived.id)
    archived.sharedBoardIds=[board.id]
    board.role='viewer'
    expect(tasks.reopenTask(task.id)).toBeNull()
    expect(tasks.unarchiveTask(archived.id)).toBeNull()
    expect(task.done).toBe(true)
    expect(archived.archivedAt).toBeDefined()
  })
})

it('daily rollover cannot change a read-only shared task or deduct points for it', () => {
  setActivePinia(createPinia())
  const {tasks,board,task}=createShared()
  task.targetDate='2020-01-01'
  board.role='viewer'
  const user=useUserStore()
  user.addLeaguePoints(100)
  tasks.resetDailyTasks()
  expect(task.targetDate).toBe('2020-01-01')
  expect(user.leaguePoints).toBe(100)
})

it('resetting personal analytics leaves a shared task intact even before its membership marker is synced', () => {
  setActivePinia(createPinia())
  const {tasks,board,task}=createShared()
  tasks.completeTask(task.id)
  delete task.sharedBoardIds
  expect(task.done).toBe(true)
  expect(board.shared).toBe(true)
  tasks.resetCompletionStats(true)
  expect(task.done).toBe(true)
})
