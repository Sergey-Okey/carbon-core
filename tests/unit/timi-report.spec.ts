import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { useTimi } from '~/composables/useTimi'
import { useTimiDemoQuota } from '~/composables/useTimiDemoQuota'
import { useAuthStore } from '~/stores/auth.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useUserStore } from '~/stores/user.store'
import { $fetch } from '#build/fetch'

import TimiReport from '~/components/ai/TimiReport.vue'
import TimiChoices from '~/components/ai/TimiChoices.vue'
import TimiMessage from '~/components/ai/TimiMessage.vue'
import TimiPanel from '~/components/ai/TimiPanel.vue'
import type { TimiActionReport, TimiOption } from '~/composables/useTimi'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

enableAutoUnmount(afterEach)

const FIELD = '[aria-label="Тими"]'
const CLOSE_REPORT = '[aria-label="Закрыть отчёт"]'
const NEW_CHAT = '[aria-label="Новый чат"]'
const UNDO = '[aria-label^="Отменить:"]'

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
    expect(wrapper.get('.timi-report__title').text()).toBe('Локальные изменения')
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

  it('оставляет вопрос в переписке, когда панель вариантов больше недоступна', async () => {
    const message = { id: 'm1', role: 'agent' as const, text: 'Уточню.', question: 'С чего начать?', options }
    const wrapper = mount(TimiMessage, {
      props: { message, mobileWorkspace: true, latest: true, questionInPanel: true },
      global: { stubs: { TimiAvatar: true } },
    })
    expect(wrapper.text()).not.toContain(message.question)
    await wrapper.setProps({ questionInPanel: false })
    expect(wrapper.text()).toContain(message.question)
    await wrapper.setProps({ message: { ...message, text: message.question } })
    expect(wrapper.findAll('.timi-message__bubble')).toHaveLength(1)
  })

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

  it('показывает разные безопасные иконки для старых и повреждённых вариантов', () => {
    const wrapper = mount(TimiChoices, {
      props: {
        mobile: true,
        question: 'Что важно?',
        options: [
          { label: 'Бюджет' },
          { label: 'Список шагов', icon: 'wallet' },
          { label: 'Поиск рынка', icon: '<svg>' },
          { label: 'Завтра', icon: 'constructor' },
        ],
      },
    })
    expect(wrapper.findAll('.timi-panel__choice-icon').map(icon => icon.attributes('data-icon')))
      .toEqual(['wallet', 'list', 'search', 'calendar'])
    expect(wrapper.findAll('.timi-panel__choice')).toHaveLength(4)
    for (const button of wrapper.findAll('.timi-panel__choice')) {
      expect(button.findAll('svg')).toHaveLength(1)
      expect(button.find('.timi-panel__choice-arrow').exists()).toBe(false)
    }
    wrapper.unmount()
  })

  it('держит восемь вариантов без потери строк', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ label: `Вариант ${i + 1}` }))
    const wrapper = mount(TimiChoices, { props: { question: '', options: eight } })
    expect(wrapper.findAll('.timi-panel__choice')).toHaveLength(8)
  })
})

function stubAgent(
  actions: Array<{ kind: string, payload?: Record<string, unknown> }>,
  options: TimiOption[] = [],
) {
  vi.mocked($fetch).mockResolvedValue({
    chatId: 'chat-1',
    reply: { message: 'Готово', question: null, options, actions },
    persisted: false,
    memory: [],
  } as never)
}

function setupTimiAccount() {
  setActivePinia(createPinia())
  Object.assign(useAuthStore(), { currentUser: { id: 'timi-unit-user' }, isAuthenticated: true, authMode: 'local' })
  useBranchesStore().ensureBoardsHydrated()
}

describe('useTimi: отмена действия', () => {
  beforeEach(setupTimiAccount)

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
    timi.clear()
    await timi.send('отметь воду')
    await flushPromises()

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
    timi.clear()
    await timi.send('отметь зарядку')
    await flushPromises()
    const row = timi.appliedActions.value.find((item) => item.undoable)!

    timi.undoAppliedAction(row.id)
    const snapshot = JSON.stringify({
      tasks: tasks.tasks,
      log: tasks.completionLog,
      history: tasks.completedTasksHistory,
      points: useUserStore().leaguePoints,
      count: useUserStore().completedTasksCount,
    })
    timi.undoAppliedAction(row.id)
    expect(JSON.stringify({
      tasks: tasks.tasks,
      log: tasks.completionLog,
      history: tasks.completedTasksHistory,
      points: useUserStore().leaguePoints,
      count: useUserStore().completedTasksCount,
    })).toBe(snapshot)
  })

  it('отмена обычной задачи возвращает её и статистику, сохраняя чужое выполнение', async () => {
    const tasks = useTasksStore()
    const user = useUserStore()
    const other = tasks.addTask({ title: 'Уже сделано', type: 'TASK_WEEK', tagIds: [] })!
    tasks.completeTask(other.id)
    const logBefore = JSON.parse(JSON.stringify(tasks.completionLog))
    const historyBefore = JSON.parse(JSON.stringify(tasks.completedTasksHistory))
    const pointsBefore = user.leaguePoints
    const countBefore = user.completedTasksCount
    const task = tasks.addTask({ title: 'Позвонить', type: 'TASK_DAY', tagIds: [] })!
    stubAgent([{ kind: 'completeTask', payload: { id: task.id } }])
    const timi = useTimi()
    timi.clear()
    await timi.send('закрой задачу')
    await flushPromises()
    expect(tasks.tasks.find((item) => item.id === task.id)!.done).toBe(true)
    expect(tasks.completionLog).toHaveLength(logBefore.length + 1)
    expect(user.completedTasksCount).toBe(countBefore + 1)
    expect(user.leaguePoints).toBeGreaterThan(pointsBefore)

    const row = timi.appliedActions.value.find((item) => item.undoable)!
    timi.undoAppliedAction(row.id)
    expect(tasks.tasks.find((item) => item.id === task.id)).toMatchObject({ done: false })
    expect(tasks.tasks.find((item) => item.id === task.id)!.completedAt).toBeUndefined()
    expect(tasks.tasks.find((item) => item.id === other.id)!.done).toBe(true)
    expect(tasks.completionLog).toEqual(logBefore)
    expect(tasks.completedTasksHistory).toEqual(historyBefore)
    expect(user.completedTasksCount).toBe(countBefore)
    expect(timi.appliedActions.value).toEqual([])
    expect(user.leaguePoints).toBe(pointsBefore)
  })

  it('отмена переименования возвращает прежний заголовок', async () => {
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Старое имя', type: 'TASK_DAY', tagIds: [] })!
    stubAgent([{ kind: 'updateTask', payload: { id: task.id, newTitle: 'Новое имя' } }])
    const timi = useTimi()
    timi.clear()
    await timi.send('переименуй')
    await flushPromises()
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

  const mountPanel = () => {
    const component = mount(TimiPanel, { attachTo: document.body })
    const field = document.querySelector<HTMLTextAreaElement>(FIELD)!
    const root = field.closest<HTMLElement>('.timi-panel')
    if (!root) throw new Error('Timi panel root is missing')
    const wrapper = new DOMWrapper(root)
    return Object.assign(wrapper, { findComponent: component.findComponent.bind(component) })
  }
  type Panel = ReturnType<typeof mountPanel>
  const buttonWithText = (wrapper: Panel, text: string) => {
    const button = wrapper.findAll('button').find((item) => item.text() === text)
    expect(button, text).toBeDefined()
    return button!
  }
  const setWidth = (width: number) => {
    window.innerWidth = width
    window.dispatchEvent(new Event('resize'))
  }
  const close = async (wrapper: Panel, via: string) => {
    if (via === 'Escape') await wrapper.get(CLOSE_REPORT).trigger('keydown', { key: 'Escape' })
    else if (via === 'Готово') await buttonWithText(wrapper, via).trigger('click')
    else await wrapper.get(CLOSE_REPORT).trigger('click')
    await flushPromises()
  }
  const originalWidth = window.innerWidth
  const originalHeight = window.innerHeight

  beforeEach(() => {
    setupTimiAccount()
    useTimi().clear()
    setWidth(1440)
    window.innerHeight = 900
    vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 900, offsetTop: 0 }))
  })

  afterEach(() => {
    useTimi().clear()
    vi.mocked($fetch).mockReset()
    vi.unstubAllGlobals()
    window.innerHeight = originalHeight
    setWidth(originalWidth)
  })

  it.each([true, false])('таймер не перекрывается контекстом карточки и уступает место вводу после обновления, mobile=%s', async mobileWorkspace => {
    setWidth(mobileWorkspace ? 320 : 1440)
    vi.useFakeTimers()
    try {
      const wrapper = mount(TimiPanel, {
        props: { mobileWorkspace, docked: !mobileWorkspace },
        global: { stubs: { teleport: true, SubscriptionFog: true } },
      })
      const apply = useTimiDemoQuota().captureSession()
      useTimi().pendingCard.value = { kind: 'task', id: 't1', title: 'Доклад', boardId: 'b1' }
      apply({ limit: 3, remaining: 0, resetAt: Date.now() + 10_800_000 })
      await nextTick()
      const timer = wrapper.get('[role="timer"]')
      expect(timer.text()).toContain('03:00:00')
      expect(timer.attributes('aria-live')).toBe('off')
      expect(wrapper.find('textarea').exists()).toBe(false)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(timer.text()).toContain('02:59:59')
      vi.setSystemTime(Date.now() + 10_797_000)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(timer.text()).toContain('00:00:01')
      await vi.advanceTimersByTimeAsync(1_000)
      expect(wrapper.get('.timi-panel__quota').text()).toContain('Проверяю лимит')
      expect(wrapper.find('textarea').exists()).toBe(false)
      apply({ limit: 3, remaining: 3, resetAt: 0 })
      await nextTick()
      expect(wrapper.find('[role="timer"]').exists()).toBe(false)
      expect(wrapper.find('textarea').exists()).toBe(true)
    } finally {
      useTimi().pendingCard.value = null
      vi.useRealTimers()
    }
  })

  it('Enter во время IME не отменяет композицию и не отправляет сообщение', async () => {
    const wrapper = mount(TimiPanel, { props: { mobileWorkspace: true }, global: { stubs: { teleport: true } } })
    const input = wrapper.get<HTMLTextAreaElement>('textarea')
    await input.setValue('文字')
    const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.element.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(false)
    expect(input.element.value).toBe('文字')
    expect(useTimi().messages.value).toHaveLength(0)
    expect(vi.mocked($fetch).mock.calls.some(([url]) => url === '/api/ai/act')).toBe(false)
  })

  it('на мобильном открывает вложения из команды без отправки в чат', async () => {
    setWidth(390)
    const wrapper = mount(TimiPanel, { props: { mobileWorkspace: true }, global: { stubs: { teleport: true } } })
    const input = wrapper.get<HTMLTextAreaElement>('textarea')
    await input.setValue('Тими, открой вложения!')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.find('[aria-label="Выбрать текстовый файл"]').exists()).toBe(true)
    expect(useTimi().draft.value).toBe('')
    expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe('')
    expect(useTimi().messages.value).toHaveLength(0)
    expect(vi.mocked($fetch).mock.calls.some(([url]) => url === '/api/ai/act')).toBe(false)
  })

  it('выбор подсказки не стирает набранный текст', async () => {
    setWidth(390)
    const wrapper = mount(TimiPanel, { props: { mobileWorkspace: true }, global: { stubs: { teleport: true } } })
    stubAgent([], [{ label: 'Продолжить' }])
    await useTimi().send('С чего начать?')
    await flushPromises()
    const input = wrapper.get<HTMLTextAreaElement>('textarea')
    await input.setValue('Черновик')
    await wrapper.get('.timi-panel__choice').trigger('click')
    await flushPromises()
    expect(useTimi().messages.value.at(-2)?.text).toBe('Продолжить')
    expect(input.element.value).toBe('Черновик')
  })

  it('открытие отчёта вызывает blur до удаления поля и гасит открытую клавиатуру', async () => {
    setWidth(390)
    stubAgent(four)
    const wrapper = mountPanel()
    const field = wrapper.get<HTMLTextAreaElement>(FIELD)
    field.element.focus()
    window.innerHeight = 600
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(document.activeElement).toBe(field.element)
    expect(wrapper.classes()).toContain('is-keyboard-open')
    const blur = field.element.blur.bind(field.element)
    const blurWhileMounted: boolean[] = []
    vi.spyOn(field.element, 'blur').mockImplementation(() => {
      blurWhileMounted.push(field.element.isConnected && !wrapper.findComponent(TimiReport).exists())
      blur()
    })

    await useTimi().send('сделай четыре дела')
    await flushPromises()

    expect(blurWhileMounted).toContain(true)
    expect(wrapper.find(FIELD).exists()).toBe(false)
    expect(wrapper.classes()).not.toContain('is-keyboard-open')
    expect(document.activeElement).toBe(wrapper.get(CLOSE_REPORT).element)
  })

  it.each(['крестик', 'Готово', 'Escape'])('%s возвращает фокус на отдельную кнопку остальных действий и позволяет снова открыть отчёт', async (via) => {
    stubAgent(four)
    const wrapper = mountPanel()
    await useTimi().send('сделай четыре дела')
    await flushPromises()

    await close(wrapper, via)

    expect(wrapper.findComponent(TimiReport).exists()).toBe(false)
    const more = wrapper.get('button.timi-panel__applied-more')
    expect(more.text()).toContain('Ещё 1')
    expect(document.activeElement).toBe(more.element)
    expect(document.activeElement).not.toBe(wrapper.get(FIELD).element)
    await more.trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get(CLOSE_REPORT).element)
  })

  it.each(['крестик', 'Готово', 'Escape'])('на мобиле 4→3 и %s возвращает фокус на Очистить чат без фокуса поля', async (via) => {
    setWidth(390)
    stubAgent(four)
    const wrapper = mountPanel()
    await useTimi().send('сделай четыре дела')
    await flushPromises()
    await wrapper.findAll(UNDO)[0].trigger('click')
    await flushPromises()
    expect(useTimi().appliedActions.value).toHaveLength(3)
    expect(wrapper.findComponent(TimiReport).exists()).toBe(true)
    const fieldFocus = vi.spyOn(HTMLTextAreaElement.prototype, 'focus')

    await close(wrapper, via)

    expect(wrapper.findComponent(TimiReport).exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[aria-label="Очистить чат"]').element)
    expect(fieldFocus).not.toHaveBeenCalled()
    expect(wrapper.classes()).not.toContain('is-keyboard-open')
  })

  it.each([1440, 390])('без кнопок-якорей при ширине %i фокусирует поле только на desktop', async (width) => {
    setWidth(width)
    stubAgent(four, [{ label: 'Продолжить' }, { label: 'Остановиться' }])
    const wrapper = mountPanel()
    await useTimi().send('сделай четыре дела')
    await flushPromises()
    await wrapper.findAll(UNDO)[0].trigger('click')
    await flushPromises()
    const fieldFocus = vi.spyOn(HTMLTextAreaElement.prototype, 'focus')

    await close(wrapper, 'Готово')

    expect(wrapper.findComponent(TimiChoices).exists()).toBe(true)
    expect(wrapper.find(NEW_CHAT).exists()).toBe(false)
    expect(wrapper.findAll('button').some((button) => button.text().includes('ещё'))).toBe(false)
    if (width === 390) {
      expect(fieldFocus).not.toHaveBeenCalled()
      expect(document.activeElement).not.toBe(wrapper.get(FIELD).element)
    } else {
      expect(fieldFocus).toHaveBeenCalledOnce()
      expect(document.activeElement).toBe(wrapper.get(FIELD).element)
    }
  })

  it.each([1440, 390])('отмена последней строки при ширине %i закрывает отчёт и сохраняет фокус в панели', async (width) => {
    setWidth(width)
    stubAgent(four)
    const wrapper = mountPanel()
    await useTimi().send('сделай четыре дела')
    await flushPromises()
    const fieldFocus = vi.spyOn(HTMLTextAreaElement.prototype, 'focus')

    for (let remaining = 3; remaining >= 0; remaining--) {
      const undo = wrapper.findAll<HTMLButtonElement>(UNDO)[0]
      undo.element.focus()
      await undo.trigger('click')
      await flushPromises()
      expect(useTimi().appliedActions.value).toHaveLength(remaining)
      if (remaining) {
        expect(document.activeElement).toBe(wrapper.findAll(UNDO)[0].element)
      }
    }

    expect(wrapper.findComponent(TimiReport).exists()).toBe(false)
    expect(wrapper.find(FIELD).exists()).toBe(true)
    if (width <= 767) {
      expect(document.activeElement).toBe(wrapper.get('[aria-label="Очистить чат"]').element)
      expect(fieldFocus).not.toHaveBeenCalled()
    } else {
      expect(wrapper.find(NEW_CHAT).exists()).toBe(false)
      expect(document.activeElement).toBe(wrapper.get(FIELD).element)
      expect(fieldFocus).toHaveBeenCalled()
    }
  })

  it('отмена в ask 5→4 не открывает отчёт и не прерывает ввод с клавиатурой', async () => {
    setWidth(390)
    stubAgent([...four, { kind: 'createTask', payload: { title: 'Пятое' } }])
    const wrapper = mountPanel()
    await useTimi().send('сделай пять дел')
    await flushPromises()
    await close(wrapper, 'Готово')
    const field = wrapper.get<HTMLTextAreaElement>(FIELD)
    field.element.focus()
    await field.setValue('продолжаю писать')
    window.innerHeight = 600
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(wrapper.classes()).toContain('is-keyboard-open')
    const blur = vi.spyOn(field.element, 'blur')

    await wrapper.findAll(UNDO)[0].trigger('click')
    await flushPromises()

    expect(useTimi().appliedActions.value).toHaveLength(4)
    expect(wrapper.findComponent(TimiReport).exists()).toBe(false)
    expect(document.activeElement).toBe(field.element)
    expect(field.element.value).toBe('продолжаю писать')
    expect(wrapper.classes()).toContain('is-keyboard-open')
    expect(blur).not.toHaveBeenCalled()
  })

  it('обнуление списка в ask не уводит фокус из поля', async () => {
    stubAgent(four.slice(0, 1))
    const wrapper = mountPanel()
    await useTimi().send('сделай одно дело')
    await flushPromises()
    const field = wrapper.get<HTMLTextAreaElement>(FIELD)
    field.element.focus()
    await field.setValue('черновик')

    await wrapper.get(UNDO).trigger('click')
    await flushPromises()

    expect(useTimi().appliedActions.value).toHaveLength(0)
    expect(wrapper.findComponent(TimiReport).exists()).toBe(false)
    expect(document.activeElement).toBe(field.element)
    expect(field.element.value).toBe('черновик')
  })
})

describe('TimiReport: фокус после отмены строки', () => {
  const three = [row({ id: 'a1' }), row({ id: 'a2' }), row({ id: 'a3' })]

  it('warn перед отменённой строкой не сдвигает фокус мимо следующей отмены', async () => {
    const actions = ref([
      row({ id: 'warning', kind: 'warn', text: 'Предупреждение', undoable: false }),
      row({ id: 'target', text: 'Отменяемая' }),
      row({ id: 'next', text: 'Следующая' }),
      row({ id: 'last', text: 'Последняя' }),
    ])
    const host = defineComponent({
      setup: () => () => h(TimiReport, {
        actions: actions.value,
        onUndo: (id: string) => { actions.value = actions.value.filter((item) => item.id !== id) },
      }),
    })
    const wrapper = mount(host, { attachTo: document.body })
    const target = wrapper.get<HTMLButtonElement>('[aria-label="Отменить: Отменяемая"]')
    target.element.focus()

    await target.trigger('click')
    await flushPromises()

    expect(wrapper.find('[aria-label="Отменить: Отменяемая"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[aria-label="Отменить: Следующая"]').element)
  })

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
