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
          <div v-if="sharedWorkspaceBlocked" class="shared-workspace-lock">
            <p v-if="subscriptionPending" role="status">Проверяем подписку…</p>
            <template v-else-if="subscriptionFailed">
              <p role="alert">Не удалось проверить подписку.</p>
              <AppButton @click="refreshSubscription(true)">Повторить проверку</AppButton>
              <AppButton v-if="personalWorkspace" variant="secondary" @click="openPersonalWorkspace">Открыть личную доску</AppButton>
            </template>
            <SubscriptionFog v-else feature="sharing" />
          </div>
          <LazyTimiAccessGate v-else-if="isMobileViewport" @ready="markMobilePageReady" />
          <LazyBranchFlow v-else :hide-starter-tips="showBoardStart || uiStore.showAiAgent || declinedStarts.includes(boardStartKey) || platformCourse.isOpen"
            :motion-board-id="motionBoardId" :hide-controls="showBoardStart && !uiStore.showAiAgent" />
          <BoardStart
            v-if="!sharedWorkspaceBlocked && showBoardStart && uiStore.activeNav === 'board' && boardStartOwner && boardStartBoard"
            v-show="!uiStore.showAiAgent"
            :key="boardStartKey"
            :board-id="boardStartBoard.id"
            :recording="motionBoardId === boardStartBoard.id"
            ref="motionStarter"
            :owner="boardStartOwner"
            :demo="access.isDemo"
            @skip="skipBoardStart"
            @begin="beginBoardStart"
            @end="endBoardStart"
            @installed="finishBoardStart"
          />
        </template>
      </div>

      <div
        v-show="uiStore.activeNav !== 'board'"
        :key="uiStore.activeNav"
        class="nav-view page-enter-stack"
        :class="{ 'nav-view--calendar': uiStore.activeNav === 'calendar' }"
      >
      <div v-if="uiStore.activeNav === 'tasks' && sharedWorkspaceBlocked" class="shared-workspace-lock">
        <p v-if="subscriptionPending" role="status">Проверяем подписку…</p>
        <template v-else-if="subscriptionFailed">
          <p role="alert">Не удалось проверить подписку.</p>
          <AppButton @click="refreshSubscription(true)">Повторить проверку</AppButton>
          <AppButton v-if="personalWorkspace" variant="secondary" @click="openPersonalWorkspace">Открыть личную доску</AppButton>
        </template>
        <SubscriptionFog v-else feature="sharing" />
      </div>
      <div v-else-if="uiStore.activeNav === 'tasks'" class="tasks-dashboard">
        <TaskToolbar
          v-model:search="taskSearch"
          v-model:selected-tag-id="selectedTagId"
          v-model:view="taskView"
          :tag-options="tagOptions"
          :mobile="isMobileViewport"
        />

        <TaskSections
          :show-active-sections="showActiveSections"
          :filter-active="taskSearch.trim() !== '' || selectedTagId !== 'all'"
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

        <TasksBoardIsland v-if="!showTaskForm && !isMobileViewport" />
      </div>

      <div v-if="uiStore.activeNav === 'calendar'">
        <LazyCalendarPanel
          @open-task="openTaskFromCalendar"
          @add-task="openTaskCreatorForDate"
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

    <AppModal
      v-if="!isMobileViewport && firstStep && uiStore.activeNav !== 'board' && !showTaskForm && !access.isDemo && !guidedTour.isActive && !platformCourse.isOpen"
      :size="previewing ? 'lg' : 'md'"
      :title="previewing ? 'Ваш план' : 'С чего начнём?'"
      @close="dismissFirstStep"
    >
      <GoalPlanner :busy="installing" @preview="onPreview" @accept="acceptPlan">
        <template #before-confirm>
          <div class="first-time">
            <AppTimePicker v-model="firstTime" label="Время первой задачи" clearable
              :placeholder="settings.notificationsEnabled ? 'Напомнить сегодня' : 'Время на сегодня'" />
            <p v-if="!settings.notificationsEnabled">Уведомления отключены. Время появится в календаре.</p>
            <p v-else-if="firstTime">Тими напомнит за 15 минут и в назначенное время.</p>
          </div>
        </template>
      </GoalPlanner>
      <p v-if="planError" role="alert" class="first-step-copy">{{ planError }}</p>
      <template #footer>
        <div class="modal-actions ui-brand-accent">
          <AppButton variant="ghost" @click="dismissFirstStep">Пропустить</AppButton>
          <AppButton v-if="!previewing" variant="secondary" @click="continueFirstStep">Добавить задачу</AppButton>
        </div>
      </template>
    </AppModal>
    <ReturnToPlan v-else-if="launchReady && firstKey && !showBoardStart && !showTaskForm && !guidedTour.isActive && !platformCourse.isOpen &&
      (syncStatus.state.value === 'local' || syncStatus.state.value === 'synced')" :key="firstKey" />
    <LazyGuidedTourOverlay v-if="!platformCourse.isOpen" />
    <LazyPlatformCourse v-if="courseEnabled && platformCourse.isOpen" />
  </div>
</template>

<script setup lang="ts">
import { usePlatformCourseStore } from '~/stores/platformCourse.store'
import BoardStart from '~/components/guided/BoardStart.vue'
import ReturnToPlan from '~/components/guided/ReturnToPlan.vue'
import { installStarterPlan, targetStarterBoard } from '~/utils/installStarterPlan'
import type { StarterPlan } from '~/utils/starterPlan'
import { trackFunnel } from '~/utils/onboardingFunnel'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { isMobileViewportNow } from '~/utils/mobileViewport'
import { v4 as uuidv4 } from 'uuid'
import type { Task, TaskType } from '~/types/task.types'

const GoalPlanner = defineAsyncComponent(() => import('~/components/guided/GoalPlanner.vue'))
useSeoMeta({
  title: 'Приложение COF Board',
  description: 'Личное пространство COF Board.',
  robots: 'noindex, nofollow',
})

const uiStore = useUIStore()
const tasksStore = useTasksStore()
const syncStatus = useSyncStatus()

const tasksLoading = computed(
  () => syncStatus.state.value === 'syncing' && tasksStore.tasks.length === 0
)
const guidedTour = useGuidedTourStore()
const platformCourse = usePlatformCourseStore()
const courseEnabled = String(useRuntimeConfig().public.platformCourseEnabled) === '1'
const { warning } = useNotification()
const { saveTask, toggleTask } = useTaskActions()
const { scheduleCalendarReminder, cancelTaskReminders } = useCalendarReminders()
const showTaskForm = ref(false)
const activeTaskType = ref<TaskType>('TASK_DAY')
const editingTask = ref<Task | undefined>(undefined)
const calendarDefaultDate = ref<string | undefined>(undefined)
const creatingIntoArchive = ref(false)
const boardShellReady = ref(false)
const isMobileViewport = ref(import.meta.client && isMobileViewportNow())

const branchesStore = useBranchesStore()
const auth = useAuthStore()
const access = useAccessStore()
const { launchReady } = useLaunchGate()
const firstBoard = computed(() => branchesStore.getActiveBoard())
const courseOwner = computed(() => access.isDemo ? 'demo' : auth.isAuthenticated ? auth.currentUser?.id || '' : '')
onBeforeUnmount(() => { if (platformCourse.isOpen) platformCourse.pause() })
onMounted(() => {
  if (!courseEnabled) return
  watch(courseOwner, owner => platformCourse.bindOwner(owner), { immediate: true, flush: 'sync' })
  let offeredOwner = ''
  watch([launchReady, courseOwner, syncStatus.state], ([ready, owner, state]) => {
    if (!ready || !owner || access.isDemo || (state !== 'local' && state !== 'synced') || offeredOwner === owner) return
    offeredOwner = owner
    const emptyWorkspace = !tasksStore.tasks.length && !tasksStore.completionLog.length && branchesStore.boards.length <= 1 && !firstBoard.value?.shared && !branchesStore.branches.length
    platformCourse.offer(auth.currentUser?.createdAt, emptyWorkspace)
  }, { immediate: true })
})
const { hasAccess: hasPaidAccess, pending: subscriptionPending, checkFailed: subscriptionFailed, refresh: refreshSubscription } = useSubscriptionAccess()
const sharedWorkspaceBlocked = computed(() => Boolean(firstBoard.value?.shared && !hasPaidAccess.value))
const personalWorkspace = computed(() => branchesStore.boards.find(board => !board.shared))
function openPersonalWorkspace() {
  if (personalWorkspace.value) branchesStore.setActiveBoard(personalWorkspace.value.id)
}
watch([sharedWorkspaceBlocked, subscriptionPending, subscriptionFailed], ([blocked, pending, failed]) => {
  if (!blocked || pending || failed) return
  openPersonalWorkspace()
}, { immediate: true })
const route = useRoute()
const motionOrigin = computed(() =>
  import.meta.dev && !isMobileViewport.value && route.query.motion === 'origin' && access.isDemo && !auth.isAuthenticated
)
const motionBoardId = ref('')
const motionStarter = ref<{ playRecording: () => void }>()
let motionPrepared = false

watch([motionOrigin, launchReady], ([enabled, ready]) => {
  if (!enabled || !ready || motionPrepared) return
  motionPrepared = true
  const active = branchesStore.getActiveBoard()
  const empty = active && targetStarterBoard(branchesStore, active.id)
  const board = empty ?? branchesStore.addBoard({ name: 'Новая доска' }, { claimUnlinked: false })
  if (!board) {
    warning('Для записи нужна пустая доска. Откройте показ в новом приватном окне.')
    return
  }
  motionBoardId.value = board.id
  uiStore.setActiveNav('board')
}, { immediate: true, flush: 'post' })

watch(motionStarter, (starter) => {
  if (starter && motionOrigin.value && motionBoardId.value &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches) starter.playRecording()
}, { flush: 'post' })
const firstStep = ref(false)
watch(() => platformCourse.isOpen, open => { if (open) { firstStep.value = false; uiStore.setMobileMenuHidden(false) } })
const settings = useSettingsStore()
const previewing = ref(false)
const installing = ref(false)
const planError = ref('')
const firstTime = ref('')
const firstKey = computed(() => auth.isAuthenticated && auth.currentUser?.id && !access.isDemo
  ? `cof-first-task:${auth.currentUser.id}` : '')

const boardStartOwner = computed(() => access.isDemo ? 'demo' : auth.isAuthenticated ? auth.currentUser?.id : undefined)
const boardStartKey = computed(() => boardStartOwner.value && firstBoard.value
  ? JSON.stringify([boardStartOwner.value, firstBoard.value.id]) : '')
const boardStartInFlight = ref('')
const boardStartBusy = computed(() => !!boardStartKey.value && boardStartInFlight.value === boardStartKey.value)
const boardStartBoard = computed(() => firstBoard.value && (boardStartBusy.value
  ? firstBoard.value : targetStarterBoard(branchesStore, firstBoard.value.id)))
const declinedStarts = ref<string[]>([])
const showBoardStart = computed(() => !isMobileViewport.value && !!boardStartKey.value && !!boardStartBoard.value &&
  (boardStartBusy.value || (launchReady.value && !guidedTour.isActive && !platformCourse.isOpen && !showTaskForm.value &&
    (syncStatus.state.value === 'local' || syncStatus.state.value === 'synced') &&
    !declinedStarts.value.includes(boardStartKey.value))))

watch([boardStartKey, () => uiStore.activeNav], ([key, nav]) => {
  if (boardStartInFlight.value && (boardStartInFlight.value !== key || nav !== 'board')) boardStartInFlight.value = ''
})
function beginBoardStart() { boardStartInFlight.value = boardStartKey.value }
function endBoardStart(boardId: string, owner: string) {
  if (boardStartInFlight.value === JSON.stringify([owner, boardId])) boardStartInFlight.value = ''
}

function skipBoardStart() {
  declinedStarts.value = [...declinedStarts.value, boardStartKey.value]
  if (firstStep.value) dismissFirstStep()
}
function finishBoardStart(boardId: string) {
  if (firstStep.value) dismissFirstStep()
  if (motionOrigin.value && motionBoardId.value === boardId) return
  uiStore.navigateToTarget({ kind: 'plan', id: boardId })
}

function dismissFirstStep() {
  firstStep.value = false
  if (!firstKey.value) return
  try {
    localStorage.setItem(firstKey.value, '1')
  } catch {
    // В приватном режиме пропуск действует до закрытия страницы.
  }
}

function continueFirstStep() {
  if (!firstBoard.value && !branchesStore.addBoard()) return
  openTaskCreator('TASK_DAY')
}

function onPreview(visible: boolean) {
  previewing.value = visible
  planError.value = ''
  if (!visible) firstTime.value = ''
}

async function acceptPlan(plan: StarterPlan) {
  if (installing.value || !firstStep.value || !firstKey.value || access.isDemo) return
  const owner = firstKey.value
  const time = firstTime.value
  const dateKey = getLocalDateKey(new Date())
  if (time && !(Date.parse(dateKey + 'T' + time) > Date.now())) {
    planError.value = 'Это время уже прошло. Выберите более позднее время или уберите напоминание.'
    return
  }
  installing.value = true
  try {
    const installed = installStarterPlan(plan, branchesStore, tasksStore)
    if (!installed) {
      planError.value = 'Для плана нужна отдельная личная доска. Проверьте лимит досок.'
      return
    }
    dismissFirstStep()
    if (time) tasksStore.updateTask(installed.taskId, {
      targetTime: time, scheduleTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    trackFunnel('plan_accepted')
    if (isMobileViewport.value) uiStore.setActiveNav('tasks')
    else uiStore.navigateToTarget({ kind: 'plan', id: installed.boardId })
    if (time && settings.notificationsEnabled) {
      try {
        await scheduleCalendarReminder({
          kind: 'task', taskId: installed.taskId, title: plan.stages[0].task, dateKey, time,
        })
      } catch {
        if (owner === firstKey.value) warning('План сохранён. Не удалось поставить напоминание. Проверьте время в задаче.')
      }
    }
  } catch {
    planError.value = 'Не удалось создать доску. Проверьте подключение и повторите попытку.'
  } finally {
    installing.value = false
  }
}

onMounted(() => {
  let checked = ''
  watch([launchReady, firstKey, syncStatus.state], ([ready, key, state]) => {
    if (checked !== key) {
      firstStep.value = false
      previewing.value = false
      planError.value = ''
      firstTime.value = ''
      checked = ''
    }
    if (!ready || !key || checked === key || (state !== 'local' && state !== 'synced')) return
    checked = key
    if (platformCourse.isOpen || platformCourse.progress.status !== 'new' || guidedTour.hasStarted || guidedTour.isCompleted || tasksStore.tasks.length ||
      tasksStore.completionLog.length || branchesStore.boards.length > 1 ||
      firstBoard.value?.shared || branchesStore.branches.length || showTaskForm.value) return
    try {
      firstStep.value = !localStorage.getItem(key)
    } catch {
      firstStep.value = true
    }
  }, { immediate: true })
})

const mobilePageReady = useState('mobile-launch-page-ready', () => false)

function markMobilePageReady() {
  mobilePageReady.value = true
}

function checkViewport() {
  isMobileViewport.value = isMobileViewportNow()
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
  openTaskCreator('TASK_DAY', false, { skipLimit: true })
  if (showTaskForm.value) calendarDefaultDate.value = dateKey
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
  const previous = editingTask.value
  const taskDateKey = taskData.targetDate ?? previous?.targetDate ?? calendarDefaultDate.value
  const time = taskData.targetTime ?? previous?.targetTime
  const title = (taskData.title ?? previous?.title)?.trim()
  const changed = !previous || previous.targetDate !== taskDateKey ||
    previous.targetTime !== time || previous.title !== title
  const reminderInput =
    changed && (taskData.type ?? activeTaskType.value) === 'TASK_DAY' &&
    !previous?.done && !taskData.archivedAt && taskDateKey && time && title
      ? { taskId: previous?.id ?? uuidv4(), title, dateKey: taskDateKey, time }
      : undefined
  const cancelId = previous && !reminderInput && (changed || taskData.archivedAt)
    ? previous.id : undefined
  const fromCalendar = Boolean(taskData.targetDate && calendarDefaultDate.value)
  const taskToSave = reminderInput && !previous ? { ...taskData, id: reminderInput.taskId } : taskData
  const saved = saveTask(taskToSave, {
    editingTask: editingTask.value,
    fallbackType: activeTaskType.value,
    skipLimit: fromCalendar,
    personalOnly: Boolean(calendarDefaultDate.value),
  })
  if (saved) {
    if (firstStep.value && !editingTask.value) {
      dismissFirstStep()
      uiStore.setActiveNav('tasks')
    }
    const savedType = (taskData.type as TaskType | undefined) || activeTaskType.value
    guidedTour.handleAction(savedType === 'HABIT' ? 'habit-created' : 'task-created')
    closeTaskForm()
    if (reminderInput || cancelId) {
      try {
        if (reminderInput) await scheduleCalendarReminder({ kind: 'task', ...reminderInput })
        else if (cancelId) await cancelTaskReminders(cancelId)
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
.first-time {
  max-inline-size: 360px;
  margin-inline: auto;
  text-align: center;
  p { color: var(--color-text-secondary); margin-block: var(--space-2); }
}

.first-step-copy {
  margin: var(--space-4) 0 0;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  line-height: var(--body-leading);
  overflow-wrap: anywhere;
}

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
    position: relative;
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

      > div {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        inline-size: 100%;
        min-block-size: 0;
      }
    }
  }

  @media (max-height: 720px), (min-width: 768px) and (max-width: 1023px) {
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

.shared-workspace-lock {
  display: grid;
  align-content: center;
  gap: var(--space-3);
  min-block-size: 0;
  inline-size: 100%;
  block-size: 100%;
  padding: var(--space-3);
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
