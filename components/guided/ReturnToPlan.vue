<script setup lang="ts">
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { buildTimiPlanning } from '~/utils/timiPlanning'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { recordMilestone } from '~/utils/onboardingFunnel'

const auth = useAuthStore()
const ui = useUIStore()
const tasks = useTasksStore()
const boards = useBranchesStore()
const { canEditTask } = useCalendarData()
const suggestion = ref('')
const paused = ref(false)
const task = computed(() => tasks.tasks.find(item => item.id === suggestion.value && !item.done &&
  !item.archivedAt && canEditTask(item.id)))
const eligible = computed(() => !ui.showAiAgent && !ui.pendingNavTarget &&
  (ui.activeNav === 'board' || ui.activeNav === 'tasks') && !boards.getActiveBoard()?.shared)
function greet() {
  const account = auth.currentUser?.id
  if (!account || document.hidden || !auth.isAuthenticated || useAccessStore().isDemo) return
  const now = new Date()
  const day = getLocalDateKey(now)
  recordMilestone(account, 'visit', day)
  const key = 'cof-last-visit:' + account
  let last: string | null
  try {
    last = localStorage.getItem(key)
    if (day === last) return
    localStorage.setItem(key, day)
  } catch { return }
  suggestion.value = ''
  if (!last || !eligible.value || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(last)) return
  paused.value = Date.parse(day) - Date.parse(last) >= 3 * 86_400_000
  if (!paused.value && now.getHours() >= 12) return
  const candidates = tasks.tasks.filter(item => canEditTask(item.id) && (!item.targetDate || item.targetDate <= day))
  const agenda = buildTimiPlanning(candidates, boards.branches, boards.edges, [], day + 'T' + now.toTimeString().slice(0, 5))
  suggestion.value = agenda.tasks.find(item => item.due || item.activeStage || item.type === 'TASK_DAY')?.id || ''
}
function open() {
  if (task.value) ui.navigateToTarget({ kind: 'task', id: task.value.id })
  suggestion.value = ''
}
onMounted(() => {
  greet()
  document.addEventListener('visibilitychange', greet)
})
onUnmounted(() => document.removeEventListener('visibilitychange', greet))
</script>

<template>
  <aside v-if="task && eligible" class="return-plan ym-hide-content" aria-label="Подсказка Тими">
    <TimiAvatar :size="28" />
    <button class="return-open" type="button" @click="open">
      <small>{{ paused ? 'Тими · Продолжить после перерыва' : 'Тими · Первое дело на сегодня' }}</small>
      <span>{{ task.targetTime && task.targetDate === getLocalDateKey(new Date()) ? task.targetTime + ' · ' : '' }}{{ task.title }}</span>
    </button>
    <AppButton variant="ghost" icon-only aria-label="Скрыть подсказку" @click="suggestion = ''"><X :size="18" /></AppButton>
  </aside>
</template>

<style scoped lang="scss">
.return-plan {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  background: var(--color-surface-1);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  position: fixed;
  inset-block-start: calc(var(--app-header-stack, var(--space-16)) + var(--space-3));
  inset-inline: var(--space-3);
  max-inline-size: 440px;
  margin-inline: auto;
  z-index: var(--z-sticky);
}
.return-open {
  min-inline-size: 0;
  flex: 1;
  cursor: pointer;
  padding: 0;
  text-align: start;
  background: transparent;
  border: none;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  small { font-size: var(--text-sm); color: var(--color-text-secondary); }
  span { display: block; @include text-ellipsis; }
}
</style>
