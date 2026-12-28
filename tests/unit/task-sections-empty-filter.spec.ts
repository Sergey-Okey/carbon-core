import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import TaskSections from '~/components/task/TaskSections.vue'
import type { Task } from '~/types/task.types'

it('announces one global empty filter result only when no enabled section matches', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const task: Task = {
    id: 'day-1', title: 'Проверить фильтр', description: '', type: 'TASK_DAY',
    tagIds: [], done: false, createdAt: 0, updatedAt: 0,
  }
  const wrapper = mount(TaskSections, {
    props: {
      showActiveSections: true, showCompletedSection: true, showArchiveSection: true, showDeletedSection: true,
      habits: [], dayTasks: [], weekTasks: [], monthTasks: [], yearTasks: [],
      completedTasks: [], archivedTasks: [], deletedTasks: [], filterActive: true,
    },
    global: { plugins: [pinia], stubs: { TaskCard: true } },
  })
  try {
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    expect(wrapper.get('[role="status"]').text()).toContain('Ничего не найдено')
    expect(wrapper.findAll('.task-list')).toHaveLength(0)
    await wrapper.setProps({ dayTasks: [task] })
    expect(wrapper.findAll('.task-list')).toHaveLength(8)
    expect(wrapper.find('.task-sections > .empty-state').exists()).toBe(false)
    await wrapper.setProps({ showActiveSections: false })
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    expect(wrapper.get('[role="status"]').text()).toContain('Ничего не найдено')
    await wrapper.setProps({ filterActive: false, showActiveSections: true, dayTasks: [] })
    expect(wrapper.findAll('.task-list')).toHaveLength(8)
    expect(wrapper.text()).not.toContain('Ничего не найдено')
    await wrapper.setProps({ filterActive: true, loading: true })
    expect(wrapper.findAll('.task-list')).toHaveLength(8)
    expect(wrapper.find('.task-sections > .empty-state').exists()).toBe(false)
  } finally { wrapper.unmount() }
})
