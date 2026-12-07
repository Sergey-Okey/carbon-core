<template>
  <div
    ref="gridRef"
    class="calendar-grid"
    role="grid"
    :aria-label="`Календарь, ${monthTitle}`"
  >
    <div class="calendar-grid__frame">
      <div class="calendar-grid__head" role="row">
        <div
          v-for="weekday in WEEKDAYS_RU"
          :key="weekday"
          class="weekday"
          role="columnheader"
        >
          {{ weekday }}
        </div>
      </div>
      <div class="calendar-grid__body">
      <div
        v-for="(row, rowIndex) in matrix"
        :key="rowIndex"
        role="row"
        class="calendar-grid__row"
      >
        <div
          v-for="(day, dayIndex) in row"
          :key="day.key"
          role="gridcell"
          class="day-cell"
          :style="{ '--cell-index': rowIndex * 7 + dayIndex }"
          :class="{
            'is-selected': day.key === selectedKey,
            'is-today': day.isToday,
            'is-outside': !day.inMonth,
            'is-weekend': day.isWeekend,
            'is-overloaded': isOverloadedCell(day),
            'has-overdue': hasOverdue(day),
            'is-free': isFreeDay(day),
          }"
          :tabindex="day.key === tabStopKey ? 0 : -1"
          :aria-selected="day.key === selectedKey ? 'true' : undefined"
          :aria-current="day.isToday ? 'date' : undefined"
          :aria-label="cellLabel(day)"
          :data-tip="cellLabel(day)"
          :data-date-key="day.key"
          @click="selectDay(day)"
          @focus="focusedKey = day.key"
          @keydown="onCellKeydown($event, day)"
        >
          <span class="day-head">
            <span class="day-number">{{ day.day }}</span>
          </span>
          <span class="day-ribs" aria-hidden="true">
            <span
              v-for="(tone, index) in dots(day)"
              :key="index"
              class="rib"
              :style="{ '--dot-tone': tone }"
            />
          </span>
        </div>
      </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Task } from '~/types/task.types'
import {
  WEEKDAYS_RU,
  dayAriaLabel,
  getDateKey,
  type CalendarDay,
  type DayLoad,
} from '~/utils/calendarMath'

const props = defineProps<{
  matrix: CalendarDay[][]
  loadByDay: Map<string, DayLoad>
  dotsByDay: Map<string, string[]>
  tasksByDay: Map<string, Task[]>
  overdueByDay: Map<string, number>
  selectedKey: string
  todayKey: string
  monthTitle: string
  viewYear: number
  viewMonth: number
  overload: number
}>()

const emit = defineEmits<{
  (event: 'select', key: string): void
  (event: 'navigate', payload: { months: number }): void
}>()

const EMPTY_LOAD: DayLoad = { planned: 0, done: 0, habits: 0, workload: 0, total: 0 }

const gridRef = ref<HTMLElement | null>(null)
const focusedKey = ref(props.selectedKey)
const pendingFocusDay = ref<number | null>(null)

const flatDays = computed(() => props.matrix.flat())
const visibleKeys = computed(() => new Set(flatDays.value.map((day) => day.key)))
const firstInMonthKey = computed(
  () => flatDays.value.find((day) => day.inMonth)?.key ?? flatDays.value[0]?.key ?? ''
)

const tabStopKey = computed(() => {
  if (visibleKeys.value.has(focusedKey.value)) return focusedKey.value
  if (visibleKeys.value.has(props.selectedKey)) return props.selectedKey
  return firstInMonthKey.value
})

watch(
  () => props.selectedKey,
  (key) => {
    if (key) focusedKey.value = key
  }
)

watch(
  () => props.matrix,
  () => {
    const pending = pendingFocusDay.value
    if (pending !== null) {
      pendingFocusDay.value = null
      const target = flatDays.value.find((day) => day.inMonth && day.day === pending)
      if (target) {
        focusKey(target.key)
        return
      }
    }
    if (!visibleKeys.value.has(focusedKey.value)) {
      focusedKey.value = visibleKeys.value.has(props.selectedKey)
        ? props.selectedKey
        : firstInMonthKey.value
    }
  },
  { flush: 'post' }
)

function loadOf(key: string): DayLoad {
  return props.loadByDay.get(key) ?? EMPTY_LOAD
}

function isOverloadedCell(day: CalendarDay): boolean {
  return loadOf(day.key).workload >= props.overload
}

function hasOverdue(day: CalendarDay): boolean {
  return (props.overdueByDay.get(day.key) ?? 0) > 0
}

function isFreeDay(day: CalendarDay): boolean {
  return day.inMonth && loadOf(day.key).total === 0
}

function cellLabel(day: CalendarDay): string {
  return dayAriaLabel(
    day,
    props.tasksByDay.get(day.key)?.length ?? 0,
    loadOf(day.key).habits,
    props.overdueByDay.get(day.key) ?? 0
  )
}

function dots(day: CalendarDay): string[] {
  return props.dotsByDay.get(day.key) ?? []
}

function focusKey(key: string) {
  focusedKey.value = key
  nextTick(() => {
    const element = gridRef.value?.querySelector<HTMLElement>(
      `[data-date-key="${key}"]`
    )
    element?.focus()
  })
}

function moveFocus(day: CalendarDay, deltaDays: number) {
  const target = new Date(
    day.date.getFullYear(),
    day.date.getMonth(),
    day.date.getDate() + deltaDays
  )
  const key = getDateKey(target)
  if (visibleKeys.value.has(key)) {
    focusKey(key)
    return
  }
  const months =
    (target.getFullYear() - props.viewYear) * 12 + (target.getMonth() - props.viewMonth)
  pendingFocusDay.value = target.getDate()
  emit('navigate', { months })
}

function selectDay(day: CalendarDay) {
  focusedKey.value = day.key
  emit('select', day.key)
}

function onCellKeydown(event: KeyboardEvent, day: CalendarDay) {
  const key = event.key

  if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowUp' || key === 'ArrowDown') {
    event.preventDefault()
    const delta =
      key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'ArrowDown' ? 7 : -7
    moveFocus(day, delta)
    return
  }

  if (key === 'Home' || key === 'End') {
    event.preventDefault()
    const mondayIndex = (day.date.getDay() + 6) % 7
    moveFocus(day, key === 'Home' ? -mondayIndex : 6 - mondayIndex)
    return
  }

  if (key === 'PageUp' || key === 'PageDown') {
    event.preventDefault()
    const direction = key === 'PageUp' ? -1 : 1
    pendingFocusDay.value = day.day
    emit('navigate', { months: direction * (event.shiftKey ? 12 : 1) })
    return
  }

  if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
    event.preventDefault()
    selectDay(day)
  }
}
</script>

<style scoped lang="scss">
// Сетка обязана уложиться в высоту экрана целиком: табличный layout считает
// высоту строк от контента и вместе с шапкой вылезает за контейнер на строку.
// Поэтому шапка — фиксированная flex-строка, а шесть строк недели делят
// остаток через grid: последняя строка всегда видна.
.calendar-grid {
  display: flex;
  flex-direction: column;
  block-size: 100%;
  min-block-size: 0;
  inline-size: 100%;
  container-type: size;
}

// День — квадрат: сторона ячейки — минимум из ширины колонки и высоты строки,
// минус зазоры и строка подписей. Так все ячейки одной высоты и ширины.
// Фрейм держит и шапку, и тело: подписи Пн…Вс стоят ровно над колонками.
.calendar-grid__frame {
  --cell-size: min(
    calc((100cqw - 6 * var(--space-1)) / 7),
    calc((100cqh - var(--space-6) - 7 * var(--space-1)) / 6)
  );
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  inline-size: calc(7 * var(--cell-size) + 6 * var(--space-1));
  block-size: calc(6 * var(--cell-size) + var(--space-6) + 7 * var(--space-1));
  margin-inline: auto;
  margin-block: auto;
  min-block-size: 0;
}

.calendar-grid__head {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--space-1);
  block-size: calc(var(--space-6) + var(--space-1));
}

.calendar-grid__body {
  display: grid;
  flex: 1 1 0;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: repeat(6, minmax(0, 1fr));
  gap: var(--space-1);
  min-block-size: 0;
}

// Строка нужна ARIA-дереву (`role="row"`), но не геометрии: ячейки
// раскладывает grid тела напрямую, иначе каждая строка едет своей сеткой.
.calendar-grid__row {
  display: contents;
}

.visually-hidden {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.weekday {
  padding-block: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.04em;
  text-align: center;

  // Сб и Вс — те же подписи, но с лёгким красным оттенком, как ячейки.
  &:nth-child(6),
  &:nth-child(7) {
    color: color-mix(in srgb, var(--color-error) 65%, var(--color-text-muted));
  }
}


.day-cell {
  @include cell-appear(var(--cell-index, 0));
  position: relative;
  box-sizing: border-box;
  block-size: 100%;
  min-block-size: 0;
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface-1);
  color: var(--color-text-primary);
  vertical-align: top;
  text-align: start;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background-color var(--transition-standard),
    box-shadow var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 40%, var(--ui-border-color));
    }
  }

  &.is-weekend {
    background-color: color-mix(in srgb, var(--color-error) 9%, var(--color-surface-1));
  }

  &.is-outside {
    border-color: color-mix(in srgb, var(--ui-border-color) 55%, transparent);
    color: var(--color-text-muted);
    background-color: color-mix(in srgb, var(--color-surface-1) 55%, var(--color-bg));
  }

  &.is-free {
    border-color: color-mix(in srgb, var(--color-text-muted) 22%, var(--ui-border-color));
  }

  &.is-overloaded {
    background-image: repeating-linear-gradient(
      135deg,
      transparent 0 6px,
      color-mix(in srgb, var(--color-warning) 12%, transparent) 6px 7px
    );
  }

  &.has-overdue::after {
    content: '';
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: 0;
    border-block-start: var(--space-2) solid var(--color-error);
    border-inline-start: var(--space-2) solid transparent;
  }

  &.is-selected {
    border-color: var(--color-accent);
    background-color: var(--color-accent);
    color: var(--color-accent-ink);
  }

  // В залитом акцентом дне число не повторяет кольцо «сегодня» — иначе
  // акцент на акценте и цифра теряется.
  &.is-selected .day-number {
    background-color: transparent;
    color: var(--color-accent-ink);
  }

  // Подсказка с составом дня: появляется над ячейкой при наведении и на фокусе.
  @media (hover: hover) and (pointer: fine) {
    &:hover::before,
    &:focus-visible::before {
      content: attr(data-tip);
      position: absolute;
      inset-block-end: calc(100% + var(--space-2));
      inset-inline-start: 50%;
      z-index: var(--z-tooltip);
      inline-size: max-content;
      max-inline-size: 22rem;
      padding: var(--space-2) var(--space-3);
      border: var(--ui-border);
      border-radius: var(--radius-sm);
      background-color: var(--color-surface-3);
      box-shadow: var(--shadow-md);
      color: var(--color-text-primary);
      font-size: var(--text-xs);
      line-height: var(--leading-tight);
      white-space: normal;
      text-align: start;
      pointer-events: none;
      transform: translateX(-50%);
    }
  }
}

.day-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-block-size: var(--space-7);
}

.day-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: var(--space-7);
  min-block-size: var(--space-7);
  border-radius: var(--radius-full);
  font-variant-numeric: tabular-nums;
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-none);
}

// Сегодня — заливка числа акцентом, без кольца: как в iOS календаре.
// У выбранного дня залит весь квадрат, круг вокруг числа ему не нужен.
.day-cell.is-today:not(.is-selected) .day-number {
  background-color: var(--color-accent);
  color: var(--color-accent-ink);
}

// Точки событий прижаты к нижнему краю и всегда круглые.
.day-ribs {
  position: absolute;
  inset-block-end: var(--space-2);
  inset-inline-start: var(--space-2);
  display: flex;
  align-items: center;
  column-gap: var(--space-1);
}

.rib {
  flex: 0 0 auto;
  inline-size: 7px;
  block-size: 7px;
  border-radius: var(--radius-full);
  background-color: var(--dot-tone, var(--color-accent));
}

@media (max-width: 767px) {
  // На телефоне сетка не тянется на всю высоту экрана: строки идут потоком,
  // а вертикальная прокрутка страницы уместна. Ячейка держит квадрат, иначе
  // она вытягивается в узкую полосу и номер дня теряется.
  .calendar-grid {
    block-size: auto;
    container-type: normal;
  }

  .calendar-grid__frame {
    inline-size: 100%;
    block-size: auto;
    margin-block: 0;
  }

  .calendar-grid__head,
  .calendar-grid__body {
    gap: 1px;
  }

  .calendar-grid__head {
    block-size: auto;
    padding-block-end: var(--space-1);
  }

  .calendar-grid__body {
    // Фрейм на телефоне по высоте содержимого, значит тело не может быть
    // flex-basis: 0 — иначе оно схлопывается и ячейки налезают на панель дня.
    flex: 0 0 auto;
    grid-template-rows: none;
    grid-auto-rows: auto;
  }

  .day-cell {
    // Квадрат задаём высотой от ширины колонки: `aspect-ratio` при
    // `block-size: auto` в auto-строках grid схлопывается в ноль.
    block-size: calc((100dvw - var(--space-6)) / 7);
    min-block-size: 0;
    padding: var(--space-1);
    border-radius: var(--radius-sm);
  }

  .day-head {
    min-block-size: var(--space-6);
  }

  .day-number {
    min-inline-size: var(--space-5);
    min-block-size: var(--space-5);
    font-size: var(--text-sm);
  }

  .day-ribs {
    inset-block-end: var(--space-1);
    inset-inline-start: var(--space-1);
    column-gap: 1px;
  }

  .rib {
    inline-size: 5px;
    block-size: 5px;
  }

  .weekday {
    font-size: var(--text-2xs);
  }
}
</style>
