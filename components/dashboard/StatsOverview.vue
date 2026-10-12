<template>
  <div class="stats-bar" :class="{ 'is-collapsed': isCollapsed }">
    <button
      v-if="!isCollapsed"
      type="button"
      class="stats-hit-area"
      aria-label="Свернуть статистику"
      :aria-expanded="true"
      @click="toggleCollapsed"
    />
    <button
      v-if="!isCollapsed"
      type="button"
      class="stats-collapse-button"
      aria-label="Свернуть статистику"
      :aria-expanded="true"
      @click="toggleCollapsed"
    >
      <ChevronUp :size="16" />
    </button>

    <template v-if="!isCollapsed">
      <div class="stat-item">
        <div class="stat-item__header">
          <Zap :size="18" />
          <span>Ур. {{ userStore.level }}</span>
          <span class="stat-item__progress">
            {{ currentLevelProgress }}/{{ tasksNeededForNextLevel }}
          </span>
        </div>
        <div class="stat-item__body">
          <div
            class="dot-track"
            role="img"
            :aria-label="`Прогресс уровня ${currentLevelProgress} из ${tasksNeededForNextLevel}`"
          >
            <div
              v-for="i in 20"
              :key="'lvl-' + i"
              class="dot"
              :class="{ 'dot--active': i <= filledLevelDots }"
            />
          </div>
        </div>
      </div>

      <div class="stat-item" :class="leagueClass">
        <div class="stat-item__header">
          <component :is="leagueIcon" :size="18" />
          <span>{{ userStore.league }}</span>
          <span class="stat-item__progress">{{ leagueProgressPercent }}%</span>
        </div>
        <div class="stat-item__body">
          <div class="dot-track" role="img" :aria-label="`Прогресс лиги ${leagueProgressPercent}%`">
            <div
              v-for="i in 20"
              :key="'lg-' + i"
              class="dot"
              :class="{ 'dot--active': i <= filledLeagueDots }"
            />
          </div>
        </div>
      </div>

      <div class="stat-item stat-item--chart">
        <div class="chart-summary">
          <span>Активность</span>
        </div>
        <div class="mini-chart">
          <div class="activity-days">
            <button
              v-for="day in weeklyChart"
              :key="day.date"
              type="button"
              class="activity-day"
              :class="{ active: day.isToday, empty: day.count === 0 }"
              :aria-label="`${day.label}: ${formatTaskCount(day.count)}`"
            >
              <span class="activity-track">
                <span
                  class="activity-fill"
                  :style="{ height: `${day.height}%` }"
                />
              </span>
              <span class="activity-label">{{ day.shortLabel }}</span>
              <span class="activity-tooltip"
                >{{ day.label }}: {{ formatTaskCount(day.count) }}</span
              >
            </button>
          </div>
        </div>
      </div>

      <div class="stat-item stat-item--tasks">
        <div class="stat-item__body">
          <div class="task-counters">
            <div
              class="task-counter"
              :class="{ 'task-counter--done': completed.day === 3 }"
            >
              <span class="task-counter__label">Д</span>
              <span class="task-counter__value">{{ completed.day }}/3</span>
            </div>
            <div
              class="task-counter"
              :class="{ 'task-counter--done': completed.week === 3 }"
            >
              <span class="task-counter__label">Н</span>
              <span class="task-counter__value">{{ completed.week }}/3</span>
            </div>
            <div
              class="task-counter"
              :class="{ 'task-counter--done': completed.month === 3 }"
            >
              <span class="task-counter__label">М</span>
              <span class="task-counter__value">{{ completed.month }}/3</span>
            </div>
            <div
              class="task-counter"
              :class="{ 'task-counter--done': completed.year === 3 }"
            >
              <span class="task-counter__label">Г</span>
              <span class="task-counter__value">{{ completed.year }}/3</span>
            </div>
          </div>
        </div>
      </div>
    </template>

    <button
      v-else
      type="button"
      class="stats-collapsed-toggle"
      aria-label="Развернуть статистику"
      :aria-expanded="false"
      @click="toggleCollapsed"
    >
      <span class="stats-collapsed-row">
        <span>
          <Zap :size="15" />
          Ур. {{ userStore.level }}
        </span>
        <span :class="leagueClass">
          <component :is="leagueIcon" :size="15" />
          {{ userStore.league }}
        </span>
        <span>{{ completed.day }}/3 сегодня</span>
        <span>{{ leagueProgressPercent }}% лига</span>
      </span>
      <span class="stats-collapsed-chevron">
        <ChevronDown :size="16" />
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { Award, ChevronDown, ChevronUp, Crown, Gem, Medal, Zap } from 'lucide-vue-next'
import type { Task } from '~/types/task.types'
import { mergeActivityCounts } from '~/utils/analyticsMath'

const userStore = useUserStore()
const tasksStore = useTasksStore()
const isCollapsed = ref(false)
const storageKey = 'cof-stats-overview-collapsed'

const activityByDate = computed(() =>
  mergeActivityCounts({
    history: tasksStore.completedTasksHistory,
    log: tasksStore.completionLog,
    tasks: tasksStore.tasks,
  })
)

const tasksNeededForNextLevel = computed(() => {
  const val = levelSize.value
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 10
})

const levelSize = computed(() => {
  const currentLevelStart = Math.max(0, (userStore.level - 1) * 20)
  const nextLevelStart = userStore.level * 20
  return Math.max(1, nextLevelStart - currentLevelStart)
})

const currentLevelProgress = computed(() => {
  const currentLevelStart = Math.max(0, (userStore.level - 1) * 20)
  return Math.max(0, userStore.completedTasksCount - currentLevelStart)
})

const filledLevelDots = computed(() => {
  const total = tasksNeededForNextLevel.value
  if (total <= 0) return 0
  return Math.min(20, Math.floor((currentLevelProgress.value / total) * 20))
})

const leagueProgressPercent = computed(() => {
  const points = userStore.leaguePoints
  if (points < 1000) return Math.floor((points / 1000) * 100)
  if (points < 3000) return Math.floor(((points - 1000) / 2000) * 100)
  if (points < 6000) return Math.floor(((points - 3000) / 3000) * 100)
  return 100
})

const filledLeagueDots = computed(() => {
  return Math.floor((leagueProgressPercent.value / 100) * 20)
})

const leagueIcon = computed(() => {
  const league = userStore.league
  if (league === 'Бронза') return Medal
  if (league === 'Серебро') return Award
  if (league === 'Золото') return Gem
  return Crown
})

const leagueClass = computed(() => {
  const map: Record<string, string> = {
    Бронза: 'league-bronze',
    Серебро: 'league-silver',
    Золото: 'league-gold',
    Платина: 'league-platinum',
  }
  return map[userStore.league] ?? 'league-bronze'
})

const completed = computed(() => {
  const now = new Date()
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfWeek = new Date(startOfDay)
  startOfWeek.setDate(startOfDay.getDate() - startOfDay.getDay())
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startOfYear = new Date(now.getFullYear(), 0, 1)

  const isInPeriod = (completedAt: number, start: Date) => {
    return new Date(completedAt) >= start
  }

  return {
    day: countCompletedTasks('TASK_DAY', startOfDay, isInPeriod),
    week: countCompletedTasks('TASK_WEEK', startOfWeek, isInPeriod),
    month: countCompletedTasks('TASK_MONTH', startOfMonth, isInPeriod),
    year: countCompletedTasks('TASK_YEAR', startOfYear, isInPeriod),
  }
})

const weeklyChart = computed(() => {
  const days: Array<{
    date: string
    label: string
    shortLabel: string
    count: number
    isToday: boolean
    height: number
  }> = []
  const today = new Date()
  const todayKey = toDateKey(today)
  const dayNames = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ']
  const fullDayNames = [
    'Воскресенье',
    'Понедельник',
    'Вторник',
    'Среда',
    'Четверг',
    'Пятница',
    'Суббота',
  ]

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const dateStr = toDateKey(d)
    const count = activityByDate.value.get(dateStr) ?? 0

    days.push({
      date: dateStr,
      label: fullDayNames[d.getDay()],
      shortLabel: dayNames[d.getDay()],
      count,
      isToday: dateStr === todayKey,
      height: 0,
    })
  }

  const max = Math.max(...days.map((day) => day.count), 1)
  return days.map((day) => {
    const normalized = day.count / max
    return {
      ...day,
      height: day.count === 0 ? 6 : Math.max(18, Math.round(normalized * 100)),
    }
  })
})

function countCompletedTasks(
  type: Task['type'],
  start: Date,
  isInPeriod: (completedAt: number, start: Date) => boolean
) {
  return tasksStore.tasks.filter(
    (task: Task) =>
      task.type === type &&
      task.done &&
      task.completedAt &&
      isInPeriod(task.completedAt, start)
  ).length
}

function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatTaskCount(count: number) {
  if (count === 1) return '1 задача закрыта'
  if (count > 1 && count < 5) return `${count} задачи закрыто`
  return `${count} задач закрыто`
}

function toggleCollapsed() {
  isCollapsed.value = !isCollapsed.value
  if (import.meta.client) {
    localStorage.setItem(storageKey, String(isCollapsed.value))
  }
}

onMounted(() => {
  isCollapsed.value = localStorage.getItem(storageKey) === 'true'
})
</script>

<style scoped lang="scss">
.stats-bar {
  position: relative;
  @include collapse-panel(var(--space-3));
  display: grid;
  align-items: center;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-3) calc(var(--space-3) + var(--control-icon-size) + var(--space-2))
    var(--space-3) var(--space-4);

  @include tablet {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }

  @include mobile {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: var(--space-3);
  }

  &.is-collapsed {
    @include collapse-panel-compact;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
}

.stats-hit-area {
  position: absolute;
  inset: 0 0 auto;
  height: var(--space-10);
  border: none;
  background: transparent;
  cursor: pointer;
  z-index: 1;
}

.stats-collapse-button {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  z-index: 2;
  display: grid;
  place-items: center;
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover,
  &:focus-visible {
    outline: none;
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    color: var(--color-text-primary);
  }
}

.stats-collapsed-toggle {
  @include collapse-toggle;
}

.stats-collapsed-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
  flex: 1;

  span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
  }

  span:first-child {
    color: var(--color-text-primary);
  }

  span:not(:first-child) {
    @include text-ellipsis;
  }

  @include mobile {
    gap: var(--space-2);
    font-size: var(--text-xs);

    span:nth-child(n + 4) {
      display: none;
    }
  }
}

.stats-collapsed-chevron {
  @include collapse-toggle-icon;
}

.stat-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  justify-content: flex-end;
  align-items: flex-start;
  min-width: 0;
  height: 100%;
  padding: var(--space-2);
  border-radius: var(--radius-md);
  animation: stats-item-in 520ms cubic-bezier(0.16, 1, 0.3, 1) both;

  @for $i from 1 through 4 {
    &:nth-child(#{$i}) {
      animation-delay: #{($i - 1) * 55}ms;
    }
  }

  @include tablet {
    min-width: 0;
  }

  @include mobile {
    width: 100%;
    align-items: stretch;
  }

  &--chart {
    @include tablet {
      min-width: 0;
    }

    @include mobile {
      grid-column: 1 / -1;
      align-items: stretch;
    }

    @media (max-width: 520px) {
      grid-column: auto;
    }
  }

  &--tasks {
    container-type: inline-size;
    container-name: tasks-stat;

    @include tablet {
      min-width: 0;
    }

    @include mobile {
      grid-column: 1 / -1;
    }

    @media (max-width: 520px) {
      grid-column: auto;
    }
  }

  &.league-bronze,
  &.league-silver,
  &.league-gold,
  &.league-platinum {
    .stat-item__header {
      color: var(--color-text-primary);
    }

    .stat-item__header svg {
      color: var(--league-icon, var(--color-text-muted));
    }
  }

  &.league-bronze {
    --league-icon: var(--bronze);
  }

  &.league-silver {
    --league-icon: var(--silver);
  }

  &.league-gold {
    --league-icon: var(--gold);
  }

  &.league-platinum {
    --league-icon: var(--platinum);
  }
}

.stat-item__header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
  font-weight: var(--weight-medium);
  font-size: var(--text-sm);
  color: var(--color-text-primary);

  span {
    @include text-ellipsis;
  }

  svg {
    flex-shrink: 0;
    color: var(--color-text-muted);
  }

  .stat-item__progress {
    margin-inline-start: auto;
    flex-shrink: 0;
  }
}

.stat-item__body {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;

  @include mobile {
    justify-content: center;
  }
}

.dot-track {
  display: grid;
  grid-template-columns: repeat(20, minmax(2px, 1fr));
  flex: 1;
  gap: var(--space-1);
  min-width: 0;
  padding-block: var(--space-1);
  cursor: default;

  @include mobile {
    gap: var(--space-1);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover .dot--active {
      background: color-mix(in srgb, var(--color-text-primary) 78%, transparent);
      transform: scale(1.2);
    }

    &:hover .dot:not(.dot--active) {
      background: color-mix(in srgb, var(--color-text-primary) 22%, transparent);
      transform: scale(1.05);
    }
  }
}

.dot {
  width: min(100%, 5px);
  aspect-ratio: 1;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--ui-border-color) 82%, transparent);
  opacity: 0;
  transform: scale(0.35);
  animation: stats-dot-in 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
  transition:
    background var(--transition-standard),
    transform var(--transition-standard);
  justify-self: center;

  @include mobile {
    width: min(100%, 4px);
  }

  &--active {
    background: color-mix(in srgb, var(--color-text-primary) 42%, transparent);
  }

  @for $i from 1 through 20 {
    &:nth-child(#{$i}) {
      animation-delay: #{110 + ($i * 22) - ($i * $i * 0.42)}ms;
    }
  }
}

.stat-item__progress {
  min-width: max-content;
  font-family: 'Space Grotesk', sans-serif;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  opacity: 0;
  animation: stats-value-in 220ms cubic-bezier(0.16, 1, 0.3, 1) 260ms both;
}

.task-counters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
  width: 100%;
  min-width: 0;

  @include mobile {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.task-counter {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-width: 0;
  min-height: var(--space-7);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
  border: var(--ui-border);
  font-size: var(--text-xs);
  color: var(--color-text-primary);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard),
    transform var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      transform: translateY(-1px);
    }

    &:hover:not(.task-counter--done) {
      background: color-mix(in srgb, var(--color-text-primary) 8%, var(--color-surface-2));
      border-color: color-mix(in srgb, var(--color-text-primary) 18%, transparent);
    }

    &.task-counter--done:hover {
      filter: brightness(1.06);
    }
  }

  &--done {
    background: var(--color-accent);
    border-color: transparent;
    color: var(--color-bg);
  }
}

.task-counter__label {
  min-width: 0;
  font-weight: var(--weight-semibold);
}

.task-counter__value {
  min-width: 0;
  font-family: 'Space Grotesk', var(--font-sans);
  font-weight: var(--weight-medium);
  font-variant-numeric: tabular-nums;
}

.mini-chart {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  width: 100%;
  min-height: var(--space-12);
  overflow: visible;
  animation: chart-fade-in 260ms ease-out both;

  @include mobile {
    min-height: var(--space-14);
  }
}

.chart-summary {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);

  @include mobile {
    justify-content: center;
  }
}

.activity-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  align-items: end;
  gap: var(--space-1);
  width: 100%;
  min-height: var(--space-11);
  overflow: visible;

  @include mobile {
    min-height: var(--space-12);
    gap: var(--space-1);
  }
}

.activity-day {
  position: relative;
  display: grid;
  grid-template-rows: var(--space-8) auto;
  gap: var(--space-1);
  justify-items: center;
  min-width: 0;
  overflow: visible;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  font: inherit;

  @include mobile {
    grid-template-rows: var(--space-10) auto;
  }

  &:hover,
  &:focus-visible {
    outline: none;

    .activity-track {
      background: color-mix(in srgb, var(--color-text-primary) 12%, transparent);
    }

    .activity-fill {
      opacity: 1;
      transform: scaleY(1.08);
    }

    .activity-label {
      color: var(--color-text-primary);
    }

    .activity-tooltip {
      opacity: 1;
      transform: translate(-50%, -4px);
      visibility: visible;
    }
  }

  &.active {
    color: var(--color-text-primary);
  }
}

.activity-day.active .activity-label {
  color: var(--color-text-primary);
}

.activity-track {
  position: relative;
  display: flex;
  align-items: end;
  justify-content: center;
  width: 100%;
  max-width: 10px;
  height: var(--space-8);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--ui-border-color) 38%, transparent);
  transition: background var(--transition-standard);

  @include mobile {
    max-width: 12px;
    height: var(--space-10);
  }
}

.activity-fill {
  width: 100%;
  min-height: var(--space-1);
  border-radius: inherit;
  background: var(--color-accent);
  opacity: 0.74;
  transform-origin: bottom;
  transition:
    height var(--transition-standard),
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.activity-day.empty .activity-fill {
  background: var(--ui-border-color);
}

.activity-label {
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold, 700);
  line-height: 1;
  color: var(--color-text-muted);
}

.activity-tooltip {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  z-index: 30;
  box-sizing: border-box;
  width: max-content;
  max-width: none;
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background-color: var(--glass-surface, rgba(17, 24, 39, 0.92));
  background-clip: padding-box;
  box-shadow: var(--glass-shadow, none);
  backdrop-filter: var(--glass-filter, blur(18px) saturate(1.2));
  -webkit-backdrop-filter: var(--glass-filter, blur(18px) saturate(1.2));
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  white-space: nowrap;
  writing-mode: horizontal-tb;
  overflow: visible;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, 0);
  transition:
    opacity var(--transition-standard),
    visibility var(--transition-standard),
    transform var(--transition-standard);
  visibility: hidden;
}

.league-bronze,
.league-silver,
.league-gold,
.league-platinum {
  color: var(--color-text-primary);

  svg {
    color: var(--league-icon, var(--color-text-muted));
  }
}

.league-bronze {
  --league-icon: var(--bronze);
}
.league-silver {
  --league-icon: var(--silver);
}
.league-gold {
  --league-icon: var(--gold);
}
.league-platinum {
  --league-icon: var(--platinum);
}

@keyframes chart-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes stats-item-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes stats-dot-in {
  from {
    opacity: 0;
    transform: scale(0.35);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes stats-value-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stat-item {
    animation: none;
  }

  .dot,
  .stat-item__progress {
    opacity: 1;
    transform: none;
    animation: none;
  }

  .mini-chart {
    animation: none;
  }
}

/* Тап-таргеты на тач-устройствах: вид кнопок и полосы не меняется. */
@media (pointer: coarse), (max-width: 767px) {
  .stats-hit-area {
    height: var(--touch-target);
  }

  .stats-collapse-button {
    width: var(--touch-target);
    height: var(--touch-target);
    margin: calc((var(--touch-target) - var(--control-icon-size)) / -2);
  }

  .stats-collapsed-toggle {
    position: relative;

    &::after {
      position: absolute;
      inset-block: calc((var(--touch-target) - var(--space-9)) / -2);
      inset-inline: 0;
      content: '';
    }
  }
}

/* Дни недели: семь колонок по 44px в узкую ширину не влезают, поэтому на
   мобильном забираем зазор между ними — ячейка растёт с 43 до 46px (390). */
@include mobile {
  .activity-days {
    gap: 0;
  }
}

@include narrow {
  /* В rect день недели остаётся ~42px: 7 × 44 = 308px не влезает в ~295px
     внутренней ширины. Цель добирается псевдоэлементом до ~46px, палец
     попадает — это не регресс, а предел текущих отступов страницы. */
  .activity-day::after {
    position: absolute;
    inset: 0 calc(var(--space-1) / -2);
    content: '';
  }
}

</style>
