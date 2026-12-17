import { defineStore } from 'pinia'
import { ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import type { CalendarEvent, NewCalendarEvent } from '~/types/calendarEvent.types'
import { accessAwareStorage } from '~/utils/accessStorage'
import { isReminderDateKey, isReminderTime } from '~/utils/reminderSchedule'

type CalendarReminderLink = {
  owner: string
  taskId: string
  id: string
  at: number
}

function isStoredCalendarEvent(value: unknown): value is CalendarEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.title === 'string' &&
    record.title.trim().length > 0 &&
    isReminderDateKey(record.dateKey) &&
    (record.time === undefined || isReminderTime(record.time)) &&
    typeof record.createdAt === 'number' &&
    Number.isFinite(record.createdAt) &&
    typeof record.updatedAt === 'number' &&
    Number.isFinite(record.updatedAt)
  )
}

export const useCalendarEventsStore = defineStore(
  'calendarEvents',
  () => {
    const calendarReminderLinks = ref<CalendarReminderLink[]>([])
    const events = ref<CalendarEvent[]>([])

    function sanitizeLoadedEvents() {
      events.value = (Array.isArray(events.value) ? events.value : []).filter(
        isStoredCalendarEvent
      )
    }

    function replaceEvents(value: unknown) {
      events.value = (Array.isArray(value) ? value : []).filter(isStoredCalendarEvent)
    }

    function mergeLegacyEvents(value: unknown) {
      const incoming = (Array.isArray(value) ? value : []).filter(isStoredCalendarEvent)
      const existingIds = new Set(events.value.map((event) => event.id))
      for (const event of incoming) {
        if (existingIds.has(event.id)) continue
        existingIds.add(event.id)
        events.value.push(event)
      }
    }

    function addCalendarEvent(input: NewCalendarEvent) {
      return saveEvent(input)
    }

    function updateCalendarEvent(id: string, input: NewCalendarEvent) {
      const current = events.value.find(event => event.id === id)
      return current ? saveEvent(input, current) : null
    }

    function saveEvent(input: NewCalendarEvent, current?: CalendarEvent): CalendarEvent | null {
      const title = input.title.trim().slice(0, 160)
      if (
        !title ||
        !isReminderDateKey(input.dateKey) ||
        (input.time !== undefined && input.time !== '' && !isReminderTime(input.time))
      ) {
        return null
      }

      const now = Date.now()
      const event: CalendarEvent = {
        id: current?.id ?? uuidv4(),
        title,
        dateKey: input.dateKey,
        ...(input.time ? { time: input.time } : {}),
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      }
      if (current) events.value.splice(events.value.indexOf(current), 1, event)
      else events.value.push(event)
      return event
    }

    function removeCalendarEvent(id: string) {
      events.value = events.value.filter((event) => event.id !== id)
    }

    return {
      events,
      calendarReminderLinks,
      addCalendarEvent,
      updateCalendarEvent,
      removeCalendarEvent,
      replaceEvents,
      mergeLegacyEvents,
      sanitizeLoadedEvents,
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-calendar-events',
          storage: accessAwareStorage,
          afterHydrate: (ctx) => {
            const store = ctx.store as ReturnType<typeof useCalendarEventsStore>
            store.calendarReminderLinks = Array.isArray(store.calendarReminderLinks)
              ? store.calendarReminderLinks.filter(link =>
                  link && typeof link.owner === 'string' && typeof link.taskId === 'string'
                  && typeof link.id === 'string' && Number.isFinite(link.at) && link.at > Date.now()
                )
              : []
            store.sanitizeLoadedEvents()
          },
        }
      : undefined,
  }
)
