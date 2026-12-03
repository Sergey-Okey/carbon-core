import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { accessAwareStorage } from '~/utils/accessStorage'
import { browserLog } from '~/utils/browserLog'
import { getBackendFetchOptions } from '~/utils/backend'
import { useAuthStore } from '~/stores/auth.store'
import { useAccessStore } from '~/stores/access.store'
import { useSettingsStore } from '~/stores/settings.store'
import type {
  InboxActionKind,
  InboxNotification,
  NotificationCategory,
  NotificationType,
  NotifyOptions,
  PushOptions,
  ToastNotification,
  ToastOptions,
} from '~/types/notification.types'

const INBOX_LIMIT = 50
const TOAST_LIMIT = 4
const DEDUPE_MS = 5000
// Сколько тост живёт после того, как пользователь ушёл с него: на нулевом
// остатке он исчезал бы в момент снятия фокуса, и прочитать его было бы нельзя.
const TOAST_RESUME_MIN_MS = 800
const REMINDER_WEEKDAYS_MASK = 62
const REMINDER_SUNDAY_MASK = 1
const REMINDER_TICK_MS = 30_000

type Reminder = {
  id: string
  text: string
  at: number
}

// Бюджет времени тоста. reasons — почему таймер стоит: 'hover' и 'focus'
// приходят независимо, поэтому причин у одной паузы может быть несколько.
type ToastBudget = {
  remaining: number
  deadline: number
  reasons: Set<string>
}

const reminderRuleSchedule = [
  { kind: 'daily-plan', atTime: '09:00' },
  { kind: 'habit-check', atTime: '20:00' },
  { kind: 'focus-checkin', atTime: '14:00', weekdayMask: REMINDER_WEEKDAYS_MASK },
  { kind: 'weekly-review', atTime: '18:00', weekdayMask: REMINDER_SUNDAY_MASK },
]

function resolvedTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}

const FEED_ACTION_KINDS: InboxActionKind[] = ['accept-friend', 'open-board']

type ServerNotificationEntry = {
  id: string
  kind: string
  title: string
  body: string
  actionKind: string | null
  actionId: string | null
  priority: string
  readAt: string | null
  createdAt: string
}

function feedType(priority: string): NotificationType {
  if (priority === 'critical') return 'error'
  if (priority === 'high') return 'warning'
  return 'info'
}

function fromServerEntry(entry: ServerNotificationEntry): InboxNotification {
  const actionKind = FEED_ACTION_KINDS.includes(entry.actionKind as InboxActionKind)
    ? (entry.actionKind as InboxActionKind)
    : undefined
  return {
    id: entry.id,
    type: feedType(entry.priority),
    category: actionKind ? 'user' : 'system',
    message: entry.body || entry.title,
    createdAt: entry.createdAt,
    read: entry.readAt !== null,
    important: true,
    title: entry.title || undefined,
    detail: entry.body || undefined,
    actionKind,
    actionId: entry.actionId || undefined,
  }
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export const useNotificationsStore = defineStore(
  'notifications',
  () => {
    const toasts = ref<ToastNotification[]>([])
    const inbox = ref<InboxNotification[]>([])
    const feed = ref<InboxNotification[]>([])
    const reminders = ref<Reminder[]>([])
    const feedLoading = ref(false)
    const feedLoaded = ref(false)
    const serverUnread = ref(0)
    const rulesSeededFor = ref('')
    let rulesSeeding = false
    const toastTimers = new Map<string, number>()
    const toastBudgets = new Map<string, ToastBudget>()
    // Реактивный список пауз: по нему компонент останавливает индикатор,
    // поэтому таймер и полоска времени всегда стоят и идут вместе.
    const pausedToasts = ref(new Set<string>())
    let lastDedupeKey = ''
    let lastDedupeAt = 0
    let reminderTimer: number | null = null

    function isCloudMode() {
      const auth = useAuthStore()
      return (
        import.meta.client &&
        auth.isAuthenticated &&
        auth.authMode !== 'local'
      )
    }

    function unreadCountIn(list: InboxNotification[]) {
      return list.filter((item) => !item.read).length
    }

    const history = computed<InboxNotification[]>(() =>
      isCloudMode() ? feed.value : inbox.value
    )
    const unreadCount = computed(() =>
      isCloudMode() ? serverUnread.value : unreadCountIn(inbox.value)
    )
    const inboxCount = computed(() => history.value.length)

    function isEnabled() {
      return useSettingsStore().notificationsEnabled
    }

    function toastDurationMs(override?: number) {
      if (typeof override === 'number') return override
      return useSettingsStore().toastDuration * 1000
    }

    function isDuplicate(type: NotificationType, message: string) {
      const key = `${type}|${message}`
      const now = Date.now()
      if (key === lastDedupeKey && now - lastDedupeAt < DEDUPE_MS) return true
      lastDedupeKey = key
      lastDedupeAt = now
      return false
    }

    function clearToastTimer(id: string) {
      const timer = toastTimers.get(id)
      if (timer) {
        window.clearTimeout(timer)
        toastTimers.delete(id)
      }
    }

    function forgetToastBudget(id: string) {
      toastBudgets.delete(id)
      pausedToasts.value.delete(id)
    }

    function armToastTimer(id: string) {
      if (!import.meta.client) return
      const budget = toastBudgets.get(id)
      if (!budget || budget.remaining <= 0) return
      clearToastTimer(id)
      budget.deadline = Date.now() + budget.remaining
      toastTimers.set(
        id,
        window.setTimeout(() => expireToast(id), budget.remaining)
      )
    }

    function expireToast(id: string) {
      toastTimers.delete(id)
      const budget = toastBudgets.get(id)
      // Тост под курсором или с фокусом не снимаем: пользователь ещё читает.
      if (budget && budget.reasons.size > 0) return
      removeToast(id)
    }

    function removeToast(id: string) {
      clearToastTimer(id)
      forgetToastBudget(id)
      const index = toasts.value.findIndex((item) => item.id === id)
      if (index !== -1) toasts.value.splice(index, 1)
    }

    // Пауза и продолжение — необязательная часть публичного API:
    // старые вызовы toast(...) и push(...) работают как раньше.
    function pauseToast(id: string, reason = 'hover') {
      const budget = toastBudgets.get(id)
      if (!budget) return
      budget.reasons.add(reason)
      if (budget.reasons.size > 1) return
      budget.remaining = Math.max(0, budget.deadline - Date.now())
      clearToastTimer(id)
      pausedToasts.value.add(id)
    }

    function resumeToast(id: string, reason = 'hover') {
      const budget = toastBudgets.get(id)
      if (!budget) return
      // Такой паузы не было — таймер не трогаем, иначе уход мыши без входа
      // продлил бы жизнь тоста сверх выданной длительности.
      if (!budget.reasons.has(reason)) return
      budget.reasons.delete(reason)
      if (budget.reasons.size > 0) return
      pausedToasts.value.delete(id)
      budget.remaining = Math.max(budget.remaining, TOAST_RESUME_MIN_MS)
      armToastTimer(id)
    }

    function isToastPaused(id: string) {
      return pausedToasts.value.has(id)
    }

    function enqueueToast(item: Omit<ToastNotification, 'id' | 'createdAt'> & { id?: string }) {
      const id = item.id ?? createId()
      const duration = item.duration
      const title = item.title?.trim()
      const toastItem: ToastNotification = {
        id,
        type: item.type,
        message: item.message,
        duration,
        createdAt: new Date().toISOString(),
        action: item.action,
      }
      if (title) toastItem.title = title
      if (item.state?.steps.length) toastItem.state = item.state
      toasts.value.push(toastItem)
      if (toasts.value.length > TOAST_LIMIT) {
        const overflow = toasts.value.splice(0, toasts.value.length - TOAST_LIMIT)
        overflow.forEach((old) => {
          clearToastTimer(old.id)
          forgetToastBudget(old.id)
        })
      }
      if (import.meta.client && duration > 0) {
        toastBudgets.set(id, {
          remaining: duration,
          deadline: Date.now() + duration,
          reasons: new Set(),
        })
        armToastTimer(id)
      }
      return id
    }

    function toast(options: ToastOptions) {
      if (!isEnabled()) return null
      const type = options.type ?? 'info'
      const message = options.message?.trim()
      if (!message) return null
      if (isDuplicate(type, message)) return null

      return enqueueToast({
        type,
        message,
        title: options.title,
        state: options.state,
        duration: toastDurationMs(options.duration),
        action: options.action,
      })
    }

    function push(options: PushOptions) {
      if (!isEnabled()) return null
      const type = options.type ?? 'info'
      const message = options.message?.trim()
      if (!message) return null
      if (isDuplicate(type, message)) return null

      const id = createId()
      const createdAt = new Date().toISOString()
      const category: NotificationCategory = options.category ?? 'system'
      const title = options.title?.trim() || undefined
      const detail = options.detail?.trim() || undefined

      inbox.value.unshift({
        id,
        type,
        category,
        message,
        createdAt,
        read: false,
        important: true,
        title,
        detail,
        actionKind: options.actionKind,
        actionId: options.actionId?.trim() || undefined,
        actionLabel: options.actionLabel?.trim() || options.action?.label,
      })
      if (inbox.value.length > INBOX_LIMIT) {
        inbox.value = inbox.value.slice(0, INBOX_LIMIT)
      }

      if (options.toast === true && !options.silent) {
        enqueueToast({
          id: `${id}-toast`,
          type,
          title,
          message,
          duration: toastDurationMs(options.duration),
          action: options.action,
        })
      }

      return id
    }

    function notify(
      type: NotificationType,
      message: string,
      options: NotifyOptions = {}
    ) {
      const shouldPersist = options.important === true || options.persist === true

      if (shouldPersist) {
        return push({
          type,
          message,
          category: options.category,
          title: options.title,
          detail: options.detail,
          duration: options.duration,
          action: options.action,
          silent: options.silent,
          toast: false,
        })
      }

      if (options.silent) return null
      return toast({
        type,
        message,
        duration: options.duration,
        action: options.action,
      })
    }

    function success(message: string, options?: NotifyOptions) {
      return notify('success', message, options)
    }
    function info(message: string, options?: NotifyOptions) {
      return notify('info', message, options)
    }
    function warning(message: string, options?: NotifyOptions) {
      return notify('warning', message, options)
    }
    function error(message: string, options?: NotifyOptions) {
      return notify('error', message, options)
    }

    // Возвращает признак успеха: панель показывает ошибку с «Повторить»
    // и не отмечает ленту прочитанной, если загрузка не удалась.
    async function refreshInbox(): Promise<boolean> {
      if (!isCloudMode()) return true
      if (feedLoading.value) return true
      feedLoading.value = true
      try {
        const response = await $fetch<{ items?: ServerNotificationEntry[]; unread?: number }>(
          '/api/notifications',
          { method: 'GET', ...getBackendFetchOptions() }
        )
        feed.value = (Array.isArray(response.items) ? response.items : [])
          .slice(0, INBOX_LIMIT)
          .map(fromServerEntry)
        const unread = Math.trunc(Number(response.unread))
        serverUnread.value = Number.isFinite(unread) && unread > 0 ? unread : 0
        feedLoaded.value = true
        return true
      } catch (error) {
        browserLog.warn('notifications', 'Серверная лента недоступна', {
          message: error instanceof Error ? error.message : String(error),
        })
        return false
      } finally {
        feedLoading.value = false
      }
    }

    async function seedReminderRules() {
      if (!isCloudMode()) return
      if (!isEnabled()) return
      if (useAccessStore().isDemo) return
      const auth = useAuthStore()
      const userId = auth.currentUser?.id
      if (!userId) return
      if (rulesSeededFor.value === userId || rulesSeeding) return
      rulesSeeding = true
      try {
        await $fetch('/api/notifications/rules', {
          method: 'PUT',
          body: {
            rules: reminderRuleSchedule.map((rule) => ({
              ...rule,
              timezone: resolvedTimezone(),
            })),
          },
          ...getBackendFetchOptions(),
        })
        rulesSeededFor.value = userId
      } catch (error) {
        browserLog.warn('notifications', 'Не удалось сохранить правила напоминаний', {
          message: error instanceof Error ? error.message : String(error),
        })
      } finally {
        rulesSeeding = false
      }
    }

    async function muteReminderRules() {
      if (!isCloudMode()) return
      if (useAccessStore().isDemo) return
      const auth = useAuthStore()
      const userId = auth.currentUser?.id
      if (!userId) return
      if (rulesSeeding) return
      rulesSeeding = true
      try {
        await $fetch('/api/notifications/rules', {
          method: 'PUT',
          body: {
            rules: reminderRuleSchedule.map((rule) => ({
              ...rule,
              enabled: false,
              timezone: resolvedTimezone(),
            })),
          },
          ...getBackendFetchOptions(),
        })
        rulesSeededFor.value = ''
      } catch (error) {
        browserLog.warn('notifications', 'Не удалось заглушить правила напоминаний', {
          message: error instanceof Error ? error.message : String(error),
        })
      } finally {
        rulesSeeding = false
      }
    }

    function scheduleReminder(input: { text: string; at: number }) {
      const text = input.text.trim().slice(0, 160)
      if (!text || !Number.isFinite(input.at)) return null
      const reminder: Reminder = {
        id: createId(),
        text,
        at: Math.round(input.at),
      }
      reminders.value = [...reminders.value, reminder].sort((a, b) => a.at - b.at)
      return reminder
    }

    function cancelReminder(id: string) {
      reminders.value = reminders.value.filter((item) => item.id !== id)
    }

    function fireDueReminders() {
      if (!import.meta.client) return 0
      const now = Date.now()
      const due = reminders.value.filter((item) => item.at <= now)
      if (!due.length) return 0
      reminders.value = reminders.value.filter((item) => item.at > now)
      for (const reminder of due) {
        const late = now - reminder.at > 60_000
        // Напоминание — сигнал, а не запись в истории: в истории только важное
        // (заявки, приглашения), поэтому здесь тост, а не push с важностью.
        toast({
          type: 'info',
          title: late ? 'Пропущенное напоминание' : 'Напоминание',
          message: reminder.text,
          duration: toastDurationMs(),
        })
      }
      return due.length
    }

    function startReminderTicker() {
      if (!import.meta.client || reminderTimer !== null) return
      fireDueReminders()
      reminderTimer = window.setInterval(() => {
        fireDueReminders()
      }, REMINDER_TICK_MS)
    }

    function stopReminderTicker() {
      if (reminderTimer !== null) {
        window.clearInterval(reminderTimer)
        reminderTimer = null
      }
    }

    function applyUnreadSignal(value: number) {
      const unread = Math.trunc(Number(value))
      if (!Number.isFinite(unread) || unread < 0) return
      serverUnread.value = unread
    }

    async function postRead(body: { ids?: string[]; all?: boolean }) {
      if (!isCloudMode()) return
      try {
        await $fetch('/api/notifications/read', {
          method: 'POST',
          body,
          ...getBackendFetchOptions(),
        })
      } catch (error) {
        browserLog.warn('notifications', 'Не удалось отметить прочитанное', {
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }

    async function deleteFeedItem(id: string) {
      if (!isCloudMode()) return
      try {
        await $fetch('/api/notifications', {
          method: 'DELETE',
          query: { id },
          ...getBackendFetchOptions(),
        })
      } catch (error) {
        browserLog.warn('notifications', 'Не удалось удалить уведомление', {
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }

    async function deleteFeedAll() {
      if (!isCloudMode()) return
      try {
        await $fetch('/api/notifications', {
          method: 'DELETE',
          ...getBackendFetchOptions(),
        })
      } catch (error) {
        browserLog.warn('notifications', 'Не удалось очистить серверную ленту', {
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }

    function markRead(id: string) {
      const item = inbox.value.find((entry) => entry.id === id)
      if (item) item.read = true
      const remote = feed.value.find((entry) => entry.id === id)
      if (remote && !remote.read) {
        remote.read = true
        serverUnread.value = Math.max(0, serverUnread.value - 1)
        void postRead({ ids: [id] })
      }
    }

    function markAllRead() {
      inbox.value.forEach((item) => {
        item.read = true
      })
      const hadUnread = feed.value.some((item) => !item.read) || serverUnread.value > 0
      feed.value.forEach((item) => {
        item.read = true
      })
      serverUnread.value = 0
      if (hadUnread) void postRead({ all: true })
    }

    function removeInboxItem(id: string) {
      const index = inbox.value.findIndex((item) => item.id === id)
      if (index !== -1) inbox.value.splice(index, 1)
      const feedIndex = feed.value.findIndex((item) => item.id === id)
      if (feedIndex !== -1) {
        const [removed] = feed.value.splice(feedIndex, 1)
        if (removed && !removed.read) {
          serverUnread.value = Math.max(0, serverUnread.value - 1)
        }
        void deleteFeedItem(id)
      }
    }

    function clearInbox() {
      inbox.value = []
      feed.value = []
      serverUnread.value = 0
      void deleteFeedAll()
    }

    return {
      toasts,
      inbox,
      feed,
      reminders,
      feedLoading,
      feedLoaded,
      history,
      unreadCount,
      inboxCount,
      toast,
      push,
      notify,
      success,
      info,
      warning,
      error,
      removeToast,
      pauseToast,
      resumeToast,
      isToastPaused,
      refreshInbox,
      seedReminderRules,
      muteReminderRules,
      scheduleReminder,
      cancelReminder,
      fireDueReminders,
      startReminderTicker,
      stopReminderTicker,
      rulesSeededFor,
      markRead,
      markAllRead,
      removeInboxItem,
      clearInbox,
      isCloudMode,
      applyUnreadSignal,
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-notifications',
          storage: accessAwareStorage,
          pick: ['inbox', 'rulesSeededFor', 'reminders'],
          afterHydrate: (ctx) => {
            const state = ctx.store as ReturnType<typeof useNotificationsStore>
            if (typeof state.rulesSeededFor !== 'string') state.rulesSeededFor = ''
            state.reminders = (Array.isArray(state.reminders) ? state.reminders : [])
              .filter(
                (item) =>
                  item &&
                  typeof item.text === 'string' &&
                  item.text.trim() !== '' &&
                  Number.isFinite(item.at),
              )
              .map((item) => ({
                id: typeof item.id === 'string' && item.id ? item.id : createId(),
                text: item.text.trim().slice(0, 160),
                at: Math.round(item.at),
              }))
              .sort((a, b) => a.at - b.at)
            state.inbox = state.inbox
              .map((item) => ({
                ...item,
                read: typeof item.read === 'boolean' ? item.read : true,
                category: item.category || 'system',
                important: item.important === true || Boolean(item.title),
                detail: item.detail || undefined,
                actionKind: item.actionKind,
                actionId: item.actionId || undefined,
                actionLabel: item.actionLabel || undefined,
              }))
              .filter((item) => item.important)
            state.startReminderTicker()
          },
        }
      : undefined,
  }
)
