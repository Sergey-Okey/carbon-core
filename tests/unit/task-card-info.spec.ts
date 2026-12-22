import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import TaskCard from '~/components/task/TaskCard.vue'
import TaskList from '~/components/task/TaskList.vue'
import type { Task } from '~/types/task.types'

const task: Task = {
  id: 'audit-task',
  title: 'Проверить маршрут',
  description: 'Подробное описание, которое не помещается на карточке задачи',
  type: 'TASK_DAY',
  tagIds: [],
  done: false,
  createdAt: 0,
  updatedAt: 0,
}
describe('task card independent controls', () => {
  it('archives a described task without opening information and only opens details on the explicit trigger', async () => {
    const wrapper = mount(TaskCard, {
      props: { task, compact: true },
      attachTo: document.body,
      global: { plugins: [createPinia()], stubs: { TimiAskButton: true } },
    })
    try {
      expect(document.querySelector('.task-info-panel')).toBeNull()
      await wrapper.get('button[aria-label="Перенести в архив"]').trigger('click')
      expect(wrapper.emitted('archive')).toEqual([[task.id]])
      expect(document.querySelector('.task-info-panel')).toBeNull()
      await wrapper.get('button[aria-label="Информация о задаче"]').trigger('click')
      expect(wrapper.find('.task-info-panel').exists()).toBe(false)
      expect(document.querySelector('.task-info-panel')?.textContent).toContain(task.description)
      const close = document.querySelector<HTMLButtonElement>('button[aria-label="Закрыть информацию о задаче"]')
      expect(close).not.toBeNull()
      close?.click()
      expect(wrapper.get('button[aria-label="Информация о задаче"]').attributes('aria-haspopup')).toBe('dialog')
    } finally {
      wrapper.unmount()
    }
  })
})
it('offers one visible plus in the header of an empty task list', async () => {
  const wrapper = mount(TaskList, {
    props: { title: 'Сегодня', taskType: 'TASK_DAY', tasksOverride: [], externalForm: true },
    global: { plugins: [createPinia()] },
  })
  try {
    expect(wrapper.findAll('.list-header .add-btn')).toHaveLength(1)
    expect(wrapper.find('.tasks-ghost').exists()).toBe(false)
    await wrapper.get('.list-header .add-btn').trigger('click')
    expect(wrapper.emitted('add')).toEqual([['TASK_DAY']])
  } finally {
    wrapper.unmount()
  }
})