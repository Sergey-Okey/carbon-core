<template>
  <section class="analytics" aria-label="Аналитика" data-tour="analytics-page">
    <div class="analytics__toolbar">
      <AppSegmentedControl
        class="analytics__filters"
        v-model="activeFilter"
        :options="FILTERS"
        label="Категории виджетов"
      />
      <AppSegmentedControl
        class="analytics__period"
        :model-value="String(rangeDays)"
        :options="PERIODS"
        label="Период аналитики"
        @update:model-value="selectPeriod"
      />
      <AppButton
        class="analytics__add"
        aria-label="Управление виджетами"
        aria-haspopup="dialog"
        :aria-expanded="menuOpen"
        @click="menuOpen = true"
      >
        <Plus :size="16" aria-hidden="true" />
        <span>Виджеты</span>
      </AppButton>
    </div>

    <AppModal v-if="menuOpen" title="Виджеты" size="sm" editor :editor-icon="LayoutGrid" @close="menuOpen = false">
      <div class="analytics__menu" role="group" aria-label="Видимость виджетов">
        <AppButton
          v-for="widget in WIDGETS"
          :key="widget.id"
          variant="ghost"
          size="sm"
          class="analytics__menu-item"
          :aria-label="getWidgetVisibilityLabel(widget.id)"
          @click="toggleWidget(widget.id)"
        >
          <span class="analytics__menu-icon" aria-hidden="true">
            <component :is="widget.icon" :size="16" />
          </span>
          <span class="analytics__menu-copy">
            <span>{{ widget.title }}</span>
            <small>{{ widget.description }}</small>
          </span>
          <component :is="settings.hiddenWidgets.includes(widget.id) ? Plus : Minus" :size="16" class="analytics__menu-action" aria-hidden="true" />
        </AppButton>
      </div>
    </AppModal>

    <EmptyState
      v-if="!hasVisibleWidgets"
      class="analytics__empty-state"
      title="В этой категории нет виджетов"
      description="Верните скрытые виджеты или выберите другую категорию."
      :icon="Sparkles"
    >
      <template #action>
        <AppButton type="button" variant="secondary" size="sm" @click="showAllWidgets">
          {{ activeFilter === 'all' ? 'Добавить виджет' : 'Показать все' }}
        </AppButton>
      </template>
    </EmptyState>
    <div
      id="analytics-widgets"
      class="analytics-grid page-enter-stack"
      :class="{ 'is-reordering': Boolean(dragWidgetId) }"
    >
      <AnalyticsWidgetShell
        :title="widgetLabel('activity')"
        :compact-empty="!hasActivityData"
        :subtitle="widgetHint('activity')"
        :icon="Activity"
        :span="8"
        enter="fade-up"
        v-if="isWidgetVisible('activity')"
        hideable
        @hide="settings.hideWidget('activity')"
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
          :days="rangeDays"
          :series="activitySeries"
          :empty="!hasActivityData"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('hours')"
        :compact-empty="!hourBarStats.length"
        :subtitle="widgetHint('hours')"
        :icon="Clock"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('hours')"
        hideable
        @hide="settings.hideWidget('hours')"
        :style="tileStyle('hours')"
        :dragging="isDragging('hours')"
        :drop-target="isDrop('hours')"
        drag-label="Перетащить виджет часов"
        v-bind="dragHandlers('hours')"
      >
        <AnalyticsHourBarChart :items="hourBarStats" :empty="!hourBarStats.length" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('focus')"
        :compact-empty="!directionArcs.length"
        :subtitle="widgetHint('focus')"
        :icon="Target"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('focus')"
        hideable
        @hide="settings.hideWidget('focus')"
        :style="tileStyle('focus')"
        :dragging="isDragging('focus')"
        :drop-target="isDrop('focus')"
        drag-label="Перетащить виджет направлений"
        v-bind="dragHandlers('focus')"
      >
        <AnalyticsDirectionProgress
          :key="directionArcsKey"
          :arcs="directionArcs"
          :score="progressScore"
          :empty="!directionArcs.length"
          empty-hint="Закройте задачи и этапы — дуги появятся здесь"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('categories')"
        :compact-empty="!analyticsTasks.length"
        :subtitle="widgetHint('categories')"
        :icon="LayoutGrid"
        :aside="`${analyticsTasks.length}`"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('categories')"
        hideable
        @hide="settings.hideWidget('categories')"
        :style="tileStyle('categories')"
        :dragging="isDragging('categories')"
        :drop-target="isDrop('categories')"
        drag-label="Перетащить виджет категорий"
        v-bind="dragHandlers('categories')"
      >
        <AnalyticsCategoryDistribution
          :items="categoryItems"
          :empty="!analyticsTasks.length"
          empty-title="Нет задач"
          empty-hint="Добавьте задачи — появится структура категорий"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('radar')"
        :compact-empty="focusScore === 0 && !analyticsTasks.length"
        :subtitle="widgetHint('radar')"
        :icon="Radar"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('radar')"
        hideable
        @hide="settings.hideWidget('radar')"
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
        v-if="isWidgetVisible('habits')"
        hideable
        @hide="settings.hideWidget('habits')"
        :style="tileStyle('habits')"
        @dragover.prevent="onTileDragOver('habits')"
        @dragenter.prevent="onTileDragEnter('habits')"
        @dragleave="onTileDragLeave('habits', $event)"
        @drop.prevent="onTileDrop('habits')"
      >
        <AnalyticsWidgetShell
          :title="widgetLabel('habits')"
          :subtitle="habitsSubtitle"
          :icon="Flame"
          :span="1"
          fluid
          enter="fade-up"
          :dragging="false"
          :drop-target="false"
          drag-label="Перетащить блок привычек"
          v-bind="dragHandlers('habits')"
        >
          <AnalyticsDailyProgress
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
          title="Пульс активности"
          subtitle="Активность за период"
          :icon="Sparkles"
          :span="1"
          fluid
          enter="fade-up"
          :draggable="false"
        >
          <AnalyticsActivityPulse
            :series="activitySeries"
            :metrics="activityMetrics"
            :empty="!hasActivityData && focusScore === 0"
          />
        </AnalyticsWidgetShell>
      </div>

      <AnalyticsWidgetShell
        :title="widgetLabel('habitToday')"
        :compact-empty="!habitsCount"
        :subtitle="widgetHint('habitToday')"
        :icon="CheckCircle2"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('habitToday')"
        hideable
        @hide="settings.hideWidget('habitToday')"
        :style="tileStyle('habitToday')"
        :dragging="isDragging('habitToday')"
        :drop-target="isDrop('habitToday')"
        drag-label="Перетащить виджет дня"
        v-bind="dragHandlers('habitToday')"
      >
        <AnalyticsHabitToday :items="habitStats" :empty="!habitsCount" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('habitWeek')"
        :compact-empty="!habitsCount"
        :subtitle="widgetHint('habitWeek')"
        :icon="CalendarRange"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('habitWeek')"
        hideable
        @hide="settings.hideWidget('habitWeek')"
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
        :title="widgetLabel('habitMix')"
        :compact-empty="!habitMixItems.length"
        :subtitle="widgetHint('habitMix')"
        :icon="PieChart"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('habitMix')"
        hideable
        @hide="settings.hideWidget('habitMix')"
        :style="tileStyle('habitMix')"
        :dragging="isDragging('habitMix')"
        :drop-target="isDrop('habitMix')"
        drag-label="Перетащить состав привычек"
        v-bind="dragHandlers('habitMix')"
      >
        <AnalyticsHabitMix :items="habitMixItems" :empty="!habitMixItems.length" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('habitTrend')"
        :compact-empty="!habitTrendSeries.some((day) => day.count > 0)"
        :subtitle="widgetHint('habitTrend')"
        :icon="TrendingUp"
        :span="8"
        enter="fade-up"
        v-if="isWidgetVisible('habitTrend')"
        hideable
        @hide="settings.hideWidget('habitTrend')"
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
        :title="widgetLabel('habitTop')"
        :compact-empty="!habitTopList.length"
        :subtitle="widgetHint('habitTop')"
        :icon="ListOrdered"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('habitTop')"
        hideable
        @hide="settings.hideWidget('habitTop')"
        :style="tileStyle('habitTop')"
        :dragging="isDragging('habitTop')"
        :drop-target="isDrop('habitTop')"
        drag-label="Перетащить лидеров привычек"
        v-bind="dragHandlers('habitTop')"
      >
        <AnalyticsHabitTop :items="habitTopList" :empty="!habitTopList.length" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('heatmap')"
        :compact-empty="!hasHeatmapData"
        :subtitle="widgetHint('heatmap')"
        :icon="CalendarDays"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('heatmap')"
        hideable
        @hide="settings.hideWidget('heatmap')"
        :style="tileStyle('heatmap')"
        :dragging="isDragging('heatmap')"
        :drop-target="isDrop('heatmap')"
        drag-label="Перетащить тепловую карту"
        v-bind="dragHandlers('heatmap')"
      >
        <AnalyticsHeatmap :days="heatmapDays" :empty="!hasHeatmapData" />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        :title="widgetLabel('tags')"
        :compact-empty="!tagStats.length"
        :subtitle="widgetHint('tags')"
        :icon="Tags"
        :span="4"
        enter="fade-up"
        v-if="isWidgetVisible('tags')"
        hideable
        @hide="settings.hideWidget('tags')"
        :style="tileStyle('tags')"
        :dragging="isDragging('tags')"
        :drop-target="isDrop('tags')"
        drag-label="Перетащить гистограмму тегов"
        v-bind="dragHandlers('tags')"
      >
        <AnalyticsTagDistribution
          :items="tagStats"
          :empty="!tagStats.length"
          empty-title="Нет тегов"
          empty-hint="Добавьте теги к задачам — здесь появится гистограмма"
        />
      </AnalyticsWidgetShell>
    </div>
    <AppButton
      v-if="extraWidgets > 0"
      type="button"
      variant="secondary"
      class="analytics__more"
      aria-controls="analytics-widgets"
      :aria-expanded="expanded"
      :aria-label="expanded ? 'Свернуть список виджетов' : 'Показать ещё ' + extraWidgets"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Свернуть' : 'Ещё ' + extraWidgets }}
    </AppButton>
  </section>
</template>

<script setup lang="ts">
import Activity from 'lucide-vue-next/dist/esm/icons/activity.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import CalendarRange from 'lucide-vue-next/dist/esm/icons/calendar-range.js'
import Minus from 'lucide-vue-next/dist/esm/icons/minus.js'
import CheckCircle2 from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import Clock from 'lucide-vue-next/dist/esm/icons/clock.js'
import Crown from 'lucide-vue-next/dist/esm/icons/crown.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import ListOrdered from 'lucide-vue-next/dist/esm/icons/list-ordered.js'
import PieChart from 'lucide-vue-next/dist/esm/icons/chart-pie.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Radar from 'lucide-vue-next/dist/esm/icons/radar.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import Tags from 'lucide-vue-next/dist/esm/icons/tags.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import TrendingUp from 'lucide-vue-next/dist/esm/icons/trending-up.js'
import Zap from 'lucide-vue-next/dist/esm/icons/zap.js'
import { useMediaQuery } from '@vueuse/core'
import { MOBILE_VIEWPORT_MEDIA } from '~/utils/mobileViewport'
import type { AnalyticsWidgetId } from '~/stores/ui.store'

const uiStore = useUIStore()

const settings = useSettingsStore()

const isMobileSheet = useMediaQuery(MOBILE_VIEWPORT_MEDIA)

const WIDGETS = [
  { id: 'activity', title: 'Выполнения', description: 'Сколько задач закрыто по дням', icon: Activity , category: 'tasks' },
  { id: 'hours', title: 'Часы пик', description: 'В какое время больше закрытий', icon: Clock , category: 'time' },
  { id: 'focus', title: 'Направления', description: 'Сводка по веткам и этапам', icon: Target , category: 'boards' },
  { id: 'categories', title: 'Категории', description: 'Доля типов задач', icon: LayoutGrid , category: 'tasks' },
  { id: 'radar', title: 'Радар', description: 'Баланс направлений', icon: Radar , category: 'boards' },
  { id: 'habits', title: 'Привычки', description: 'Общий обзор привычек', icon: Flame , category: 'habits' },
  { id: 'habitToday', title: 'Привычки сегодня', description: 'Что закрыто за день', icon: CheckCircle2 , category: 'habits' },
  { id: 'habitWeek', title: 'Привычки за неделю', description: 'Ритм за семь дней', icon: CalendarDays , category: 'habits' },
  { id: 'habitMix', title: 'Смесь привычек', description: 'Доля каждой привычки', icon: PieChart , category: 'habits' },
  { id: 'habitTrend', title: 'Тренд привычек', description: 'Отметки по дням', icon: TrendingUp , category: 'habits' },
  { id: 'habitTop', title: 'Топ привычек', description: 'Самые длинные серии', icon: Crown , category: 'habits' },
  { id: 'heatmap', title: 'Тепловая карта', description: 'Активность за 30 дней', icon: CalendarRange , category: 'time' },
  { id: 'tags', title: 'Теги', description: 'Разбивка по тегам', icon: Tags , category: 'tags' },
] as const

function widgetMeta(id: AnalyticsWidgetId) {
  return WIDGETS.find((widget) => widget.id === id)
}

function widgetLabel(id: AnalyticsWidgetId) {
  return widgetMeta(id)?.title ?? ''
}

function widgetHint(id: AnalyticsWidgetId) {
  return widgetMeta(id)?.description ?? ''
}

const menuOpen = ref(false)

const hasVisibleWidgets = computed(() =>
  WIDGETS.some((widget) => isWidgetVisible(widget.id)),
)

const FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'tasks', label: 'Задачи' },
  { value: 'habits', label: 'Привычки' },
  { value: 'boards', label: 'Доски' },
  { value: 'time', label: 'Время' },
  { value: 'tags', label: 'Теги' },
]

const PERIODS = [
  { value: '7', label: '7 дней' },
  { value: '14', label: '14 дней' },
  { value: '30', label: '30 дней' },
]

const activeFilter = ref('all')

function showAllWidgets() {
  if (activeFilter.value !== 'all') {
    activeFilter.value = 'all'
    return
  }
  menuOpen.value = true
}

const mobileLimit = 3
const expanded = ref(false)
const availableWidgets = computed(() =>
  uiStore.analyticsWidgetOrder.filter((id) => !settings.hiddenWidgets.includes(id)),
)
const extraWidgets = computed(() =>
  isMobileSheet.value && activeFilter.value === 'all'
    ? Math.max(0, availableWidgets.value.length - mobileLimit)
    : 0,
)

function isWidgetVisible(id: string) {
  if (settings.hiddenWidgets.includes(id)) return false
  if (activeFilter.value === 'all') {
    return expanded.value || !extraWidgets.value ||
      availableWidgets.value.slice(0, mobileLimit).some((item) => item === id)
  }
  return WIDGETS.find((widget) => widget.id === id)?.category === activeFilter.value
}

function getWidgetVisibilityLabel(id: AnalyticsWidgetId) {
  const action = settings.hiddenWidgets.includes(id) ? 'Показать' : 'Скрыть'
  return `${action} виджет «${widgetLabel(id)}»`
}

function toggleWidget(id: AnalyticsWidgetId) {
  if (!settings.hiddenWidgets.includes(id)) {
    settings.hideWidget(id)
    return
  }
  settings.showWidget(id)
  if (activeFilter.value !== 'all' && widgetMeta(id)?.category !== activeFilter.value) {
    activeFilter.value = 'all'
  }
  if (extraWidgets.value && !isWidgetVisible(id)) expanded.value = true
}
const rangeDays = computed({
  get: () => uiStore.analyticsRangeDays,
  set: (value: 7 | 14 | 30) => uiStore.setAnalyticsRangeDays(value),
})

function selectPeriod(value: string) {
  const days = Number(value)
  if (days === 7 || days === 14 || days === 30) rangeDays.value = days
}

const {
  activitySeries,
  heatmapDays,
  activityTrend,
  hasActivityData,
  hasHeatmapData,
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

const directionArcs = computed(() => {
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
    countKind: 'score' as const,
    color: 'var(--accent)',
  }))
})

const progressScore = computed(() => {
  if (topBranchStats.value.length) return branchesProgressScore.value
  return focusScore.value
})

const directionArcsKey = computed(() =>
  directionArcs.value.map((arc) => arc.key).join('|')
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

const habitBestStreak = computed(() => {
  let current = 0
  let longest = 0
  for (const habit of habitStats.value) {
    current = Math.max(current, habit.streak)
    longest = Math.max(longest, habit.longest)
  }
  return { current, longest }
})

const habitMetrics = computed(() => [
  {
    key: 'avg',
    label: '/день',
    value: (habitTrendSeries.value.reduce((sum, day) => sum + day.count, 0) /
      Math.max(habitTrendSeries.value.length, 1)).toFixed(1),
    icon: Zap,
  },
  {
    key: 'streak',
    label: 'стрик',
    value: habitBestStreak.value.current,
    icon: Flame,
  },
  {
    key: 'best',
    label: 'рекорд',
    value: habitBestStreak.value.longest,
    icon: Crown,
  },
])

const activityMetrics = computed(() =>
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
    '--enter-delay': `${Math.min(widgetOrderIndex(id), 4) * 35}ms`,
  }
}

function isDragging(id: AnalyticsWidgetId) {
  return dragWidgetId.value === id
}

function isDrop(id: AnalyticsWidgetId) {
  return dropTargetId.value === id && dragWidgetId.value !== id
}

function dragHandlers(id: AnalyticsWidgetId) {
  const visible = visibleWidgetOrder()
  const index = visible.indexOf(id)
  return {
    onDragstart: (event: DragEvent) => onTileDragStart(id, event),
    onDragend: onTileDragEnd,
    onDragover: () => onTileDragOver(id),
    onDragenter: () => onTileDragEnter(id),
    onDragleave: (event: DragEvent) => onTileDragLeave(id, event),
    onDrop: () => onTileDrop(id),
    canMoveUp: index > 0,
    canMoveDown: index >= 0 && index < visible.length - 1,
    onMoveUp: () => moveWidgetBy(id, -1),
    onMoveDown: () => moveWidgetBy(id, 1),
  }
}

function visibleWidgetOrder(): AnalyticsWidgetId[] {
  return uiStore.analyticsWidgetOrder.filter((id) => isWidgetVisible(id))
}

function moveWidgetBy(id: AnalyticsWidgetId, step: -1 | 1) {
  const visible = visibleWidgetOrder()
  const from = visible.indexOf(id)
  const to = from + step
  if (from < 0 || to < 0 || to >= visible.length) return
  uiStore.swapAnalyticsWidgets(id, visible[to])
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
  container: analytics / inline-size;
  display: grid;
  gap: var(--panel-gap);
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.analytics__empty-state {
  background: var(--color-surface-1);
}

.analytics__toolbar {
  display: flex;
  align-items: stretch;
  gap: var(--space-2);
  min-inline-size: 0;
}

.analytics__filters {
  flex: 0 1 35rem;
}

.analytics__period {
  flex: 0 1 16rem;
  margin-inline-start: auto;
}

.analytics__add {
  flex: 0 0 auto;
}

.analytics__menu {
  display: grid;
  gap: var(--space-1);
}

.analytics__menu-item {
  min-block-size: var(--touch-target);
  padding: var(--space-2);
  text-align: start;
  white-space: normal;

  :deep(.label) {
    justify-content: flex-start;
    gap: var(--space-2);
    width: 100%;
  }

  &:focus-visible {
    outline-offset: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &.variant-ghost:hover:not(:disabled) {
      background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    }
  }
}

.analytics__menu-copy {
  display: grid;
  flex: 1;
  gap: var(--space-1);
  min-inline-size: 0;
  color: var(--color-text-primary);
  line-height: var(--leading-tight);

  small {
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

.analytics__menu-icon,
.analytics__menu-action {
  flex: 0 0 auto;
  color: var(--color-text-secondary);
}

.analytics__menu-icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
}

.analytics__menu-action {
  margin-inline: var(--space-1);
}

.analytics-grid {
  @include card-grid;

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
  height: var(--tile-h);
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
  .analytics-stack {
    grid-column: span 3;
  }
}

@media (max-width: 767px) {
  .analytics {
    gap: var(--panel-gap);
  }

  .analytics-stack {
    grid-column: span 1;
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

// The shared segment track is intrinsic-width. Wrap at the available content
// width (not the screen width) so fine-pointer tablets/short windows don't
// hide the rightmost category behind an invisible horizontal scroll.
@container analytics (max-width: 60rem) {
  .analytics__toolbar { flex-wrap: wrap; }
  .analytics__filters { flex-basis: 100%; }
}

@include mobile {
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
  .analytics__toolbar {
    flex-wrap: wrap;
  }

  .analytics__filters {
    order: 2;
    flex: 1 1 100%;
  }

  .analytics__period {
    flex: 1 1 0;
    margin-inline-start: 0;
  }

  .analytics__add {
    min-block-size: var(--touch-target);
    inline-size: var(--touch-target);
    padding-inline: 0;

    span {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }

  .analytics__more {
    min-block-size: var(--touch-target);
    justify-self: center;
  }
}
</style>
