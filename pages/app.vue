<template>
  <div
    class="dashboard"
    :class="{
      'is-board': uiStore.activeNav === 'board',
      'is-calendar': uiStore.activeNav === 'calendar',
      'page-enter-stack': uiStore.activeNav !== 'board',
    }"
  >
    <section
      class="dashboard-section content-section"
      :class="{ 'is-board': uiStore.activeNav === 'board' }"
    >
      <div
        v-show="uiStore.activeNav === 'board'"
        class="nav-view nav-view--board"
        :aria-hidden="uiStore.activeNav !== 'board'"
      >
        <template v-if="boardShellReady">
          <LazyTimiHub v-if="isMobileViewport" @ready="markMobilePageReady" />
          <LazyBranchFlow v-else />
        </template>
      </div>

      <div
        v-show="uiStore.activeNav !== 'board'"
        :key="uiStore.activeNav"
        class="nav-view page-enter-stack"
        :class="{ 'nav-view--calendar': uiStore.activeNav === 'calendar' }"
      >
      <div v-if="uiStore.activeNav === 'tasks'" class="tasks-dashboard">
        <TaskToolbar
          v-model:search="taskSearch"
          v-model:selected-tag-id="selectedTagId"
          v-model:view="taskView"
          :tag-options="tagOptions"
        />

        <TaskSections
          :show-active-sections="showActiveSections"
          :show-completed-section="showCompletedSection"
          :show-archive-section="showArchiveSection"
          :show-deleted-section="showDeletedSection"
          :habits="visibleHabits"
          :day-tasks="visibleDayTasks"
          :week-tasks="visibleWeekTasks"
          :month-tasks="visibleMonthTasks"
          :year-tasks="visibleYearTasks"
          :completed-tasks="visibleCompletedTasks"
          :archived-tasks="visibleArchivedTasks"
          :deleted-tasks="visibleDeletedTasks"
          :loading="tasksLoading"
          @add="openTaskCreator"
          @edit="openTaskEditor"
        />

        <TasksBoardIsland v-if="!showTaskForm" />
      </div>

      <div v-if="uiStore.activeNav === 'calendar'">
        <LazyCalendarPanel
          @open-task="openTaskFromCalendar"
          @add-task="openTaskCreatorForDate"
          @move-overdue="moveOverdueTo"
          @toggle-habit="toggleHabitOnDate"
        />
      </div>
      <LazyFriendsPanel v-if="uiStore.activeNav === 'friends'" />
      <LazyAnalyticsPanel v-if="uiStore.activeNav === 'analytics'" />
      <LazySettingsPanel v-if="uiStore.activeNav === 'settings'" />
      </div>
    </section>

    <Teleport to="body">
      <LazyTaskForm
        v-if="showTaskForm"
        :task="editingTask"
        :default-date="calendarDefaultDate"
        :default-type="activeTaskType"
        :allow-archive="creatingIntoArchive"
        :default-archived="creatingIntoArchive"
        @close="closeTaskForm"
        @save="handleTaskSave"
      />
    </Teleport>

    <LazyGuidedTourOverlay />
  </div>
</template>

<script setup lang="ts">
import type { Task, TaskType } from '~/types/task.types'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { isArchivedTask } from '~/utils/taskArchive'

useSeoMeta({
  title: 'Приложение COF Board',
  description: 'Личное пространство COF Board.',
  robots: 'noindex, nofollow',
})

const uiStore = useUIStore()
const tasksStore = useTasksStore()
const syncStatus = useSyncStatus()

// Скелетон вместо «пусто»: пока идёт первая синхронизация и данных ещё нет.
const tasksLoading = computed(
  () => syncStatus.state.value === 'syncing' && tasksStore.tasks.length === 0
)
const guidedTour = useGuidedTourStore()
const { warning } = useNotification()
const { confirm } = useConfirm()
const { saveTask, toggleTask } = useTaskActions()
const { scheduleCalendarReminder } = useCalendarReminders()
const showTaskForm = ref(false)
const activeTaskType = ref<TaskType>('TASK_DAY')
const editingTask = ref<Task | undefined>(undefined)
const calendarDefaultDate = ref<string | undefined>(undefined)
const creatingIntoArchive = ref(false)
const boardShellReady = ref(false)

const branchesStore = useBranchesStore()

const isMobileViewport = ref(import.meta.client && window.innerWidth < 768)
const mobilePageReady = useState('mobile-launch-page-ready', () => false)

function markMobilePageReady() {
  mobilePageReady.value = true
}

function checkViewport() {
  isMobileViewport.value = window.innerWidth < 768
}

onMounted(() => {
  checkViewport()
  if (!isMobileViewport.value || uiStore.activeNav !== 'board') markMobilePageReady()
  window.addEventListener('resize', checkViewport)
})

onUnmounted(() => {
  window.removeEventListener('resize', checkViewport)
})
const {
  taskSearch,
  selectedTagId,
  taskView,
  tagOptions,
  showActiveSections,
  showCompletedSection,
  showArchiveSection,
  showDeletedSection,
  visibleHabits,
  visibleDayTasks,
  visibleWeekTasks,
  visibleMonthTasks,
  visibleYearTasks,
  visibleCompletedTasks,
  visibleArchivedTasks,
  visibleDeletedTasks,
} = useTaskFilters()

function openTaskCreator(
  type: TaskType,
  archived = false,
  options: { skipLimit?: boolean } = {}
) {
  calendarDefaultDate.value = undefined
  creatingIntoArchive.value = Boolean(archived)
  if (!archived && !options.skipLimit && !tasksStore.canAddTask(type)) {
    warning('Лимит задач на этот период исчерпан')
    return
  }

  activeTaskType.value = type
  editingTask.value = undefined
  showTaskForm.value = true
  guidedTour.handleAction(type === 'HABIT' ? 'habit-form-open' : 'task-form-open')
}

function openTaskEditor(task: Task) {
  calendarDefaultDate.value = undefined
  creatingIntoArchive.value = false
  activeTaskType.value = task.type
  editingTask.value = task
  showTaskForm.value = true
}

function openTaskFromCalendar(id: string) {
  const task = tasksStore.tasks.find((item) => item.id === id)
  if (task) openTaskEditor(task)
}

function openTaskCreatorForDate(dateKey: string) {
  // Календарь планирует задачу на конкретную дату, а не занимает слот
  // «активных задач периода», поэтому лимит типа здесь не проверяем.
  openTaskCreator('TASK_DAY', false, { skipLimit: true })
  if (showTaskForm.value) calendarDefaultDate.value = dateKey
}

async function moveOverdueTo(dateKey: string) {
  const today = getLocalDateKey(new Date())
  const overdue = tasksStore.tasks.filter(
    (task) =>
      task.type !== 'HABIT' &&
      task.type !== 'PURCHASE' &&
      !task.done &&
      !isArchivedTask(task) &&
      task.targetDate &&
      task.targetDate < today
  )
  if (!overdue.length) return

  const ok = await confirm(
    `Перенести просроченные задачи (${overdue.length}) на выбранную дату?`,
    { confirmLabel: 'Перенести' }
  )
  if (!ok) return

  overdue.forEach((task) => tasksStore.updateTask(task.id, { targetDate: dateKey }))
}

function toggleHabitOnDate(taskId: string, dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number)
  if (!year || !month || !day) return
  toggleTask(taskId, new Date(year, month - 1, day, 12))
}

watch(
  () => uiStore.activeNav,
  (nav) => {
    if (nav === 'tasks') tasksStore.pruneExpiredTasks()
    if (nav === 'board') boardShellReady.value = true
  },
  { immediate: true }
)


watch(
  () => branchesStore.activeBoardId,
  () => {
    if (uiStore.activeNav === 'tasks' || uiStore.activeNav === 'board') {
      boardShellReady.value = true
    }
  },
  { immediate: true }
)

watch(
  () => uiStore.pendingNavTarget,
  (target) => {
    if (!target || target.kind !== 'task') return
    const task = tasksStore.tasks.find((item) => item.id === target.id)
    uiStore.clearPendingNavTarget()
    if (!task) return
    openTaskEditor(task)
  },
  { immediate: true }
)

function closeTaskForm() {
  showTaskForm.value = false
  editingTask.value = undefined
  calendarDefaultDate.value = undefined
  creatingIntoArchive.value = false
}

async function handleTaskSave(taskData: Partial<Task>) {
  const taskDateKey = taskData.targetDate || calendarDefaultDate.value
  const reminderInput =
    calendarDefaultDate.value &&
    !editingTask.value &&
    taskDateKey &&
    taskData.targetTime &&
    taskData.title?.trim()
      ? {
          title: taskData.title.trim(),
          dateKey: taskDateKey,
          time: taskData.targetTime,
        }
      : undefined
  // Задача из календаря привязана к дате, а не к лимиту активных задач периода.
  const fromCalendar = Boolean(taskData.targetDate && calendarDefaultDate.value)
  const saved = saveTask(taskData, {
    editingTask: editingTask.value,
    fallbackType: activeTaskType.value,
    skipLimit: fromCalendar,
  })
  if (saved) {
    const savedType = (taskData.type as TaskType | undefined) || activeTaskType.value
    guidedTour.handleAction(savedType === 'HABIT' ? 'habit-created' : 'task-created')
    closeTaskForm()
    if (reminderInput) {
      try {
        await scheduleCalendarReminder({
          kind: 'task',
          ...reminderInput,
        })
      } catch (error) {
        browserLog.warn('calendar', 'Task reminder scheduling failed', {
          message: error instanceof Error ? error.message : String(error),
        })
        warning('Задача сохранена, но уведомления не настроены.')
      }
    }
  }
}
</script>

<style scoped lang="scss">
.dashboard {
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);

  &:not(.is-board) {
    inline-size: min(100%, 1600px);
    margin-inline: auto;

    flex: 0 0 auto;
    min-height: 0;
    width: 100%;
  }

  &.is-board {
    gap: 0;
    block-size: 100%;
    min-block-size: 0;
    overflow: hidden;
    width: 100%;
    height: 100%;

    @include mobile {
      flex: 1;
      block-size: 100%;
      height: 100%;
      min-block-size: 0;
      overflow: hidden;
      width: auto;
      margin-inline: calc(-1 * var(--app-main-pad-inline-start)) calc(
          -1 * var(--app-main-pad-inline-end)
        );
    }
  }
}

.nav-view {
  width: 100%;
  min-width: 0;

  &:not(.nav-view--board) {
    display: block;
    flex: 0 0 auto;
    min-height: 0;
  }

  &--board {
    height: 100%;
    min-height: 0;
  }
}

.content-section {
  min-block-size: 0;

  &:not(.is-board) {
    display: block;
    flex: 0 0 auto;
    min-height: 0;
  }

  &.is-board {
    flex: 1;
    min-block-size: 0;
    block-size: 100%;
    overflow: hidden;

    @include mobile {
      flex: 1;
      block-size: 100%;
      height: 100%;
      min-block-size: 0;
      overflow: hidden;
    }
  }
}

// Календарь на десктопе живёт в высоту экрана без прокрутки страницы.
// `main` — flex-колонка, поэтому дашборд просто заполняет её остаток;
// calc(100dvh - паддинги) не нужен и промахивается на своей же высоте.
// Секция и обёртка обязаны сжиматься: `content-section` по умолчанию
// `flex: 0 0 auto` и выпихивает сетку за низ контейнера.
// На телефоне остаётся обычный поток: сетке нужна читаемая высота ячейки,
// и вертикальная прокрутка там уместна.
@include desktop {
  .dashboard.is-calendar {
    flex: 1 1 auto;
    min-block-size: 0;
    overflow: hidden;

    > .dashboard-section.content-section {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-block-size: 0;
      overflow: hidden;
    }

    .nav-view--calendar {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      block-size: 100%;
      min-block-size: 0;

      // Колонка, а не строка: иначе `.calendar` как flex-элемент строки
      // ужимается по содержимому и календарь съезжает влево узкой колонкой.
      > div {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        inline-size: 100%;
        min-block-size: 0;
      }
    }
  }

  @media (max-height: 720px) {
    .dashboard.is-calendar {
      flex: 0 0 auto;
      overflow: visible;

      > .dashboard-section.content-section {
        flex: 0 0 auto;
        overflow: visible;
      }

      .nav-view--calendar {
        flex: 0 0 auto;
        block-size: auto;

        > div {
          flex: 0 0 auto;
          min-block-size: auto;
        }
      }
    }
  }
}

.tasks-dashboard {
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
}

.tasks-empty-overview {
  margin-block: var(--space-2);
}
</style>
