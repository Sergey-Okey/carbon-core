import { computed, ref, watch } from 'vue'
import { useBranchesStore } from '~/stores/branches.store'
import { useTagsStore } from '~/stores/tags.store'
import { useTasksStore } from '~/stores/tasks.store'
import type { AppSelectOption } from '~/types/ui.types'
import type { Task, TaskTag, TaskType } from '~/types/task.types'
import { isArchivedTask } from '~/utils/taskArchive'

export type TaskView = 'active' | 'all' | 'completed' | 'archive'

export function useTaskFilters() {
  const tasksStore = useTasksStore()
  const tagsStore = useTagsStore()
  const branchesStore = useBranchesStore()

  const taskSearch = ref('')
  const selectedTagId = ref('all')
  const taskView = ref<TaskView>('active')

  const activeBoardTaskIds = computed(() => {
    branchesStore.graphRevision
    branchesStore.activeBoardId
    branchesStore.branches
    // Tasks may hydrate after boards — keep the filter reactive.
    tasksStore.tasks.length
    return new Set(branchesStore.getActiveBoardTaskIds())
  })

  const isTasksEmpty = computed(() => {
    // Habits are personal — do not treat the board as empty when habits exist.
    if (tasksStore.tasks.some((task) => task.type === 'HABIT')) return false
    const ids = activeBoardTaskIds.value
    if (!ids.size) return true
    return !tasksStore.tasks.some(
      (task) => task.type !== 'HABIT' && ids.has(task.id)
    )
  })
  const showActiveSections = computed(
    () => taskView.value !== 'completed' && taskView.value !== 'archive'
  )
  const showCompletedSection = computed(
    () => taskView.value === 'all' || taskView.value === 'completed'
  )
  const showArchiveSection = computed(
    () => taskView.value === 'all' || taskView.value === 'archive'
  )
  const showDeletedSection = computed(() => taskView.value === 'archive')
  const hasActiveFilters = computed(
    () =>
      taskSearch.value.trim() !== '' ||
      selectedTagId.value !== 'all' ||
      taskView.value !== 'active'
  )
  const tagOptions = computed<AppSelectOption[]>(() => {
    const options = new Map<string, AppSelectOption>()
    const boardIds = activeBoardTaskIds.value

    tagsStore.tags.forEach((tag) => {
      const key = getTagFilterKey(tag)
      if (!options.has(key)) {
        options.set(key, {
          label: tag.name,
          value: key,
          color: tag.color,
        })
      }
    })

    tasksStore.tasks.forEach((task) => {
      if (!boardIds.has(task.id)) return
      getTaskTags(task).forEach((tag) => {
        const key = getTagFilterKey(tag)
        if (!options.has(key)) {
          options.set(key, {
            label: tag.name,
            value: key,
            color: tag.color,
          })
        }
      })
    })

    return [{ label: 'Все теги', value: 'all' }, ...options.values()]
  })

  watch(tagOptions, (options) => {
    if (
      selectedTagId.value !== 'all' &&
      !options.some((option) => option.value === selectedTagId.value)
    ) {
      selectedTagId.value = 'all'
    }
  })

  function matchesHabitFilters(task: Task): boolean {
    if (
      selectedTagId.value !== 'all' &&
      !getTaskTags(task).some((tag) => getTagFilterKey(tag) === selectedTagId.value)
    ) {
      return false
    }

    const query = taskSearch.value.trim().toLowerCase()
    if (!query) return true

    return [task.title, task.description || ''].some((value) =>
      value.toLowerCase().includes(query)
    )
  }

  const visibleHabits = computed(() =>
    // Habits are personal workspace items — never scoped to the active board.
    tasksStore.getHabits().filter((task) => matchesHabitFilters(task))
  )
  const visibleDayTasks = computed(() => getVisibleTasksByType('TASK_DAY'))
  const visibleWeekTasks = computed(() => getVisibleTasksByType('TASK_WEEK'))
  const visibleMonthTasks = computed(() => getVisibleTasksByType('TASK_MONTH'))
  const visibleYearTasks = computed(() => getVisibleTasksByType('TASK_YEAR'))
  const visibleCompletedTasks = computed(() =>
    tasksStore.tasks
      .filter((task) => task.type !== 'HABIT' && task.done && !isArchivedTask(task))
      .filter((task) => matchesTaskFilters(task))
      .sort((a, b) => getCompletedTime(b) - getCompletedTime(a))
  )
  const visibleArchivedTasks = computed(() =>
    tasksStore
      .getArchivedTasks()
      .filter((task) => matchesTaskFilters(task))
      .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0))
  )
  const visibleDeletedTasks = computed(() =>
    tasksStore.deletedTasks
      .filter((task) => task.type !== 'HABIT')
      .filter((task) => matchesTaskFilters(task))
      .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
  )

  function getVisibleTasksByType(type: TaskType): Task[] {
    return tasksStore
      .getTasksByType(type)
      .filter((task) => !isArchivedTask(task))
      .filter((task) => matchesTaskFilters(task))
  }

  function matchesTaskFilters(task: Task): boolean {
    if (!activeBoardTaskIds.value.has(task.id)) return false

    if (
      selectedTagId.value !== 'all' &&
      !getTaskTags(task).some((tag) => getTagFilterKey(tag) === selectedTagId.value)
    ) {
      return false
    }

    const query = taskSearch.value.trim().toLowerCase()
    if (!query) return true

    return [task.title, task.description || ''].some((value) =>
      value.toLowerCase().includes(query)
    )
  }

  function getCompletedTime(task: Task): number {
    return task.completedAt || task.lastCompletedAt || task.updatedAt || task.createdAt
  }

  function getTaskTags(task: Task): TaskTag[] {
    if (task.tags?.length) return task.tags
    return tagsStore.getTagsByIds(task.tagIds)
  }

  function getTagFilterKey(tag: Pick<TaskTag, 'branchId' | 'name'>): string {
    return `${tag.branchId}:${tag.name.trim().toLowerCase()}`
  }

  function clearFilters() {
    taskSearch.value = ''
    selectedTagId.value = 'all'
    taskView.value = 'active'
  }

  return {
    taskSearch,
    selectedTagId,
    taskView,
    tagOptions,
    isTasksEmpty,
    showActiveSections,
    showCompletedSection,
    showArchiveSection,
    showDeletedSection,
    hasActiveFilters,
    clearFilters,
    visibleHabits,
    visibleDayTasks,
    visibleWeekTasks,
    visibleMonthTasks,
    visibleYearTasks,
    visibleCompletedTasks,
    visibleArchivedTasks,
    visibleDeletedTasks,
  }
}
