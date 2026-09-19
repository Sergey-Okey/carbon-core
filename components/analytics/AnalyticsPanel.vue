<template>
  <section class="analytics" aria-label="Аналитика" data-tour="analytics-page">
    <div
      class="analytics-grid page-enter-stack"
      :class="{ 'is-reordering': Boolean(dragWidgetId) }"
    >
      <AnalyticsWidgetShell
        title="Выполнения"
        subtitle="Сколько закрыто по дням периода"
        :icon="Activity"
        :span="8"
        enter="fade-up"
        :style="tileStyle('activity')"
        :dragging="isDragging('activity')"
        :drop-target="isDrop('activity')"
        drag-label="Перетащить виджет выполнений"
        v-bind="dragHandlers('activity')"
      >
        <template #aside>
          <span class="trend" :class="activityTrend.dir">{{ activityTrend.label }}</span>
        </template>
        <AnalyticsLineChart
          v-model="rangeDays"
          :series="activitySeries"
          :empty="!hasActivityData"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Часы пик"
        subtitle="В какое время больше всего закрытий"
        :icon="Clock"
        :span="4"
        enter="slide-left"
        :style="tileStyle('hours')"
        :dragging="isDragging('hours')"
        :drop-target="isDrop('hours')"
        drag-label="Перетащить виджет часов"
        v-bind="dragHandlers('hours')"
      >
        <AnalyticsHourBarChart :items="hourBarStats" :empty="!hourBarStats.length" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Направления"
        subtitle="Сводка по веткам и этапам"
        :icon="Target"
        :span="4"
        enter="scale-pop"
        :style="tileStyle('focus')"
        :dragging="isDragging('focus')"
        :drop-target="isDrop('focus')"
        drag-label="Перетащить виджет направлений"
        v-bind="dragHandlers('focus')"
      >
        <AnalyticsNestedArcs
          :key="progressArcsKey"
          :arcs="nestedArcs"
          :score="progressScore"
          :empty="!nestedArcs.length"
          empty-hint="Закройте задачи и этапы — дуги появятся здесь"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Категории"
        subtitle="Доля типов задач"
        :icon="LayoutGrid"
        :aside="`${analyticsTasks.length}`"
        :span="4"
        enter="spin-soft"
        :style="tileStyle('categories')"
        :dragging="isDragging('categories')"
        :drop-target="isDrop('categories')"
        drag-label="Перетащить виджет категорий"
        v-bind="dragHandlers('categories')"
      >
        <AnalyticsCategoryChart
          :items="categoryItems"
          :empty="!analyticsTasks.length"
          empty-title="Нет задач"
          empty-hint="Добавьте задачи — появится структура категорий"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Баланс"
        subtitle="Радар: фокус, привычки, задачи"
        :icon="Radar"
        :span="4"
        enter="expand-blur"
        :style="tileStyle('radar')"
        :dragging="isDragging('radar')"
        :drop-target="isDrop('radar')"
        drag-label="Перетащить радар"
        v-bind="dragHandlers('radar')"
      >
        <AnalyticsRadarChart
          :items="radarItems"
          :empty="focusScore === 0 && !analyticsTasks.length"
        />
      </AnalyticsWidgetShell>

      <div
        class="analytics-stack"
        :class="{
          'is-dragging': isDragging('habits'),
          'is-drop-target': isDrop('habits'),
        }"
        :style="tileStyle('habits')"
        @dragover.prevent="onTileDragOver('habits')"
        @dragenter.prevent="onTileDragEnter('habits')"
        @dragleave="onTileDragLeave('habits', $event)"
        @drop.prevent="onTileDrop('habits')"
      >
        <AnalyticsWidgetShell
          title="Привычки"
          :subtitle="habitsSubtitle"
          :icon="Flame"
          :span="1"
          fluid
          enter="bounce-in"
          :dragging="false"
          :drop-target="false"
          drag-label="Перетащить блок привычек"
          v-bind="dragHandlers('habits')"
        >
          <AnalyticsHeroProgress
            :value="activeHabitsToday"
            unit="закрыто"
            :progress="habitsProgress"
            :metrics="habitMetrics"
            :empty="!habitsCount"
            empty-title="Нет привычек"
            empty-hint="Создайте привычки — прогресс появится здесь"
          />
        </AnalyticsWidgetShell>

        <AnalyticsWidgetShell
          title="Голограмма"
          subtitle="Пульс активности за период"
          :icon="Sparkles"
          :span="1"
          fluid
          enter="expand-blur"
          :draggable="false"
        >
          <AnalyticsHologram
            :series="activitySeries"
            :metrics="hologramMetrics"
            :empty="!hasActivityData && focusScore === 0"
          />
        </AnalyticsWidgetShell>
      </div>

      <AnalyticsWidgetShell
        title="День"
        subtitle="Привычки закрытые сегодня"
        :icon="CheckCircle2"
        :span="4"
        enter="fade-up"
        :style="tileStyle('habitToday')"
        :dragging="isDragging('habitToday')"
        :drop-target="isDrop('habitToday')"
        drag-label="Перетащить виджет дня"
        v-bind="dragHandlers('habitToday')"
      >
        <AnalyticsHabitToday :items="habitStats" :empty="!habitsCount" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Ритм"
        subtitle="Стрик привычек за неделю"
        :icon="CalendarRange"
        :span="4"
        enter="slide-left"
        :style="tileStyle('habitWeek')"
        :dragging="isDragging('habitWeek')"
        :drop-target="isDrop('habitWeek')"
        drag-label="Перетащить ритм привычек"
        v-bind="dragHandlers('habitWeek')"
      >
        <AnalyticsHabitWeek
          :days="habitWeekDays"
          :streak="habitBestStreak.current"
          :best="habitBestStreak.longest"
          :empty="!habitsCount"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Состав"
        subtitle="Доли привычек в отметках"
        :icon="PieChart"
        :span="4"
        enter="scale-pop"
        :style="tileStyle('habitMix')"
        :dragging="isDragging('habitMix')"
        :drop-target="isDrop('habitMix')"
        drag-label="Перетащить состав привычек"
        v-bind="dragHandlers('habitMix')"
      >
        <AnalyticsHabitMix :items="habitMixItems" :empty="!habitMixItems.length" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Динамика"
        subtitle="Отметки привычек по дням"
        :icon="TrendingUp"
        :span="8"
        enter="wipe-up"
        :style="tileStyle('habitTrend')"
        :dragging="isDragging('habitTrend')"
        :drop-target="isDrop('habitTrend')"
        drag-label="Перетащить динамику привычек"
        v-bind="dragHandlers('habitTrend')"
      >
        <AnalyticsHabitTrend
          :series="habitTrendSeries"
          :empty="!habitTrendSeries.some((day) => day.count > 0)"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Лидеры"
        subtitle="Привычки с самым длинным стриком"
        :icon="ListOrdered"
        :span="4"
        enter="slide-right"
        :style="tileStyle('habitTop')"
        :dragging="isDragging('habitTop')"
        :drop-target="isDrop('habitTop')"
        drag-label="Перетащить лидеров привычек"
        v-bind="dragHandlers('habitTop')"
      >
        <AnalyticsHabitTop :items="habitTopList" :empty="!habitTopList.length" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Тепловая карта"
        subtitle="Плотность активности за 30 дней"
        :icon="CalendarDays"
        :span="4"
        enter="wipe-up"
        :style="tileStyle('heatmap')"
        :dragging="isDragging('heatmap')"
        :drop-target="isDrop('heatmap')"
        drag-label="Перетащить тепловую карту"
        v-bind="dragHandlers('heatmap')"
      >
        <AnalyticsHeatmap :days="heatmapDays" :empty="!hasHeatmapData" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Теги"
        subtitle="Какие метки встречаются чаще"
        :icon="Tags"
        :span="4"
        enter="slide-right"
        :style="tileStyle('tags')"
        :dragging="isDragging('tags')"
        :drop-target="isDrop('tags')"
        drag-label="Перетащить гистограмму тегов"
        v-bind="dragHandlers('tags')"
      >
        <AnalyticsTagChart
          :items="tagStats"
          :empty="!tagStats.length"
          empty-title="Нет тегов"
          empty-hint="Добавьте теги к задачам — здесь появится гистограмма"
        />
      </AnalyticsWidgetShell>
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  Activity,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  LayoutGrid,
  ListOrdered,
  PieChart,
  Radar,
  Sparkles,
  Tags,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-vue-next'
import type { AnalyticsWidgetId } from '~/stores/ui.store'

const uiStore = useUIStore()
const rangeDays = computed({
  get: () => uiStore.analyticsRangeDays,
  set: (value: 7 | 14 | 30) => uiStore.setAnalyticsRangeDays(value),
})

const {
  activitySeries,
  heatmapDays,
  periodAverage,
  activityTrend,
  hasActivityData,
  hasHeatmapData,
  currentStreak,
  longestStreak,
  hourBarStats,
  taskTypeStats,
  habitsCount,
  habitStats,
  activeHabitsToday,
  habitWeekDays,
  habitTrendSeries,
  habitMixItems,
  habitTopList,
  focusMetrics,
  focusScore,
  branchesProgressScore,
  topBranchStats,
  tagStats,
  analyticsTasks,
} = useAnalyticsMetrics(rangeDays)

const dragWidgetId = ref<AnalyticsWidgetId | null>(null)
const dropTargetId = ref<AnalyticsWidgetId | null>(null)

const WIDGET_HEIGHT = 500

const nestedArcs = computed(() => {
  const branches = topBranchStats.value.slice(0, 4)
  if (branches.length) {
    return branches.map((branch) => ({
      key: branch.id,
      label: branch.name,
      percent: branch.progress,
      done: branch.done,
      total: Math.max(branch.total, 1),
      color: branch.color,
    }))
  }
  if (!analyticsTasks.value.length && !hasActivityData.value) return []
  return focusMetrics.value.slice(0, 4).map((metric) => ({
    key: metric.key,
    label: metric.label,
    percent: metric.value,
    done: metric.value,
    total: 100,
    color: 'var(--accent)',
  }))
})

const progressScore = computed(() => {
  if (topBranchStats.value.length) return branchesProgressScore.value
  return focusScore.value
})

const progressArcsKey = computed(() =>
  nestedArcs.value.map((arc) => arc.key).join('|')
)

const categoryItems = computed(() =>
  taskTypeStats.value
    .filter((item) => item.count > 0)
    .map((item) => ({
      key: item.key,
      label: item.label,
      value: item.count,
    }))
)

const radarItems = computed(() =>
  focusMetrics.value.map((metric) => ({
    key: metric.key,
    label: metric.label,
    value: metric.value,
  }))
)

const habitsProgress = computed(() =>
  habitsCount.value
    ? Math.round((activeHabitsToday.value / habitsCount.value) * 100)
    : 0
)

const habitsSubtitle = computed(
  () => `${activeHabitsToday.value} из ${habitsCount.value} сегодня`
)

const habitMetrics = computed(() => [
  {
    key: 'avg',
    label: '/день',
    value: periodAverage.value,
    icon: Zap,
  },
  {
    key: 'streak',
    label: 'стрик',
    value: currentStreak.value,
    icon: Flame,
  },
  {
    key: 'best',
    label: 'рекорд',
    value: longestStreak.value,
    icon: Crown,
  },
])

const habitBestStreak = computed(() => {
  let current = 0
  let longest = 0
  for (const habit of habitStats.value) {
    current = Math.max(current, habit.streak)
    longest = Math.max(longest, habit.longest)
  }
  return { current, longest }
})

const hologramMetrics = computed(() =>
  focusMetrics.value.slice(0, 4).map((metric) => ({
    key: metric.key,
    label: metric.label,
    value: metric.value,
  }))
)

function widgetOrderIndex(id: AnalyticsWidgetId) {
  const index = uiStore.analyticsWidgetOrder.indexOf(id)
  return index === -1 ? 99 : index
}

function tileStyle(id: AnalyticsWidgetId) {
  return {
    order: widgetOrderIndex(id),
    '--tile-h': `${WIDGET_HEIGHT}px`,
    '--enter-delay': `${widgetOrderIndex(id) * 55}ms`,
  }
}

function isDragging(id: AnalyticsWidgetId) {
  return dragWidgetId.value === id
}

function isDrop(id: AnalyticsWidgetId) {
  return dropTargetId.value === id && dragWidgetId.value !== id
}

function dragHandlers(id: AnalyticsWidgetId) {
  return {
    onDragstart: (event: DragEvent) => onTileDragStart(id, event),
    onDragend: onTileDragEnd,
    onDragover: () => onTileDragOver(id),
    onDragenter: () => onTileDragEnter(id),
    onDragleave: (event: DragEvent) => onTileDragLeave(id, event),
    onDrop: () => onTileDrop(id),
  }
}

function onTileDragStart(id: AnalyticsWidgetId, event: DragEvent) {
  dragWidgetId.value = id
  dropTargetId.value = null
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', id)
  const tile =
    (event.currentTarget as HTMLElement | null)?.closest('.analytics-stack') ||
    (event.currentTarget as HTMLElement | null)?.closest('.widget-shell')
  if (tile instanceof HTMLElement) {
    const rect = tile.getBoundingClientRect()
    event.dataTransfer.setDragImage(tile, Math.min(36, rect.width / 4), 24)
  }
}

function onTileDragOver(id: AnalyticsWidgetId) {
  if (!dragWidgetId.value || dragWidgetId.value === id) return
  dropTargetId.value = id
}

function onTileDragEnter(id: AnalyticsWidgetId) {
  if (!dragWidgetId.value || dragWidgetId.value === id) return
  dropTargetId.value = id
}

function onTileDragLeave(id: AnalyticsWidgetId, event: DragEvent) {
  const related = event.relatedTarget as Node | null
  const current = event.currentTarget as HTMLElement | null
  if (current && related && current.contains(related)) return
  if (dropTargetId.value === id) dropTargetId.value = null
}

function onTileDrop(id: AnalyticsWidgetId) {
  if (dragWidgetId.value) {
    uiStore.swapAnalyticsWidgets(dragWidgetId.value, id)
  }
  dragWidgetId.value = null
  dropTargetId.value = null
}

function onTileDragEnd() {
  dragWidgetId.value = null
  dropTargetId.value = null
}
</script>

<style scoped lang="scss">
.analytics {
  display: grid;
  gap: var(--panel-gap);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  user-select: none;
  -webkit-user-select: none;
}

.analytics-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-flow: dense;
  gap: var(--panel-gap);
  width: 100%;
  align-items: start;

  &.is-reordering :deep(.widget-shell:not(.is-dragging):not(.is-drop-target)),
  &.is-reordering .analytics-stack:not(.is-dragging):not(.is-drop-target) {
    opacity: 0.72;
  }

  :deep(.widget-shell[class*='enter-']) {
    animation-delay: var(--enter-delay, 0ms);
  }
}

.analytics-stack {
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
  box-sizing: border-box;
  grid-column: span 4;
  height: var(--tile-h, 500px);
  min-width: 0;
  transition:
    outline-color var(--transition-standard),
    opacity var(--transition-standard);

  &.is-dragging {
    opacity: 0.45;
  }

  &.is-drop-target {
    outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
    outline-offset: 2px;
    border-radius: var(--radius-lg);
  }
}

.trend {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);

  &.up {
    color: var(--accent);
  }

  &.down {
    color: var(--color-error);
  }

  &.flat {
    color: var(--color-text-secondary);
  }
}

@media (max-width: 1100px) {
  .analytics-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-3);
  }

  .analytics-stack {
    grid-column: span 3;
    height: 380px;
  }
}

@media (max-width: 767px) {
  .analytics {
    gap: var(--panel-gap);
  }

  .analytics-grid {
    grid-template-columns: 1fr;
    gap: var(--panel-gap);
  }

  .analytics-stack {
    grid-column: span 1;
    height: auto;
    min-height: 0;
    gap: var(--panel-gap);
  }
}

@media (max-width: 420px) {
  .analytics,
  .analytics-grid {
    gap: var(--panel-gap);
  }
}
</style>
