import { useNotificationsStore } from '~/stores/notifications.store'
import { useSettingsStore } from '~/stores/settings.store'
import { getBackendFetchOptions } from '~/utils/backend'
import { resolveReminderWallTime } from '~/utils/reminderSchedule'

type CalendarReminderInput = {
  title: string
  dateKey: string
  time: string
  kind: 'event' | 'task'
}

type ScheduledReminder = {
  text: string
  at: number
}

const REMINDER_LEAD_MS = 15 * 60_000
const MAX_REMINDER_AHEAD_MS = 366 * 24 * 60 * 60_000

export function useCalendarReminders() {
  const notifications = useNotificationsStore()
  const settings = useSettingsStore()

  async function scheduleCalendarReminder(input: CalendarReminderInput): Promise<void> {
    if (!settings.notificationsEnabled) return

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const dueAt = resolveReminderWallTime(input.dateKey, input.time, timezone)
    const noun = input.kind === 'event' ? 'Событие' : 'Задача'
    const reminders: ScheduledReminder[] = [
      {
        text: `${noun} «${input.title}» через 15 минут`,
        at: dueAt - REMINDER_LEAD_MS,
      },
      {
        text: `${noun} «${input.title}»`,
        at: dueAt,
      },
    ].filter((reminder) => reminder.at > Date.now())

    if (!reminders.length) return
    if (dueAt > Date.now() + MAX_REMINDER_AHEAD_MS) {
      throw new RangeError('Calendar reminder is more than one year ahead')
    }

    if (notifications.isCloudMode()) {
      await scheduleCloudReminders(reminders)
      return
    }

    const scheduledIds: string[] = []
    for (const reminder of reminders) {
      const scheduled = notifications.scheduleReminder(reminder)
      if (!scheduled) {
        scheduledIds.forEach((id) => notifications.cancelReminder(id))
        throw new Error('Could not schedule local calendar reminder')
      }
      scheduledIds.push(scheduled.id)
    }
  }

  async function scheduleCloudReminders(reminders: ScheduledReminder[]): Promise<void> {
    const createdIds: string[] = []
    try {
      for (const reminder of reminders) {
        const result = await $fetch<{ id: string }>('/api/reminders', {
          method: 'POST',
          body: {
            text: reminder.text,
            at: new Date(reminder.at).toISOString(),
          },
          ...getBackendFetchOptions(),
        })
        if (!result.id) throw new Error('Reminder response did not contain an id')
        createdIds.push(result.id)
      }
    } catch (error) {
      const rollback = await Promise.allSettled(
        createdIds.map((id) =>
          $fetch('/api/reminders/action', {
            method: 'POST',
            body: { id, action: 'remove' },
            ...getBackendFetchOptions(),
          })
        )
      )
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

  return { scheduleCalendarReminder }
}
