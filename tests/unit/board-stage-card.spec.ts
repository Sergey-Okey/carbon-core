import { describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MilestoneNode from '~/components/branch/MilestoneNode.vue'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useUIStore } from '~/stores/ui.store'
import { useSettingsStore } from '~/stores/settings.store'
import { useTimi } from '~/composables/useTimi'

describe('Карточка этапа на доске', () => {
  it('передаёт все три действия через вынесенное меню этапа', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const board = useBranchesStore()
    const ui = useUIStore()
    useSettingsStore().animationsEnabled = false
    const { pendingCard } = useTimi()
    const branch = board.addBranch('Ветка', 'target')
    const stage = board.addMilestone(branch.id, 'Проверяемый этап')
    board.updateMilestone(stage.id, { status: 'active' })

    const canvas = document.createElement('div')
    canvas.className = 'vue-flow'
    const host = document.createElement('div')
    host.className = 'vue-flow__node'
    canvas.append(host)
    document.body.append(canvas)
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800)
    host.getBoundingClientRect = () => new DOMRect(180, 160, 220, 100)
    const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('node-wheel-anchor') ? new DOMRect(365, 150, 32, 32) : new DOMRect()
    })
    const wrapper = mount(MilestoneNode, {
      attachTo: host,
      props: { data: { type: 'milestone', branchId: branch.id, milestone: stage }, selected: true, showWheel: true, canPropose: true },
      global: { plugins: [pinia], stubs: { Handle: true } },
    })
    try {
      await flushPromises()
      const trigger = document.body.querySelector<HTMLButtonElement>('.node-wheel__trigger')!
      expect(trigger).toBeTruthy()
      expect(canvas.contains(trigger)).toBe(false)
      async function choose(label: string) {
        trigger.click()
        await nextTick()
        const action = document.body.querySelector<HTMLButtonElement>(`.node-wheel__action[aria-label="${label}"]`)!
        expect(action).toBeTruthy()
        action.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
        action.click()
        await nextTick()
        expect(trigger.getAttribute('aria-expanded')).toBe('false')
      }
      await choose('Предложить продолжение')
      expect(wrapper.emitted('propose')).toEqual([[stage.id]])
      await choose('Продолжить самому: добавить этап')
      expect(wrapper.emitted('add-stage')).toEqual([[stage.id]])
      await choose('Спросить Тими об этапе')
      expect(ui.showAiAgent).toBe(true)
      expect(pendingCard.value).toMatchObject({ id: stage.id, kind: 'milestone', title: 'Проверяемый этап' })
    } finally {
      wrapper.unmount()
      bounds.mockRestore()
      canvas.remove()
      ui.closeAiAgent()
      pendingCard.value = null
    }
  })

  it('показывает счётчик и список задач без блока описания даже при заполненном поле', async () => {
    localStorage.clear()
    const pinia = createPinia()
    setActivePinia(pinia)
    const board = useBranchesStore()
    const tasks = useTasksStore()
    const branch = board.addBranch('Ветка', 'target')
    const stage = board.addMilestone(branch.id, 'Этап с задачей')
    const task = tasks.addTask({ type: 'TASK_DAY', title: 'Проверить карточку', tagIds: [] })!
    board.updateMilestone(stage.id, { description: 'Сохранённое описание этапа', taskIds: [task.id] })

    const wrapper = mount(MilestoneNode, {
      props: { data: { type: 'milestone', branchId: branch.id, milestone: stage } },
      global: { plugins: [pinia], stubs: { Handle: true, TimiAskButton: true, transition: false } },
    })
    const counter = wrapper.get('.node-foot')
    expect(counter.text()).toContain('0 / 1')
    expect(counter.classes()).not.toContain('node-foot--inset')
    expect(wrapper.find('.task-list').exists()).toBe(false)
    await wrapper.get('button[aria-label="Подробности этапа"]').trigger('click')
    const list = wrapper.get('ul[aria-label="Задачи этапа"]')
    expect(list.text()).toContain('Проверить карточку')
    expect(counter.element.nextElementSibling).toBe(list.element.parentElement)
    expect(list.element.parentElement?.parentElement).toBe(counter.element.parentElement)
    expect(wrapper.text()).not.toContain('Описание')
    expect(wrapper.text()).not.toContain('Сохранённое описание этапа')
    expect(board.branches.find((item) => item.id === branch.id)?.milestones[0]?.description)
      .toBe('Сохранённое описание этапа')
    wrapper.unmount()
  })
})
