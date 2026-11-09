import { computed, ref } from 'vue'
import { useTasksStore } from '~/stores/tasks.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useRewardsStore } from '~/stores/rewards.store'
import { useAuthStore } from '~/stores/auth.store'
import { getLocalDateKey } from '~/utils/analyticsMath'
import type { TaskType } from '~/types/task.types'

/**
 * Тими — агент рабочего пространства (тикет 0008).
 *
 * Состояние на устройстве: чаты и сообщения в памяти модуля, устойчивые факты —
 * в localStorage. Мозг живёт на сервере: `POST /api/ai/act` собирает снимок
 * рабочего пространства, зовёт модель и возвращает нормализованный ответ
 * (текст, вопрос с вариантами, действия). Действия применяет клиент — сервер
 * их только проверяет.
 */

export interface TimiWidgetItem {
  icon?: string
  label: string
  value?: string
  hint?: string
}

export interface TimiWidget {
  kind: 'cards' | 'stats' | 'list'
  title?: string
  items: TimiWidgetItem[]
}

export interface TimiMessage {
  id: string
  role: 'agent' | 'user'
  text: string
  /** Уточняющий вопрос: показывается под текстом, варианты — кнопками. */
  question?: string | null
  options?: string[]
  /** Уже применённые действия — короткой строкой под ответом. */
  actions?: string[]
  /** Поисковый запрос, если агент смотрел данные в интернете. */
  searched?: string
  /** Кастомная вёрстка ответа: карточки, метрики или список. */
  widget?: TimiWidget | null
}

/** Один разговор с Тими: идентификатор и сообщения. */
export interface TimiChat {
  id: string
  /** Серверный идентификатор: появляется после первого ответа аккаунта. */
  serverId?: string
  messages: TimiMessage[]
}

export type TimiStatus = 'idle' | 'typing' | 'error'

export const TIMI_ERROR_TEXT = 'Ответ не сложился. Повторите попытку или напишите позже.'
export const TIMI_UNAVAILABLE_TEXT = 'Агент пока не подключён: на сервере нет ключа модели.'

/** Строки Перы: подпись под dot-matrix цифрой задач дня. */
export const TIMI_TASK_CAPTION = {
  one: 'задача',
  few: 'задачи',
  many: 'задач',
} as const

/** Призывы написать агенту; день года по модулю, смена в полночь. */
export const TIMI_DAY_PHRASES = [
  'Спросите Тими, с чего начать сегодня',
  'Расскажите Тими о задаче — он разложит её по шагам',
  'Попросите Тими собрать привычки в один маршрут',
  'Спросите Тими, как уложить день в график',
  'Тими подскажет, какое дело стоит сделать первым',
  'Доверьте Тими разбор прошедшей недели',
  'Начните диалог: спросите Тими о самой сложной задаче',
  'Попросите Тими упростить большой план',
  'Спросите Тими, что откладывать нельзя',
  'Тими соберёт разрозненные дела в список — напишите ему',
] as const

/** Номер дня года (1..366). */
export function dayOfYear(date: Date): number {
  const startOfYear = new Date(date.getFullYear(), 0, 1)
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((midnight.getTime() - startOfYear.getTime()) / 86400000) + 1
}

export function timiPhraseOfDay(now: Date = new Date()): string {
  return TIMI_DAY_PHRASES[dayOfYear(now) % TIMI_DAY_PHRASES.length]
}

// ── Состояние ───────────────────────────────────────────────────────────────
const chats = ref<TimiChat[]>([{ id: 'chat-1', messages: [] }])
let chatSeq = 2
const activeChatId = ref('chat-1')
const status = ref<TimiStatus>('idle')

// Вопрос, на который человек ещё не ответил: варианты живут в панели, а не в
// ленте. Сбрасываются выбором, отправкой текста, новым/переключённым чатом.
const pendingChoices = ref<{ chatId: string; messageId: string; options: string[] } | null>(null)

// Долгий план: пока модель ищет и строит, человек должен видеть, что работа
// идёт, а не пустой экран. Флаг снимается вместе с ответом.
const buildingPlan = ref(false)
// Применённые действия показываем в панели, а не текстом в ленте.
const appliedActions = ref<string[]>([])

const PLAN_REQUEST_RE = /(план|планир|стратег|дорожн|roadmap|как достич|как добить|цел[ьи])/i

const activeChat = computed(
  () => chats.value.find((chat) => chat.id === activeChatId.value) ?? chats.value[0],
)
const messages = computed(() => activeChat.value.messages)

let nextId = 1

function setActiveMessages(next: TimiMessage[]) {
  chats.value = chats.value.map((chat) =>
    chat.id === activeChatId.value ? { ...chat, messages: next } : chat,
  )
}

function pushMessage(role: TimiMessage['role'], text: string, extra: Partial<TimiMessage> = {}) {
  const id = `timi-${nextId++}`
  setActiveMessages([...messages.value, { id, role, text, ...extra }])
  return id
}

// ── Память на устройстве ────────────────────────────────────────────────────
// Ключ включает владельца: на общем браузере факты одного аккаунта не уходят
// в модель под другим. Гость — отдельное пространство `guest`.
const MEMORY_PREFIX = 'cof-timi-memory'
const MEMORY_LIMIT = 20

function memoryKey(owner: string): string {
  return `${MEMORY_PREFIX}:${owner}`
}

function readMemory(owner: string): string[] {
  if (!import.meta.client) return []
  try {
    const raw = localStorage.getItem(memoryKey(owner))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, MEMORY_LIMIT)
      : []
  } catch {
    return []
  }
}

const memory = ref<string[]>([])
let memoryOwner = ''

function persistMemory() {
  if (!import.meta.client || !memoryOwner) return
  try {
    localStorage.setItem(memoryKey(memoryOwner), JSON.stringify(memory.value.slice(0, MEMORY_LIMIT)))
  } catch {
    // Переполненное хранилище не должно ломать диалог.
  }
}

/** Смена аккаунта в одном браузере: своя память, свой пустой чат. */
function bindOwner(owner: string) {
  if (owner === memoryOwner) return
  memoryOwner = owner
  memory.value = readMemory(owner)
  chats.value = [{ id: 'chat-1', messages: [] }]
  chatSeq = 2
  activeChatId.value = 'chat-1'
  buildingPlan.value = false
  status.value = 'idle'
}

function currentOwner(): string {
  try {
    return useAuthStore().currentUser?.id ?? 'guest'
  } catch {
    return 'guest'
  }
}

// ── Снимок рабочего пространства для модели ─────────────────────────────────
function buildSnapshot() {
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const today = getLocalDateKey(new Date())
  const open = tasks.tasks.filter((task) => !task.done)

  return {
    boards: (branches.boards || []).slice(0, 8).map((board) => ({
      id: board.id,
      name: board.name,
      branches: board.branches?.length ?? 0,
    })),
    tasks: open.slice(0, 40).map((task) => ({
      id: task.id,
      title: task.title,
      type: task.type,
      due: task.targetDate || undefined,
    })),
    habits: open
      .filter((task) => task.type === 'HABIT')
      .slice(0, 20)
      .map((task) => ({ id: task.id, title: task.title })),
    stats: {
      doneToday: tasks.completionLog.filter(
        (entry) => getLocalDateKey(new Date(entry.at)) === today,
      ).length,
    },
  }
}

// ── Действия агента ─────────────────────────────────────────────────────────
interface TimiAction {
  kind: string
  payload: Record<string, unknown>
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Применяет проверенные сервером действия к сторам. Возвращает короткие
 * подписи для сообщения. Неизвестное действие просто пропускается.
 */
function applyActions(actions: TimiAction[] | undefined): string[] {
  if (!actions?.length) return []
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const applied: string[] = []

  for (const action of actions) {
    const payload = action.payload || {}
    switch (action.kind) {
      case 'createTask': {
        const title = str(payload.title)
        if (!title) break
        const type = (str(payload.type) || 'TASK_DAY') as TaskType
        // Правило трёх: если активные слоты заняты — задача уходит в архив,
        // а не теряется. Явный archived от модели тоже уважаем.
        const archived = payload.archived === true || !tasks.canAddTask(type)
        const created = tasks.addTask({
          title,
          type,
          tagIds: [],
          targetDate: str(payload.dueDate) || undefined,
          archivedAt: archived ? Date.now() : undefined,
        })
        if (created) {
          applied.push(
            archived ? `Добавил в архив «${created.title}»` : `Добавил задачу «${created.title}»`,
          )
        } else applied.push(`Не добавил «${title}»: лимит задач на период`)
        break
      }
      case 'completeTask': {
        const id = str(payload.id)
        const title = str(payload.title).toLowerCase()
        const task = id
          ? tasks.tasks.find((item) => item.id === id)
          : tasks.tasks.find((item) => !item.done && item.title.toLowerCase() === title)
        if (task) {
          tasks.completeTask(task.id)
          applied.push(`Отметил «${task.title}»`)
        }
        break
      }
      case 'createHabit': {
        const title = str(payload.title)
        if (!title) break
        const habit = tasks.addTask({ title, type: 'HABIT', tagIds: [] })
        if (habit) applied.push(`Добавил привычку «${habit.title}»`)
        else applied.push(`Не добавил привычку «${title}»: лимит`)
        break
      }
      case 'updateTask': {
        const id = str(payload.id)
        const title = str(payload.title).toLowerCase()
        const task = id
          ? tasks.tasks.find((item) => item.id === id)
          : tasks.tasks.find((item) => item.title.toLowerCase() === title)
        if (!task) break
        const newTitle = str(payload.newTitle)
        const type = str(payload.type).toUpperCase()
        const dueDate = str(payload.dueDate)
        const updates: Record<string, unknown> = {}
        if (newTitle) updates.title = newTitle
        if (type) updates.type = type
        if (dueDate) updates.targetDate = dueDate
        if (!Object.keys(updates).length) break
        tasks.updateTask(task.id, updates as never)
        applied.push(`Обновил «${newTitle || task.title}»`)
        break
      }
      case 'deleteTask': {
        // Только по id: название могло совпасть с доской или другой задачей.
        const id = str(payload.id)
        if (!id) break
        const task = tasks.tasks.find((item) => item.id === id)
        if (!task) break
        tasks.deleteTask(task.id)
        applied.push(`Удалил «${task.title}»`)
        break
      }
      case 'createBranch': {
        const title = str(payload.title)
        if (!title) break
        branches.addBranch(title, '🎯')
        applied.push(`Добавил ветку «${title}»`)
        break
      }
      case 'createMilestone': {
        const title = str(payload.title)
        if (!title) break
        const branchName = str(payload.branch)
        const branch = branchName
          ? branches.branches.find((item) => item.displayName === branchName)
          : undefined
        branches.addMilestone(branch?.id ?? null, title)
        applied.push(`Добавил этап «${title}»`)
        break
      }
      case 'createReward': {
        const title = str(payload.title)
        if (!title) break
        const rewards = useRewardsStore()
        rewards.addReward({ title })
        applied.push(`Добавил награду «${title}»`)
        break
      }
      default:
        break
    }
  }

  return applied
}

// ── Отправка ────────────────────────────────────────────────────────────────
// Ошибки модели — человеческим голосом: десять фраз, без повтора подряд.
export const TIMI_ERROR_LINES = [
  'Простите, Тими приболел. Полечит горло и вернётся.',
  'Тими спит. Мы попробуем его разбудить.',
  'Тими убежал за кофе. Обещал вернуться.',
  'Тими задумался и потерял мысль. Повторите, пожалуйста.',
  'Тими уронил идею. Сейчас поднимет.',
  'Тими чихнул и растерял слова. Ещё раз?',
  'Тими медитирует. Ответ придёт после вдоха.',
  'Тими застрял в пробке на пути к ответу.',
  'Тими перегрелся от умных мыслей. Минуту.',
  'Тими ушёл искать вдохновение. Скоро вернётся.',
] as const

export const TIMI_ERROR_TOPIC = 'Тими приболел'

let lastErrorPick = -1

export function timiErrorLine(): string {
  let index = Math.floor(Math.random() * TIMI_ERROR_LINES.length)
  if (index === lastErrorPick) index = (index + 1) % TIMI_ERROR_LINES.length
  lastErrorPick = index
  return TIMI_ERROR_LINES[index]
}

function errorText(error: unknown): string {
  const statusCode =
    (error as { statusCode?: number })?.statusCode ?? (error as { status?: number })?.status ?? 0
  if (statusCode === 503) return TIMI_UNAVAILABLE_TEXT
  if (statusCode === 429) return 'Слишком часто. Подожди минуту и повтори.'
  return timiErrorLine()
}

export function useTimi() {
  bindOwner(currentOwner())

  async function send(text: string, options: { appendUser?: boolean } = {}) {
    const trimmed = text.trim()
    if (!trimmed) {
      status.value = 'error'
      return
    }
    if (status.value === 'typing') return

    // Человек пишет сам — вопрос с вариантами больше не активен.
    pendingChoices.value = null

    const chatId = activeChatId.value
    const sourceChat = chats.value.find((chat) => chat.id === chatId)
    const history = messages.value.slice(-20).map((message) => ({
      role: message.role === 'agent' ? ('assistant' as const) : ('user' as const),
      text: message.text,
    }))

    if (options.appendUser !== false) pushMessage('user', trimmed)
    status.value = 'typing'
    // План строится до минуты: показываем это в ленте и панели.
    buildingPlan.value = PLAN_REQUEST_RE.test(trimmed)

    try {
      const response = await $fetch<{
        chatId: string
        reply: {
        message: string
        question: string | null
        options: string[]
        actions: TimiAction[]
        widget?: TimiWidget | null
      }
        persisted: boolean
        searched?: string | null
        memory: string[]
      }>('/api/ai/act', {
        method: 'POST',
        body: {
          // Сервер принимает только свой chatId; локальный id — лишь первый
          // заход, дальше живёт serverId из ответа.
          chatId: sourceChat?.serverId ?? chatId,
          text: trimmed,
          snapshot: buildSnapshot(),
          history,
          localMemory: memory.value,
        },
      })

      // Пользователь мог переключить чат, пока модель думала: ответ кладём
      // в тот чат, из которого отправляли.
      const target = chats.value.find((chat) => chat.id === chatId)
      if (!target) {
        buildingPlan.value = false
        status.value = 'idle'
        return
      }
      if (response.persisted && response.chatId) target.serverId = response.chatId
      const applied = applyActions(response.reply?.actions)
      appliedActions.value = applied
      const messageId = `timi-${nextId++}`
      target.messages = [
        ...target.messages,
        {
          id: messageId,
          role: 'agent',
          text: response.reply.message,
          question: response.reply.question,
          options: response.reply.options,
          actions: applied,
          searched: response.searched || undefined,
          widget: response.reply.widget ?? null,
        },
      ]

      // Вопрос с вариантами — в панель, пока человек не выберет или не напишет.
      if (response.reply.options.length && chatId === activeChatId.value) {
        pendingChoices.value = {
          chatId,
          messageId,
          options: response.reply.options,
        }
      }

      if (Array.isArray(response.memory)) {
        memory.value = response.memory.slice(0, MEMORY_LIMIT)
        persistMemory()
      }
      buildingPlan.value = false
      status.value = 'idle'
    } catch (error) {
      pushMessage('agent', errorText(error))
      status.value = 'error'
    }
  }

  function askOption(option: string) {
    pendingChoices.value = null
    void send(option)
  }

  /**
   * Правка своего сообщения: всё после него удаляется, запрос уходит заново
   * с исправленным текстом.
   */
  async function editUserMessage(messageId: string, text: string) {
    const trimmed = text.trim()
    if (!trimmed || status.value === 'typing') return
    const list = messages.value
    const index = list.findIndex(
      (message) => message.id === messageId && message.role === 'user',
    )
    if (index === -1) return

    setActiveMessages([
      ...list.slice(0, index),
      { ...list[index], text: trimmed },
    ])
    await send(trimmed, { appendUser: false })
  }

  /** Повторить последний запрос: ответ агента убираем и спрашиваем снова. */
  async function retryLast() {
    if (status.value === 'typing') return
    const list = messages.value
    let index = -1
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].role === 'user') {
        index = i
        break
      }
    }
    if (index === -1) return

    const text = list[index].text
    setActiveMessages(list.slice(0, index + 1))
    await send(text, { appendUser: false })
  }

  function clear() {
    setActiveMessages([])
    pendingChoices.value = null
    buildingPlan.value = false
    status.value = 'idle'
  }

  function newChat() {
    const chat: TimiChat = { id: `chat-${chatSeq++}`, messages: [] }
    chats.value = [...chats.value, chat]
    activeChatId.value = chat.id
    buildingPlan.value = false
    status.value = 'idle'
  }

  function switchChat(id: string) {
    if (id === activeChatId.value) return
    if (!chats.value.some((chat) => chat.id === id)) return
    activeChatId.value = id
    buildingPlan.value = false
    status.value = 'idle'
    pendingChoices.value = null
    const chat = chats.value.find((item) => item.id === id)
    if (chat?.serverId && !chat.messages.length) void loadMessagesFor(id)
  }

  function deleteChat(id: string) {
    const index = chats.value.findIndex((chat) => chat.id === id)
    if (index === -1) return
    const removed = chats.value[index]
    // Серверная история удаляется каскадом; локальная — сразу.
    if (removed.serverId) {
      void $fetch(`/api/ai/chats/${removed.serverId}`, { method: 'DELETE' }).catch(() => {})
    }
    const rest = chats.value.filter((chat) => chat.id !== id)
    chats.value = rest
    pendingChoices.value = null
    if (activeChatId.value !== id) return
    const next = rest[Math.min(index, rest.length - 1)]
    if (next) {
      activeChatId.value = next.id
    } else {
      const fresh: TimiChat = { id: `chat-${chatSeq++}`, messages: [] }
      chats.value = [fresh]
      activeChatId.value = fresh.id
    }
    buildingPlan.value = false
    status.value = 'idle'
  }

  /**
   * Подтягивает историю аккаунта: список чатов и сообщения активного.
   * Без сессии/базы сервер отвечает `persisted: false` — остаёмся локальными.
   */
  async function loadHistory() {
    if (!import.meta.client) return
    try {
      const response = await $fetch<{
        chats: Array<{ id: string; title: string; updatedAt: string }>
        persisted: boolean
      }>('/api/ai/chats')
      if (!response.persisted || !response.chats?.length) return

      const serverChats: TimiChat[] = response.chats.map((chat) => ({
        id: chat.id,
        serverId: chat.id,
        messages: [],
      }))
      chats.value = serverChats
      activeChatId.value = serverChats[0].id
      await loadMessagesFor(serverChats[0].id)
    } catch {
      // История не критична: диалог продолжается локально.
    }
  }

  async function loadMessagesFor(chatId: string) {
    const chat = chats.value.find((item) => item.id === chatId)
    if (!chat?.serverId) return
    try {
      const response = await $fetch<{
        messages: Array<{
          role: 'user' | 'assistant'
          text: string
          widget?: TimiWidget | null
        }>
      }>(`/api/ai/chats/${chat.serverId}`)
      chat.messages = response.messages.map((row) => ({
        id: `timi-${nextId++}`,
        role: row.role === 'assistant' ? 'agent' : 'user',
        text: row.text,
        widget: row.widget ?? null,
      }))
    } catch {
      // Молча: пустая лента не ломает чат.
    }
  }

  return {
    chats: computed(() => chats.value),
    activeChatId,
    messages,
    status: computed(() => status.value),
    memory: computed(() => memory.value),
    buildingPlan: computed(() => buildingPlan.value),
    appliedActions: computed(() => appliedActions.value),
    pendingOptions: computed(() =>
      pendingChoices.value && pendingChoices.value.chatId === activeChatId.value
        ? pendingChoices.value.options
        : [],
    ),
    send,
    editUserMessage,
    retryLast,
    askOption,
    clear,
    newChat,
    switchChat,
    deleteChat,
    loadHistory,
  }
}

// ── Дисциплина как мера красного ────────────────────────────────────────────
const DISCIPLINE_WINDOW_DAYS = 7
const DISCIPLINE_RED_MAX = 45

export function timiDisciplineRedMix(): number {
  const tasks = useTasksStore()
  const cutoff = Date.now() - DISCIPLINE_WINDOW_DAYS * 24 * 60 * 60 * 1000
  const recent = tasks.completionLog.filter((entry) => entry.at >= cutoff)
  const hasHabits = tasks.tasks.some((task) => task.type === 'HABIT' && !task.done)
  if (!hasHabits && recent.length === 0) return 0

  const habitDays = new Set(
    recent
      .filter((entry) => entry.type === 'HABIT')
      .map((entry) => getLocalDateKey(new Date(entry.at))),
  ).size
  const activeDays = new Set(recent.map((entry) => getLocalDateKey(new Date(entry.at)))).size

  const habitScore = hasHabits ? Math.min(1, habitDays / DISCIPLINE_WINDOW_DAYS) : 1
  const flowScore = Math.min(1, activeDays / DISCIPLINE_WINDOW_DAYS)
  const score = 0.6 * habitScore + 0.4 * flowScore
  return Math.round((1 - score) * DISCIPLINE_RED_MAX)
}
