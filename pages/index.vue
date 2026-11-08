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
          <!-- Тикет 0002: на телефоне (<768) секция «Доска» — мобильный хаб
               Тими; на десктопе — прежний BranchFlow без изменений. -->
          <LazyTimiHub v-if="isMobileViewport" />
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
const boardShellReady = ref(false)
const branchesStore = useBranchesStore()

// Переключатель вьюпорта как в TheNavbar: <768 — мобильная ветка секции «Доска».
const isMobileViewport = ref(false)

function checkViewport() {
  isMobileViewport.value = window.innerWidth < 768
}

onMounted(() => {
  checkViewport()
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
      // Раунд 15 (тикет 0019): «в край» делает этот контейнер, а не хаб
      // Тими и не лента: у dashboard стоит overflow: hidden, и он срезал
      // пузыри на 12px от экрана. Здесь — единственный выход из паддингов
      // main; всё внутреннее лежит уже в полной ширине окна. width: auto —
      // иначе width: 100% с отрицательным margin сдвигает box влево,
      // а не растягивает: справа оставалась щель 24px (скролл-бар вкл.
      // в vw, stretchflex-ребёнок без ширины заполняет родителя + маргины).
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

.tasks-dashboard {
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
}

.tasks-empty-overview {
  margin-block: var(--space-2);
}
</style>
