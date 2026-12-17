import { computed, ref } from 'vue'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { useTagsStore } from '~/stores/tags.store'
import { useDayKey } from '~/composables/useDayKey'
import type { Task, TaskTag } from '~/types/task.types'
import { isArchivedTask } from '~/utils/taskArchive'
import { computeHabitStat, summarizeHabits } from '~/utils/habitStats'
import { reminderCompletionDateKey } from '~/utils/reminderSchedule'
import { taskFallbackTone } from '~/utils/taskTone'
import {
  buildMonthMatrix,
  buildYearMatrix,
  dayIntensity,
  dayLoad,
  formatMonthRu,
  isDateKey,
  monthAverage,
  overloadThreshold,
  type CalendarDay,
  type DayLoad,
  type YearMonthSummary,
} from '~/utils/calendarMath'

export type CalendarHabitEntry = {
  id: string
  title: string
  done: boolean
  streak: number
}

export type CalendarMonthSummary = {
  tasks: number
  habits: number
  overdue: number
  streak: number
}

function compareTasks(a: Task, b: Task): number {
  const timeCompare = (a.targetTime || '99:99').localeCompare(b.targetTime || '99:99')
  if (timeCompare !== 0) return timeCompare
  return a.title.localeCompare(b.title, 'ru')
}

export function useCalendarData() {
  const tasksStore = useTasksStore()
  const calendarEventsStore = useCalendarEventsStore()
  const tagsStore = useTagsStore()
  const todayKey = useDayKey()
  const branchesStore = useBranchesStore()
  // A shared board can have a local snapshot, branch links, or both. Its
  // entries stay outside the personal calendar even for owners and editors.
  const personalTasks = computed(() => {
    void branchesStore.graphRevision
    const shared = new Set<string>()
    for (const board of branchesStore.boards) {
      if (!board.shared) continue
      for (const task of board.tasks ?? []) if (task?.id) shared.add(task.id)
      const branches = board.id === branchesStore.activeBoardId ? branchesStore.branches : board.branches
      for (const branch of branches ?? []) {
        for (const id of branch.directTaskIds ?? []) shared.add(id)
        for (const id of branch.taskIds ?? []) shared.add(id)
        for (const stage of branch.milestones ?? []) {
          for (const id of stage.taskIds ?? []) shared.add(id)
        }
      }
    }
    const byId = new Map<string, Task>()
    for (const task of tasksStore.tasks) {
      if (!task.sharedBoardIds?.length && !shared.has(task.id)) byId.set(task.id, task)
    }
    return byId
  })
  const calendarTasks = computed(() => [...personalTasks.value.values()])

  function canEditTask(id: string) {
    return personalTasks.value.has(id)
  }

  const initial = new Date()
  const viewYear = ref(initial.getFullYear())
  const viewMonth = ref(initial.getMonth())

  const viewDate = computed(() => new Date(viewYear.value, viewMonth.value, 1))
  const monthTitle = computed(() => formatMonthRu(viewDate.value))
  const yearTitle = computed(() => String(viewYear.value))

  const habitTasks = computed(() =>
    calendarTasks.value.filter((task) => task.type === 'HABIT' && !isArchivedTask(task))
  )

  const habitLogByDay = computed(() => {
    const habitIds = new Set(habitTasks.value.map((task) => task.id))
    const map = new Map<string, Set<string>>()
    for (const entry of tasksStore.completionLog) {
      if (!habitIds.has(entry.taskId)) continue
      const key = reminderCompletionDateKey(entry)
      if (!key) continue
      const done = map.get(key) ?? new Set<string>()
      done.add(entry.taskId)
      map.set(key, done)
    }
    return map
  })

  const habitStreakById = computed(() => {
    const map = new Map<string, number>()
    for (const habit of habitTasks.value) {
      map.set(
        habit.id,
        computeHabitStat(tasksStore.completionLog, habit.id, todayKey.value).streak
      )
    }
    return map
  })

  const monthMatrix = computed(() =>
    buildMonthMatrix(viewYear.value, viewMonth.value, 1, todayKey.value)
  )

  const tasksByDay = computed(() => {
    const map = new Map<string, Task[]>()
    for (const task of calendarTasks.value) {
      if (task.type === 'HABIT' || task.type === 'PURCHASE') continue
      if (isArchivedTask(task)) continue
      const dateKey = task.targetDate
      if (!isDateKey(dateKey)) continue
      const list = map.get(dateKey) ?? []
      list.push(task)
      map.set(dateKey, list)
    }
    for (const list of map.values()) list.sort(compareTasks)
    return map
  })

  const eventCountsByDay = computed(() => {
    const counts = new Map<string, number>()
    for (const event of calendarEventsStore.events) {
      counts.set(event.dateKey, (counts.get(event.dateKey) ?? 0) + 1)
    }
    return counts
  })

  function loadForDay(dayKey: string): DayLoad {
    const load = dayLoad(dayKey, calendarTasks.value, tasksStore.completionLog, todayKey.value)
    const habits = dayKey >= todayKey.value ? habitTasks.value.length : load.habits
    const events = eventCountsByDay.value.get(dayKey) ?? 0
    // Keep overload based on tasks. The free-day indicator covers everything in the plan.
    return { ...load, habits, total: load.workload + habits + events }
  }

  const loadByDay = computed(() => {
    const keys = new Set(monthMatrix.value.flat().map((day) => day.key))
    keys.add(todayKey.value)
    const map = new Map<string, DayLoad>()
    for (const key of keys) map.set(key, loadForDay(key))
    return map
  })

  function habitEntriesForDay(dayKey: string): CalendarHabitEntry[] {
    const done = habitLogByDay.value.get(dayKey) ?? new Set<string>()
    const habits = habitTasks.value
    return habits
      .filter((habit) => dayKey >= todayKey.value || done.has(habit.id))
      .map((habit) => ({
        id: habit.id,
        title: habit.title,
        done: done.has(habit.id),
        streak: habitStreakById.value.get(habit.id) ?? 0,
      }))
  }

  const habitsByDay = computed(() => {
    const keys = new Set(monthMatrix.value.flat().map((day) => day.key))
    keys.add(todayKey.value)
    const map = new Map<string, CalendarHabitEntry[]>()
    for (const key of keys) map.set(key, habitEntriesForDay(key))
    return map
  })

  const averageLoad = computed(() =>
    monthAverage(
      monthMatrix.value,
      calendarTasks.value,
      tasksStore.completionLog,
      todayKey.value
    )
  )

  const overload = computed(() => overloadThreshold(averageLoad.value))

  const overdueTasks = computed(() => {
    const today = todayKey.value
    return calendarTasks.value
      .filter(
        (task) =>
          task.type !== 'HABIT' &&
          task.type !== 'PURCHASE' &&
          !task.done &&
          !isArchivedTask(task) &&
          isDateKey(task.targetDate) &&
          task.targetDate < today
      )
      .sort(compareTasks)
  })

  const overdueByDay = computed(() => {
    const map = new Map<string, number>()
    for (const task of overdueTasks.value) {
      if (!task.targetDate) continue
      map.set(task.targetDate, (map.get(task.targetDate) ?? 0) + 1)
    }
    return map
  })

  const todayLoad = computed(() => loadForDay(todayKey.value))

  const streakTotal = computed(() =>
    summarizeHabits(
      habitTasks.value.map((habit) => habit.id),
      tasksStore.completionLog,
      todayKey.value
    ).streak
  )

  const monthSummary = computed<CalendarMonthSummary>(() => {
    const keys = new Set(
      monthMatrix.value.flat().filter((day) => day.inMonth).map((day) => day.key)
    )
    let tasks = 0
    let habits = 0
    for (const key of keys) {
      tasks += tasksByDay.value.get(key)?.length ?? 0
      habits += habitsByDay.value.get(key)?.length ?? 0
    }
    return {
      tasks,
      habits,
      overdue: overdueTasks.value.length,
      streak: streakTotal.value,
    }
  })

  function setView(year: number, month: number) {
    const date = new Date(year, month, 1)
    viewYear.value = date.getFullYear()
    viewMonth.value = date.getMonth()
  }

  function shiftMonth(delta: number) {
    setView(viewYear.value, viewMonth.value + delta)
  }

  function shiftYear(delta: number) {
    setView(viewYear.value + delta, viewMonth.value)
  }

  function goToToday() {
    const today = new Date(`${todayKey.value}T12:00:00`)
    setView(today.getFullYear(), today.getMonth())
  }

  function tagsForTask(task: Task): TaskTag[] {
    if (task.tags?.length) return task.tags
    return tagsStore.getTagsByIds(task.tagIds)
  }

  function taskTone(task: Pick<Task, 'id' | 'tagIds' | 'tags'>): string {
    for (const tagId of task.tagIds || []) {
      const tag = tagsStore.getTagById(tagId)
      if (tag?.color) return tag.color
    }
    const embedded = task.tags?.find((tag) => tag.color)?.color
    return embedded || taskFallbackTone(task.id)
  }

  function dayActivityTones(dayKey: string): string[] {
    const tones: string[] = []
    const dayTasks = tasksByDay.value.get(dayKey) ?? []
    const hasCalendarEvent = eventCountsByDay.value.has(dayKey)

    for (const task of dayTasks) {
      if (task.done) tones.push(taskTone(task))
    }

    const doneHabits = habitLogByDay.value.get(dayKey)
    if (doneHabits) {
      for (const habit of habitTasks.value) {
        if (doneHabits.has(habit.id)) tones.push(taskTone(habit))
      }
    }

    for (const task of dayTasks) {
      if (!task.done) tones.push(taskTone(task))
    }

    if (hasCalendarEvent) return [...tones.slice(0, 4), 'var(--color-accent)']
    return tones.slice(0, 5)
  }

  const yearMatrix = computed<YearMonthSummary[]>(() =>
    buildYearMatrix(
      viewYear.value,
      calendarTasks.value,
      tasksStore.completionLog,
      todayKey.value
    ).map((month) => {
      const days = month.days.map(day => {
        const habits = day.key >= todayKey.value
          ? habitTasks.value.length
          : habitLogByDay.value.get(day.key)?.size ?? 0
        const tasks = tasksByDay.value.get(day.key)?.length ?? 0
        const events = eventCountsByDay.value.get(day.key) ?? 0
        return { ...day, total: tasks + habits + events, activityColor: dayActivityTones(day.key)[0] }
      })
      const eventCount = days.reduce((sum, day) => sum + day.total, 0)
      const average = eventCount / days.length
      return {
        ...month,
        eventCount,
        days: days.map(day => ({ ...day, level: dayIntensity(day.total, average) })),
      }
    })
  )

  const dotsByDay = computed(() => {
    const map = new Map<string, string[]>()
    for (const day of monthMatrix.value.flat()) {
      map.set(day.key, dayActivityTones(day.key))
    }
    return map
  })

  return {
    canEditTask,
    todayKey,
    viewYear,
    viewMonth,
    viewDate,
    monthTitle,
    yearTitle,
    monthMatrix,
    yearMatrix,
    tasksByDay,
    loadByDay,
    habitsByDay,
    eventCountsByDay,
    averageLoad,
    overload,
    overdueTasks,
    overdueByDay,
    todayLoad,
    streakTotal,
    monthSummary,
    loadForDay,
    habitEntriesForDay,
    tagsForTask,
    dotsByDay,
    setView,
    shiftMonth,
    shiftYear,
    goToToday,
  }
}

export type CalendarDayGrid = CalendarDay[][]
