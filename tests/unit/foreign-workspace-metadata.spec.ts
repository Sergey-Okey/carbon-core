import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import { useTasksStore } from '~/stores/tasks.store'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { emptyWorkspaceStores } from '~/utils/emptyWorkspace'

it('retains matching-owner tombstones/reminder links and clears only foreign metadata before replacement', () => {
  setActivePinia(createPinia())
  const tasks = useTasksStore(), calendar = useCalendarEventsStore()
  const link = { owner: '[true,"fixture-a","guest",""]', taskId: 'old-task', id: 'old-reminder', at: Date.now()+60000 }
  tasks.purgedTaskIds = ['old-task']
  calendar.calendarReminderLinks = [link]
  emptyWorkspaceStores({ keepInbox: true })
  expect(tasks.purgedTaskIds).toEqual(['old-task'])
  expect(calendar.calendarReminderLinks).toEqual([link])
  emptyWorkspaceStores({ keepInbox: true, foreignWorkspace: true })
  expect(tasks.purgedTaskIds).toEqual([])
  expect(calendar.calendarReminderLinks).toEqual([])
  // A verified incoming cloud slice can still supply its own tombstones.
  tasks.$patch({ purgedTaskIds: ['new-owner-task'] })
  expect(tasks.purgedTaskIds).toEqual(['new-owner-task'])
})
