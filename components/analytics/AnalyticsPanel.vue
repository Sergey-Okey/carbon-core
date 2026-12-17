<template>
  <section class="analytics" aria-label="Аналитика" data-tour="analytics-page">
    <div ref="toolbarRef" class="analytics__toolbar">
      <div class="analytics__filters" role="group" aria-label="Категории виджетов">
        <button
          v-for="filter in FILTERS"
          :key="filter.id"
          type="button"
          class="analytics__filter"
          :class="{ 'is-active': activeFilter === filter.id }"
          :aria-pressed="activeFilter === filter.id"
          @click="activeFilter = filter.id"
        >
          {{ filter.label }}
        </button>
      </div>

      <div class="analytics__period" role="group" aria-label="Период аналитики">
        <button
          v-for="option in PERIODS"
          :key="option.days"
          type="button"
          class="analytics__period-btn"
          :class="{ 'is-active': rangeDays === option.days }"
          :aria-pressed="rangeDays === option.days"
          @click="rangeDays = option.days"
        >
          {{ option.label }}
        </button>
      </div>

      <button
        type="button"
        class="analytics__add"
        aria-label="Добавить виджет"
        :aria-expanded="menuOpen"
        @click="menuOpen = !menuOpen"
      >
        <Plus :size="16" aria-hidden="true" />
        <span>Добавить виджет</span>
      </button>
      <Teleport to="body" :disabled="!isMobileSheet">
        <div
          v-if="menuOpen"
          ref="menuRef"
          class="analytics__menu"
          :class="{ 'is-empty': !hiddenWidgets.length }"
        >
          <p v-if="!hiddenWidgets.length" class="analytics__menu-empty">
            <Check :size="14" aria-hidden="true" />
            Все виджеты на месте
          </p>
          <button
            v-for="widget in hiddenWidgets"
            :key="widget.id"
            type="button"
            class="analytics__menu-item"
            @click="restoreWidget(widget.id)"
          >
            <span class="analytics__menu-icon" aria-hidden="true">
              <component :is="widget.icon" :size="16" />
            </span>
            <span class="analytics__menu-copy">
              <span class="analytics__menu-title">{{ widget.title }}</span>
              <span class="analytics__menu-desc">{{ widget.description }}</span>
            </span>
          </button>
        </div>
      </Teleport>
    </div>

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
        :subtitle="widgetHint('hours')"
        :icon="Clock"
        :span="4"
        enter="slide-left"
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
        :subtitle="widgetHint('focus')"
        :icon="Target"
        :span="4"
        enter="scale-pop"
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
        :subtitle="widgetHint('categories')"
        :icon="LayoutGrid"
        :aside="`${analyticsTasks.length}`"
        :span="4"
        enter="spin-soft"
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
        :subtitle="widgetHint('radar')"
        :icon="Radar"
        :span="4"
        enter="expand-blur"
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
          enter="bounce-in"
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
          enter="expand-blur"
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
        :subtitle="widgetHint('habitWeek')"
        :icon="CalendarRange"
        :span="4"
        enter="slide-left"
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
        :subtitle="widgetHint('habitMix')"
        :icon="PieChart"
        :span="4"
        enter="scale-pop"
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
        :subtitle="widgetHint('habitTrend')"
        :icon="TrendingUp"
        :span="8"
        enter="wipe-up"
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
        :subtitle="widgetHint('habitTop')"
        :icon="ListOrdered"
        :span="4"
        enter="slide-right"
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
        :subtitle="widgetHint('heatmap')"
        :icon="CalendarDays"
        :span="4"
        enter="wipe-up"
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
        :subtitle="widgetHint('tags')"
        :icon="Tags"
        :span="4"
        enter="slide-right"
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
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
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
import type { AnalyticsWidgetId } from '~/stores/ui.store'

const uiStore = useUIStore()

const settings = useSettingsStore()

const isMobileSheet = useMediaQuery('(max-width: 767px)')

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

const FILTERS = [  { id: 'all', label: 'Все' },
  { id: 'tasks', label: 'Задачи' },
  { id: 'habits', label: 'Привычки' },
  { id: 'boards', label: 'Доски' },
  { id: 'time', label: 'Время' },
  { id: 'tags', label: 'Теги' },
] as const

const PERIODS = [
  { days: 7 as const, label: '7 дней' },
  { days: 14 as const, label: '14 дней' },
  { days: 30 as const, label: '30 дней' },
]

const activeFilter = ref<'all' | 'tasks' | 'habits' | 'boards' | 'time' | 'tags'>('all')
const toolbarRef = ref<HTMLElement | null>(null)

function showAllWidgets() {
  if (activeFilter.value !== 'all') {
    activeFilter.value = 'all'
    return
  }
  menuOpen.value = true
}
const menuRef = ref<HTMLElement | null>(null)

function onDocumentPointer(event: PointerEvent) {
  if (!menuOpen.value) return
  const target = event.target as Node
  if (toolbarRef.value?.querySelector('.analytics__add')?.contains(target)) return
  if (menuRef.value?.contains(target)) return
  menuOpen.value = false
}

function onDocumentKey(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointer)
  document.addEventListener('keydown', onDocumentKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer)
  document.removeEventListener('keydown', onDocumentKey)
})
const hiddenWidgets = computed(() =>
  WIDGETS.filter((widget) => settings.hiddenWidgets.includes(widget.id)),
)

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

function restoreWidget(id: string) {
  settings.showWidget(id)
  if (extraWidgets.value && !isWidgetVisible(id)) expanded.value = true
  menuOpen.value = false
}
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
  display: grid;
  gap: var(--panel-gap);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  user-select: none;
  -webkit-user-select: none;
}

.analytics__empty-state {
  background: var(--color-surface-1);
}

.analytics__toolbar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.analytics__period {
  --nest-radius: var(--radius-full);
  --nest-pad: var(--space-1);
  display: inline-flex;
  flex: 0 0 auto;
  gap: var(--space-1);
  padding: var(--nest-pad);
  border: var(--ui-border);
  border-radius: var(--nest-radius);
  background: color-mix(in srgb, var(--color-bg) 65%, transparent);
}

.analytics__period-btn {
  @include nest-item;
  min-height: var(--space-8);
  padding: 0 var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &.is-active {
    background: var(--accent);
    color: var(--color-text-inverse);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.is-active) {
      color: var(--accent);
    }
  }
}

.analytics__add {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    border-color var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
    border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.analytics__menu {
  @include glass;
  position: absolute;
  inset-block-start: calc(100% + var(--space-2));
  inset-inline-end: 0;
  z-index: var(--z-dropdown);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  inline-size: max-content;
  max-inline-size: min(720px, calc(100vw - var(--space-8)));
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  background-color: color-mix(in srgb, var(--color-surface-2) 78%, transparent);

  &.is-empty {
    padding: var(--space-2);
  }
}

.analytics__filters {
  flex: 1 1 460px;
  min-inline-size: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
  gap: var(--space-1);
}

.analytics__filter {
  min-block-size: var(--control-height-sm);
  padding-inline: var(--space-2);
  border: 1px solid color-mix(in srgb, var(--color-text-secondary) 24%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-2) 60%, transparent);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    border-color var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
  }

  &.is-active {
    border-color: color-mix(in srgb, var(--color-accent) 55%, transparent);
    background: color-mix(in srgb, var(--color-accent) 16%, transparent);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.analytics__menu-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-1) var(--space-2);
  align-items: start;
  flex: 0 1 auto;
  inline-size: 14rem;
  max-inline-size: 100%;
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-2) 60%, transparent);
  color: var(--color-text-primary);
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.analytics__menu-icon {
  display: inline-flex;
  color: var(--color-accent);
}

.analytics__menu-copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.analytics__menu-title {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.analytics__menu-desc {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.analytics__menu-desc {
  grid-column: 1 / -1;
}

.analytics__menu-empty {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-block-size: var(--space-10);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: 1.5px dashed var(--ui-border-color);
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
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
  .analytics__add {
    margin-inline-start: auto;
  }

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

@include mobile {
  .analytics__more {
    min-block-size: var(--space-11);
    justify-self: center;
    font-size: var(--text-sm);
  }

  .analytics__toolbar {
    min-inline-size: 0;
    min-block-size: var(--touch-target);
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .analytics__period {
    order: 1;
    flex: 1 1 auto;
  }

  .analytics__period-btn {
    flex: 1 1 0;
    min-height: var(--touch-target);
  }

  .analytics__filters {
    order: 3;
    @include hide-scrollbar;
    flex: 1 1 100%;
    min-inline-size: 0;
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: 84px;
    gap: var(--space-1);
    margin-inline: calc(-1 * var(--space-1));
    padding-block: var(--space-1);
    padding-inline: var(--space-1);
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    touch-action: pan-x;
    scroll-padding-inline: var(--space-1);
  }

  .analytics__add {
    order: 2;
    flex: 0 0 var(--touch-target);
    inline-size: var(--touch-target);
    min-height: var(--touch-target);
    justify-content: center;
    padding-inline: 0;
    background: var(--color-surface-2);
    border: 1px solid var(--color-border);

    :deep(svg) {
      inline-size: var(--control-glyph);
      block-size: var(--control-glyph);
    }

    span {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      margin: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  .analytics__menu {
    position: fixed;
    inset-block-start: auto;
    inset-block-end: calc(var(--board-tabbar-height) + var(--space-2) + env(safe-area-inset-bottom, 0px));
    inset-inline: var(--space-3);
    inline-size: auto;
    max-inline-size: none;
    flex-direction: column;
    align-items: stretch;

    .analytics__menu-item {
      inline-size: 100%;
    }

    &.is-empty {
      flex-direction: row;
    }
    max-block-size: calc(
      100dvh - var(--board-tabbar-height) - var(--space-6) - env(safe-area-inset-bottom, 0px)
    );
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-padding-block: var(--space-1);
    padding-block-end: calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
    animation: analytics-menu-rise var(--transition-standard) both;
  }
}

@keyframes analytics-menu-rise {
  from {
    opacity: 0;
    transform: translateY(var(--space-3));
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .analytics__menu {
    animation: none;
  }
}

</style>
