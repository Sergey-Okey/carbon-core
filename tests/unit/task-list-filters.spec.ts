import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import TaskList from '~/components/task/TaskList.vue'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import type { Task } from '~/types/task.types'

it('reports the true capacity of the active board and distinguishes an empty filter result', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const branches = useBranchesStore()
  const tasks = useTasksStore()
  const board = branches.addBoard({ name: 'План' }, { claimUnlinked: false })!
  branches.setActiveBoard(board.id)
  const active = [1, 2, 3].map((n): Task => ({
    id: 'day-' + n, title: 'Задача ' + n, description: '',
    type: 'TASK_DAY', tagIds: [], done: false, createdAt: 0, updatedAt: 0,
  }))
  tasks.tasks = active
  for (const task of active) branches.linkTaskToActiveBoard(task.id)
  expect(tasks.canAddTask('TASK_DAY')).toBe(false)
  const wrapper = mount(TaskList, {
    props: { title: 'Сегодня', taskType: 'TASK_DAY', tasksOverride: [], externalForm: true, filterActive: true },
    global: { plugins: [pinia], stubs: { TaskCard: true } },
  })
  try {
    expect(wrapper.get('.list-hint').text()).toBe('3 из 3 активных')
    expect(wrapper.get('.empty-state').text()).toContain('Ничего не найдено')
    expect(wrapper.get('.add-btn').attributes('aria-label')).toBe('Добавить задачу в архив')
    await wrapper.setProps({ tasksOverride: active.slice(0, 1) })
    expect(wrapper.get('.list-hint').text()).toBe('3 из 3 активных')
    expect(wrapper.find('.empty-state').exists()).toBe(false)
    await wrapper.setProps({ filterActive: false, tasksOverride: active })
    expect(wrapper.get('.list-hint').text()).toBe('3 из 3 активных')
    tasks.tasks = []
    await wrapper.setProps({ tasksOverride: [] })
    expect(wrapper.get('.list-hint').text()).toBe('0 из 3 активных')
    expect(wrapper.get('.empty-state').text()).toContain('Задач пока нет')
  } finally { wrapper.unmount() }
})
