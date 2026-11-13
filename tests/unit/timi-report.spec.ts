import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { useTimi } from '~/composables/useTimi'
import { useTasksStore } from '~/stores/tasks.store'
import { useUserStore } from '~/stores/user.store'
import { $fetch } from '#build/fetch'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))
import TimiReport from '~/components/ai/TimiReport.vue'
import TimiChoices from '~/components/ai/TimiChoices.vue'
import TimiPanel from '~/components/ai/TimiPanel.vue'
import type { TimiActionReport, TimiOption } from '~/composables/useTimi'

const row = (over: Partial<TimiActionReport> = {}): TimiActionReport => ({
  id: 'timi-action-1',
  kind: 'remove',
  text: 'Удалил «Задача»',
  undoable: true,
  ...over,
})

describe('TimiReport', () => {
  it('показывает заголовок, счётчик строк и кнопку закрытия', () => {
    const wrapper = mount(TimiReport, {
      props: { actions: [row(), row({ id: 'timi-action-2' })] },
    })
    expect(wrapper.get('.timi-report__title').text()).toBe('Отчёт действий')
    expect(wrapper.get('.timi-report__count').text()).toBe('2 строки')
    expect(wrapper.get('.timi-report__close').attributes('aria-label')).toBe('Закрыть отчёт')
    wrapper.unmount()
  })

  it('склоняет счётчик по-русски', () => {
    const one = mount(TimiReport, { props: { actions: [row()] } })
    expect(one.get('.timi-report__count').text()).toBe('1 строка')
    one.unmount()
    const five = mount(TimiReport, {
      props: { actions: Array.from({ length: 5 }, (_, i) => row({ id: `a${i}` })) },
    })
    expect(five.get('.timi-report__count').text()).toBe('5 строк')
    five.unmount()
  })

  it('рисует строку на каждое действие и прячет возврат у warn', () => {
    const actions = [
      row({ id: 'a1', kind: 'remove', undoable: true }),
      row({ id: 'a2', kind: 'warn', text: 'Не удаляю последнюю доску', undoable: false }),
    ]
    const wrapper = mount(TimiReport, { props: { actions } })
    const rows = wrapper.findAll('.timi-report__row')
    expect(rows).toHaveLength(2)
    expect(rows[0].find('.timi-report__undo').exists()).toBe(true)
    expect(rows[1].find('.timi-report__undo').exists()).toBe(false)
    expect(rows[1].classes()).toContain('is-warn')
    wrapper.unmount()
  })

  it('возврат отдаёт id строки, а не индекс', async () => {
    const wrapper = mount(TimiReport, {
      props: { actions: [row({ id: 'a1' }), row({ id: 'a2' })] },
    })
    await wrapper.findAll('.timi-report__undo')[1].trigger('click')
    expect(wrapper.emitted('undo')).toEqual([['a2']])
    wrapper.unmount()
  })

  it('крестик и «Готово» закрывают отчёт', async () => {
    const wrapper = mount(TimiReport, { props: { actions: [row()] } })
    expect(wrapper.get('.timi-report__done').text()).toBe('Готово')
    await wrapper.get('.timi-report__close').trigger('click')
    await wrapper.get('.timi-report__done').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(2)
    wrapper.unmount()
  })

  it('Escape закрывает отчёт', () => {
    const wrapper = mount(TimiReport, { props: { actions: [row()] } })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('при открытии фокус уходит на кнопку закрытия в шапке', () => {
    const wrapper = mount(TimiReport, {
      props: { actions: [row()] },
      attachTo: document.body,
    })
    expect(document.activeElement).toBe(wrapper.get('.timi-report__close').element)
    wrapper.unmount()
  })
})

describe('TimiChoices', () => {
  const options: TimiOption[] = [
    { label: 'Собрать план', icon: 'target' },
    { label: 'Разбить на шаги', icon: 'list' },
  ]

  it('повторяет вопрос и подсказку', () => {
    const wrapper = mount(TimiChoices, { props: { question: 'С чего начать?', options } })
    expect(wrapper.get('.timi-panel__choices-question').text()).toBe('С чего начать?')
    expect(wrapper.get('.timi-panel__choices-hint').text()).toBe('Выберите вариант или напишите свой')
  })

  it('рисует кнопку на каждый вариант и отдаёт label', async () => {
    const wrapper = mount(TimiChoices, { props: { question: '', options } })
    const buttons = wrapper.findAll('.timi-panel__choice')
    expect(buttons).toHaveLength(2)
    await buttons[1].trigger('click')
    expect(wrapper.emitted('choose')).toEqual([['Разбить на шаги']])
  })

  it('не обрезает длинный текст варианта', () => {
    const long
      = 'Очень длинный вариант ответа, который раньше обрезался и теперь должен помещаться целиком'
    const wrapper = mount(TimiChoices, { props: { question: '', options: [{ label: long }] } })
    expect(wrapper.get('.timi-panel__choice-label').text()).toBe(long)
  })

  it('держит восемь вариантов без потери строк', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ label: `Вариант ${i + 1}` }))
    const wrapper = mount(TimiChoices, { props: { question: '', options: eight } })
    expect(wrapper.findAll('.timi-panel__choice')).toHaveLength(8)
  })
})

// В среде nuxt $fetch идёт во внутренний сервер, поэтому подменяется сам модуль.
function stubAgent(actions: Array<{ kind: string, payload?: Record<string, unknown> }>) {
  vi.mocked($fetch).mockResolvedValue({
    chatId: 'chat-1',
    reply: { message: 'Готово', question: null, options: [], actions },
    persisted: false,
    memory: [],
  } as never)
}

describe('useTimi: отмена действия', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.mocked($fetch).mockReset()
  })

  it('отмена привычки возвращает дату, вырезает журнал, снимает очки и счётчик дня', async () => {
    const tasks = useTasksStore()
    const user = useUserStore()
    const habit = tasks.addTask({ title: 'Вода 2л', type: 'HABIT', tagIds: [] })
    expect(habit).toBeTruthy()
    tasks.updateTask(habit!.id, { lastCompletedAt: 1000 })
    const pointsBefore = user.leaguePoints
    const countBefore = user.completedTasksCount
    stubAgent([{ kind: 'completeTask', payload: { id: habit!.id } }])

    const timi = useTimi()
    timi.newChat()
    await timi.send('отметь воду')

    const row = timi.appliedActions.value.find((item) => item.undoable)
    expect(row).toBeTruthy()
    const done = tasks.tasks.find((item) => item.id === habit!.id)!
    const at = done.lastCompletedAt!
    expect(at).toBeGreaterThan(1000)
    expect(tasks.completionLog.some((entry) => entry.taskId === habit!.id && entry.at === at)).toBe(true)
    const gain = user.leaguePoints - pointsBefore
    expect(gain).toBeGreaterThan(0)
    expect(user.completedTasksCount).toBe(countBefore + 1)
    const day = tasks.completedTasksHistory.find((item) => item.count > 0)
    expect(day).toBeTruthy()
    const dayDate = day!.date
    const dayCountBefore = day!.count

    timi.undoAppliedAction(row!.id)

    expect(tasks.tasks.find((item) => item.id === habit!.id)!.lastCompletedAt).toBe(1000)
    expect(tasks.completionLog.some((entry) => entry.taskId === habit!.id && entry.at === at)).toBe(false)
    expect(user.leaguePoints).toBe(pointsBefore)
    expect(user.completedTasksCount).toBe(countBefore)
    const dayAfter = tasks.completedTasksHistory.find((item) => item.date === dayDate)
    expect(dayAfter?.count ?? 0).toBe(dayCountBefore - 1)
    expect(timi.appliedActions.value.some((item) => item.id === row!.id)).toBe(false)
  })

  it('повторная отмена той же строки не меняет сторы', async () => {
    const tasks = useTasksStore()
    const habit = tasks.addTask({ title: 'Зарядка', type: 'HABIT', tagIds: [] })!
    stubAgent([{ kind: 'completeTask', payload: { id: habit.id } }])
    const timi = useTimi()
    timi.newChat()
    await timi.send('отметь зарядку')
    const row = timi.appliedActions.value.find((item) => item.undoable)!

    timi.undoAppliedAction(row.id)
    const snapshot = JSON.stringify({
      tasks: tasks.tasks,
      log: tasks.completionLog,
      history: tasks.completedTasksHistory,
    })
    timi.undoAppliedAction(row.id)
    expect(JSON.stringify({
      tasks: tasks.tasks,
      log: tasks.completionLog,
      history: tasks.completedTasksHistory,
    })).toBe(snapshot)
  })

  it('отмена обычной задачи снова открывает её', async () => {
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Позвонить', type: 'TASK_DAY', tagIds: [] })!
    stubAgent([{ kind: 'completeTask', payload: { id: task.id } }])
    const timi = useTimi()
    timi.newChat()
    await timi.send('закрой задачу')
    expect(tasks.tasks.find((item) => item.id === task.id)!.done).toBe(true)

    const row = timi.appliedActions.value.find((item) => item.undoable)!
    timi.undoAppliedAction(row.id)
    expect(tasks.tasks.find((item) => item.id === task.id)!.done).toBe(false)
  })

  it('отмена переименования возвращает прежний заголовок', async () => {
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Старое имя', type: 'TASK_DAY', tagIds: [] })!
    stubAgent([{ kind: 'updateTask', payload: { id: task.id, newTitle: 'Новое имя' } }])
    const timi = useTimi()
    timi.newChat()
    await timi.send('переименуй')
    expect(tasks.tasks.find((item) => item.id === task.id)!.title).toBe('Новое имя')

    const row = timi.appliedActions.value.find((item) => item.undoable)!
    timi.undoAppliedAction(row.id)
    expect(tasks.tasks.find((item) => item.id === task.id)!.title).toBe('Старое имя')
  })
})

describe('TimiPanel: фокус при открытии и закрытии отчёта', () => {
  const four = [
    { kind: 'createTask', payload: { title: 'Первое' } },
    { kind: 'createTask', payload: { title: 'Второе' } },
    { kind: 'createTask', payload: { title: 'Третье' } },
    { kind: 'createTask', payload: { title: 'Четвёртое' } },
  ]

  // Панель телепортируется в body, стаб оставляет разметку внутри wrapper.
  const mountPanel = () =>
    mount(TimiPanel, { attachTo: document.body, global: { stubs: { teleport: true } } })

  beforeEach(() => {
    setActivePinia(createPinia())
    window.innerWidth = 1440
    window.dispatchEvent(new Event('resize'))
  })

  afterEach(() => {
    vi.mocked($fetch).mockReset()
  })

  it('открытие отчёта снимает фокус с поля ввода', async () => {
    stubAgent(four)
    const wrapper = mountPanel()
    const timi = useTimi()
    timi.newChat()
    const field = wrapper.get('textarea')
    field.element.focus()
    expect(document.activeElement).toBe(field.element)

    await timi.send('сделай четыре дела')
    await nextTick()
    await nextTick()

    expect(wrapper.find('.timi-report').exists()).toBe(true)
    expect(document.activeElement).not.toBe(field.element)
    wrapper.unmount()
  })

  it('закрытие отчёта возвращает фокус на кнопку, а не в поле', async () => {
    stubAgent(four)
    const wrapper = mountPanel()
    const timi = useTimi()
    timi.newChat()
    await timi.send('сделай четыре дела')
    await nextTick()
    await nextTick()

    await wrapper.get('.timi-report__close').trigger('click')
    await nextTick()
    await nextTick()

    const field = wrapper.get('textarea')
    expect(document.activeElement).not.toBe(field.element)
    expect(document.activeElement).toBe(wrapper.get('[aria-label="Новый чат"]').element)
    wrapper.unmount()
  })

  it('на мобиле закрытие отчёта не поднимает клавиатуру', async () => {
    window.innerWidth = 390
    window.dispatchEvent(new Event('resize'))
    stubAgent(four)
    const wrapper = mountPanel()
    const timi = useTimi()
    timi.newChat()
    await timi.send('сделай четыре дела')
    await nextTick()
    await nextTick()

    await wrapper.get('.timi-report__close').trigger('click')
    await nextTick()
    await nextTick()

    expect(document.activeElement).not.toBe(wrapper.get('textarea').element)
    wrapper.unmount()
  })
})

describe('TimiReport: фокус после отмены строки', () => {
  const three = [row({ id: 'a1' }), row({ id: 'a2' }), row({ id: 'a3' })]

  it('ведёт фокус на отмену следующей строки', async () => {
    const wrapper = mount(TimiReport, { props: { actions: three }, attachTo: document.body })
    const click = wrapper.findAll('.timi-report__undo')[1].trigger('click')
    await wrapper.setProps({ actions: [three[0], three[2]] })
    await click
    await nextTick()
    const buttons = wrapper.findAll('.timi-report__undo')
    expect(document.activeElement).toBe(buttons[1].element)
    wrapper.unmount()
  })

  it('после отмены последней строки фокус уходит на предыдущую', async () => {
    const wrapper = mount(TimiReport, { props: { actions: three }, attachTo: document.body })
    const click = wrapper.findAll('.timi-report__undo')[2].trigger('click')
    await wrapper.setProps({ actions: [three[0], three[1]] })
    await click
    await nextTick()
    const buttons = wrapper.findAll('.timi-report__undo')
    expect(document.activeElement).toBe(buttons[1].element)
    wrapper.unmount()
  })

  it('когда строк не осталось, фокус уходит на кнопку закрытия', async () => {
    const wrapper = mount(TimiReport, { props: { actions: [three[0]] }, attachTo: document.body })
    const click = wrapper.get('.timi-report__undo').trigger('click')
    await wrapper.setProps({ actions: [] })
    await click
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('.timi-report__close').element)
    wrapper.unmount()
  })
})