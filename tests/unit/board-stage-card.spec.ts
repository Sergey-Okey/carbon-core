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
import { useAuthStore } from '~/stores/auth.store'
import { $fetch } from '#build/fetch'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

describe('Карточка этапа на доске', () => {
  it('передаёт все три действия через вынесенное меню этапа', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const board = useBranchesStore()
    const ui = useUIStore()
    Object.assign(useAuthStore(), { currentUser: { id: 'card-qa' }, isAuthenticated: true, authMode: 'local' })
    board.ensureBoardsHydrated()
    useTimi().clear()
    ui.closeAiAgent()
    useSettingsStore().animationsEnabled = false
    const { pendingCard } = useTimi()
    const branch = board.addBranch('Ветка', 'target')
    const stage = board.addMilestone(branch.id, 'Проверяемый этап')
    board.updateMilestone(stage.id, { status: 'active' })
    vi.mocked($fetch).mockResolvedValue({ reply: { message:'Prepared', question:null, options:[], actions:[{kind:'createBoardPlan',payload:{boardId:board.activeBoardId,sourceStageId:stage.id,stages:[{title:'New stage',tasks:['New task']}]}}] }, persisted:false } as never)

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
      await choose('Продолжить этап с Тими')
      await flushPromises()
      expect(wrapper.emitted('propose')).toBeUndefined()
      expect(wrapper.emitted('add-stage')).toBeUndefined()
      expect(ui.showAiAgent).toBe(false)
      const request=vi.mocked($fetch).mock.calls.find(row=>row[0]==='/api/ai/act')?.[1]?.body as {snapshot:{selectedCard:{id:string,kind:string}}}
      expect(request.snapshot.selectedCard).toMatchObject({id:stage.id,kind:'milestone'})
      const next=board.branches[0]!.milestones.find(row=>row.name==='New stage')!
      expect(next).toBeTruthy()
      expect(board.edges.some(edge=>edge.source===stage.id&&edge.target===next.id)).toBe(true)
      await choose('Спросить Тими об этапе')
      expect(ui.showAiAgent).toBe(true)
      expect(pendingCard.value).toMatchObject({ id: stage.id, kind: 'milestone', title: 'Проверяемый этап' })
    } finally {
      wrapper.unmount()
      bounds.mockRestore()
      canvas.remove()
      ui.closeAiAgent()
      pendingCard.value = null
      useTimi().clear()
      vi.mocked($fetch).mockReset()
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
