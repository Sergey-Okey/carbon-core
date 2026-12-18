import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import BoardTaskPicker from '~/components/branch/BoardTaskPicker.vue'
import type { Task } from '~/types/task.types'

it('filters, keeps selection on a keyboard toggle, and closes on Escape without closing the editor', async () => {
  const submitted = vi.fn()
  const escaped = vi.fn()
  const create = vi.fn()
  const items: Task[] = ['Утренняя зарядка', 'Чтение', 'Вода'].map((title, index) => ({
    id: String(index), title, type: 'HABIT', tagIds: [], done: false, createdAt: 0, updatedAt: 0,
  }))
  const Editor = defineComponent({
    components: { BoardTaskPicker },
    setup: () => ({ ids: ref<string[]>([]), items, submitted, escaped, create }),
    template: `<form @submit.prevent="submitted" @keydown.esc="escaped">
      <BoardTaskPicker v-model="ids" :tasks="items" :elsewhere-ids="['2']"
        label="Привычки" retain-label @create="create" />
    </form>`,
  })
  const wrapper = mount(Editor, { attachTo: document.body })
  const trigger = wrapper.get('.task-picker__trigger')
  try {
    await trigger.trigger('click')
    const search = wrapper.get('input')
    expect(document.activeElement).toBe(search.element)
    expect(wrapper.get('[data-task-id="2"]').attributes('disabled')).toBeDefined()
    await search.setValue('зарядка')
    expect(wrapper.find('[data-task-id="1"]').exists()).toBe(false)
    await search.trigger('keydown', { key: 'Enter' })
    expect(submitted).not.toHaveBeenCalled()
    await wrapper.get('[data-task-id="0"]').trigger('click', { detail: 0 })
    await flushPromises()
    expect(wrapper.get('[data-task-id="0"]').attributes('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(wrapper.get('[data-task-id="0"]').element)
    expect(trigger.text()).toContain('Привычки · 1')
    await wrapper.get('[data-task-id="0"]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('input').exists()).toBe(false)
    expect(escaped).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger.element)
    await trigger.trigger('click')
    await wrapper.get('.task-picker__create').trigger('click')
    expect(create).toHaveBeenCalledOnce()
  } finally {
    wrapper.unmount()
  }
})
