<template>
  <div
    class="dashboard"
    :class="{
      'is-board': uiStore.activeNav === 'board',
      'page-enter-stack': uiStore.activeNav !== 'board',
    }"
  >
    <section
      v-if="
        uiStore.activeNav !== 'board' &&
        settingsStore.showTopStats &&
        (uiStore.activeNav !== 'settings' || settingsStore.showSettingsStats)
      "
      class="dashboard-section stats"
    >
      <StatsOverview />
    </section>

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
          <BranchMobileView v-if="isMobileBoard" />
          <LazyBranchFlow v-else />
        </template>
      </div>

      <div
        v-show="uiStore.activeNav !== 'board'"
        :key="uiStore.activeNav"
        class="nav-view page-enter-stack"
      >
      <div v-if="uiStore.activeNav === 'tasks'" class="tasks-dashboard">
        <TaskToolbar
          v-model:search="taskSearch"
          v-model:selected-tag-id="selectedTagId"
          v-model:view="taskView"
          :tag-options="tagOptions"
        />

        <EmptyState
          v-if="isTasksEmpty"
          class="tasks-empty-overview"
          title="Задач пока нет"
          description="На этой доске пока нет связанных задач. Добавьте через плюс или привяжите этап на доске веток."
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
          @add="openTaskCreator"
          @edit="openTaskEditor"
        />

        <TasksBoardIsland />

        <Teleport to="body">
          <LazyTaskForm
            v-if="showTaskForm"
            :task="editingTask"
            :default-type="activeTaskType"
            :allow-archive="creatingIntoArchive"
            :default-archived="creatingIntoArchive"
            @close="closeTaskForm"
            @save="handleTaskSave"
          />
        </Teleport>
      </div>

      <div v-if="uiStore.activeNav === 'shop'">
        <LazyFocusPanel />
      </div>
      <LazyFriendsPanel v-if="uiStore.activeNav === 'friends'" />
      <LazyAnalyticsPanel v-if="uiStore.activeNav === 'analytics'" />
      <LazySettingsPanel v-if="uiStore.activeNav === 'settings'" />
      </div>
    </section>

    <LazyGuidedTourOverlay />
  </div>
</template>

<script setup lang="ts">
import type { Task, TaskType } from '~/types/task.types'

useSeoMeta({
  title: 'Приложение',
  description: 'Личное пространство Core of Life.',
  robots: 'noindex, nofollow',
})

const uiStore = useUIStore()
const settingsStore = useSettingsStore()
const tasksStore = useTasksStore()
const guidedTour = useGuidedTourStore()
const { success, warning } = useNotification()
const { saveTask } = useTaskActions()
const showTaskForm = ref(false)
const activeTaskType = ref<TaskType>('TASK_DAY')
const editingTask = ref<Task | undefined>(undefined)
const creatingIntoArchive = ref(false)
const isMobileBoard = ref(import.meta.client ? window.innerWidth < 768 : true)
const boardShellReady = ref(false)
const branchesStore = useBranchesStore()
const {
  taskSearch,
  selectedTagId,
  taskView,
  tagOptions,
  isTasksEmpty,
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

function syncMobileBoard() {
  isMobileBoard.value = window.innerWidth < 768
}

onMounted(() => {
  syncMobileBoard()
  window.addEventListener('resize', syncMobileBoard)
})

onUnmounted(() => {
  window.removeEventListener('resize', syncMobileBoard)
})

function openTaskCreator(type: TaskType, archived = false) {
  creatingIntoArchive.value = Boolean(archived)
  if (!archived && !tasksStore.canAddTask(type)) {
    warning('Лимит задач на этот период исчерпан')
    return
  }

  activeTaskType.value = type
  editingTask.value = undefined
  showTaskForm.value = true
  guidedTour.handleAction(type === 'HABIT' ? 'habit-form-open' : 'task-form-open')
}

function openTaskEditor(task: Task) {
  creatingIntoArchive.value = false
  activeTaskType.value = task.type
  editingTask.value = task
  showTaskForm.value = true
}

watch(
  () => uiStore.activeNav,
  (nav) => {
    if (nav === 'tasks') tasksStore.pruneExpiredTasks()
    if (nav === 'board') boardShellReady.value = true
  },
  { immediate: true }
)

// Switching boards on Tasks should warm the board graph in the background.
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
  }
)

function closeTaskForm() {
  showTaskForm.value = false
  editingTask.value = undefined
  creatingIntoArchive.value = false
}

function handleTaskSave(taskData: Partial<Task> & { createBranch?: boolean }) {
  const saved = saveTask(taskData, {
    editingTask: editingTask.value,
    fallbackType: activeTaskType.value,
  })
  if (saved) {
    const savedType = (taskData.type as TaskType | undefined) || activeTaskType.value
    guidedTour.handleAction(savedType === 'HABIT' ? 'habit-created' : 'task-created')
    closeTaskForm()
  }
}
</script>

<style scoped lang="scss">
.dashboard {
  display: flex;
  flex-direction: column;
  gap: clamp(var(--space-4), 2vw, var(--space-6));

  &:not(.is-board) {
    inline-size: min(100%, 1600px);
    margin-inline: auto;
    flex: 1;
    min-height: 0;
  }

  @include desktop {
    min-block-size: 100%;
  }

  @include mobile {
    gap: var(--space-3);
  }

  @include tablet {
    gap: var(--space-3);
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
    }
  }
}

.nav-view {
  width: 100%;
  min-width: 0;

  &:not(.nav-view--board) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  &--board {
    height: 100%;
    min-height: 0;
  }
}

.content-section {
  min-block-size: 0;

  &:not(.is-board) {
    flex: 1;
    display: flex;
    flex-direction: column;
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

.tasks-dashboard {
  display: flex;
  flex-direction: column;
  gap: clamp(var(--space-4), 2vw, var(--space-6));
  padding-block-start: var(--space-8);
}

.tasks-empty-overview {
  margin-block: var(--space-2);
}

</style>
