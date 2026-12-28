import { useAuthStore } from '~/stores/auth.store'
import { useAccessStore } from '~/stores/access.store'
import { useNotificationsStore } from '~/stores/notifications.store'
import { useSettingsStore } from '~/stores/settings.store'
import { useTasksStore } from '~/stores/tasks.store'
import { isArchivedTask } from '~/utils/taskArchive'
import { getBackendFetchOptions } from '~/utils/backend'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'
import { resolveReminderWallTime } from '~/utils/reminderSchedule'

type CalendarReminderInput = {
  title: string
  dateKey: string
  time: string
  kind: 'event' | 'task'
  taskId?: string
  eventId?: string
}

type ScheduledReminder = {
  text: string
  at: number
}

const REMINDER_LEAD_MS = 15 * 60_000
const MAX_REMINDER_AHEAD_MS = 366 * 24 * 60 * 60_000

// The form and day panel can submit a move before the initial request finishes.
const pending = new Map<string, Promise<void>>()

export function useCalendarReminders() {
  const calendar = useCalendarEventsStore()
  const notifications = useNotificationsStore()
  const settings = useSettingsStore()

  const auth = useAuthStore()
  const access = useAccessStore()

  function ownerKey() {
    const cloud = notifications.isCloudMode()
    const user = auth.currentUser?.id
    if (cloud && !user) return ''
    return JSON.stringify([cloud, user, access.mode, access.isDemo ? access.activatedAt : ''])
  }

  // Keep the persisted taskId column compatible with existing task reminders.
  function eventKey(eventId: string) {
    return 'event:' + eventId
  }

  function linkKey(input: CalendarReminderInput) {
    return input.kind === 'event' && input.eventId ? eventKey(input.eventId) : input.taskId
  }

  function cancelEventReminders(eventId: string) {
    return cancelTaskReminders(eventKey(eventId))
  }

  async function scheduleCalendarReminder(input: CalendarReminderInput): Promise<void> {
    const owner = ownerKey()
    if (!owner) return
    const key = linkKey(input)
    if (!settings.notificationsEnabled) {
      if (key) return cancelTaskReminders(key)
      return
    }
    if (!key) return schedule(input, owner)
    return queueTask(key, owner, async () => {
      if (input.kind === 'event') {
        // Retire outdated event times even if the new time cannot be scheduled.
        await replaceTaskLinks(owner, key, [], [])
      }
      await schedule(input, owner)
    })
  }

  /** Refresh only calendar-created, one-off reminders from the latest task state. */
  async function syncTaskReminder(taskId: string) {
    const task = useTasksStore().tasks.find(item => item.id === taskId)
    // Daily habit recurrence belongs to its separate reminder rule, not this
    // calendar link table. Completing one habit day must not cancel recurrence.
    if (task?.type === 'HABIT') return
    if (!task || task.done || isArchivedTask(task) || task.type !== 'TASK_DAY' ||
        !task.targetTime || !task.targetDate) {
      return cancelTaskReminders(taskId)
    }
    return scheduleCalendarReminder({
      kind: 'task', taskId, title: task.title, dateKey: task.targetDate, time: task.targetTime,
    })
  }

  async function cancelTaskReminders(taskId: string) {
    const owner = ownerKey()
    if (!owner) return
    return queueTask(taskId, owner, () => replaceTaskLinks(owner, taskId, [], []))
  }

  async function queueTask(taskId: string, owner: string, run: () => Promise<void>) {
    const key = JSON.stringify([owner, taskId])
    const previous = pending.get(key)
    const job = previous ? previous.then(run, run) : run()
    pending.set(key, job)
    try {
      await job
    } finally {
      if (pending.get(key) === job) pending.delete(key)
    }
  }

  async function schedule(input: CalendarReminderInput, owner: string) {
    if (owner !== ownerKey()) return

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const dueAt = resolveReminderWallTime(input.dateKey, input.time, timezone)
    const noun = input.kind === 'event' ? 'Событие' : 'Задача'
    const title = input.title.replace(/\s+/gu, ' ').trim().slice(0, 130)
    const reminders: ScheduledReminder[] = [
      {
        text: `${noun} «${title}» через 15 минут`,
        at: dueAt - REMINDER_LEAD_MS,
      },
      {
        text: `${noun} «${title}»`,
        at: dueAt,
      },
    ].filter((reminder) => reminder.at > Date.now())

    if (dueAt > Date.now() + MAX_REMINDER_AHEAD_MS) {
      throw new RangeError('Calendar reminder is more than one year ahead')
    }

    const cloud = notifications.isCloudMode()
    const ids = cloud ? await scheduleCloudReminders(reminders, owner) : scheduleLocalReminders(reminders)
    const taskId = linkKey(input)
    if (!taskId || owner !== ownerKey()) return
    await replaceTaskLinks(owner, taskId, ids, reminders)
  }

  async function replaceTaskLinks(owner: string, taskId: string, ids: string[], reminders: ScheduledReminder[]) {
    if (owner !== ownerKey()) return
    const cloud = notifications.isCloudMode()
    const live = calendar.calendarReminderLinks.filter(link => link.at > Date.now())
    const old = live.filter(link => link.owner === owner && link.taskId === taskId)
    calendar.calendarReminderLinks = [
      ...live,
      ...ids.map((id, i) => ({ id, owner, taskId, at: reminders[i].at })),
    ]

    // Only retire known reminders after the replacement has been scheduled.
    for (const link of old) {
      if (owner !== ownerKey()) return
      if (cloud) {
        await removeCloudReminder(link.id, owner)
      } else {
        notifications.cancelReminder(link.id)
      }
      if (owner !== ownerKey()) return
      calendar.calendarReminderLinks = calendar.calendarReminderLinks.filter(item =>
        item.owner !== owner || item.taskId !== taskId || item.id !== link.id
      )
    }
  }

  function scheduleLocalReminders(reminders: ScheduledReminder[]) {
    const scheduledIds: string[] = []
    for (const reminder of reminders) {
      const scheduled = notifications.scheduleReminder(reminder)
      if (!scheduled) {
        scheduledIds.forEach((id) => notifications.cancelReminder(id))
        throw new Error('Could not schedule local calendar reminder')
      }
      scheduledIds.push(scheduled.id)
    }
    return scheduledIds
  }

  function reminderAccountHeaders(owner: string) {
    const [cloud, user] = JSON.parse(owner) as [boolean, string | null]
    if (!cloud || !user || owner !== ownerKey()) throw new Error('Calendar reminder account changed')
    return { [SHARED_EXPECTED_ACCOUNT_HEADER]: user }
  }

  function removeCloudReminder(id: string, owner: string) {
    return $fetch('/api/reminders/action', {
      method: 'POST',
      body: { id, action: 'remove' },
      ...getBackendFetchOptions(),
      headers: reminderAccountHeaders(owner),
    })
  }

  async function scheduleCloudReminders(reminders: ScheduledReminder[], owner: string) {
    const createdIds: string[] = []
    try {
      for (const reminder of reminders) {
        if (owner !== ownerKey()) throw new Error('Calendar reminder account changed')
        const result = await $fetch<{ id: string }>('/api/reminders', {
          method: 'POST',
          body: {
            text: reminder.text,
            at: new Date(reminder.at).toISOString(),
          },
          ...getBackendFetchOptions(),
          headers: reminderAccountHeaders(owner),
        })
        if (!result.id) throw new Error('Reminder response did not contain an id')
        createdIds.push(result.id)
      }
      return createdIds
    } catch (error) {
      if (owner !== ownerKey()) throw error
      const rollback = await Promise.allSettled(createdIds.map(id => removeCloudReminder(id, owner)))
      const rollbackErrors = rollback.flatMap((result) =>
        result.status === 'rejected' ? [result.reason] : []
      )
      if (rollbackErrors.length) {
        throw new AggregateError(
          [error, ...rollbackErrors],
          'Calendar reminder rollback failed',
          { cause: error }
        )
      }
      throw error
    }
  }

  return { scheduleCalendarReminder, cancelTaskReminders, cancelEventReminders, syncTaskReminder }
}
