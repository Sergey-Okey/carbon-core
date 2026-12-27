<template>
  <div class="habit-week">
    <div v-if="empty" class="habit-week__empty">
      <p>Нет данных за неделю</p>
      <span>Отмечайте привычки — серия появится здесь</span>
    </div>
    <template v-else>
      <div class="habit-week__value">
        <strong>{{ streak }}</strong>
        <span>{{ dayWord(streak) }} подряд</span>
      </div>

      <div
        class="habit-week__heat"
        role="list"
        :aria-label="`${streak} ${dayWord(streak)} подряд`"
      >
        <button
          v-for="day in days"
          :key="day.key"
          type="button"
          class="heat"
          role="listitem"
          :class="[`level-${levelOf(day)}`, { today: day.isToday, hot: hoverKey === day.key }]"
          :title="`${day.shortLabel}: ${day.count}/${day.total}`"
          :aria-label="`${day.shortLabel}: ${day.count} из ${day.total}`"
          @pointerenter="hoverKey = day.key"
          @pointerleave="hoverKey = ''"
          @focus="hoverKey = day.key"
          @blur="hoverKey = ''"
        >
          <span class="heat__label">{{ day.label }}</span>
          <span class="heat__track" aria-hidden="true">
            <span
              class="heat__fill"
              :class="`level-${levelOf(day)}`"
              :style="{ width: `${fillWidth(day)}%` }"
            />
          </span>
          <span class="heat__count">{{ day.count }}</span>
        </button>
      </div>

      <p class="habit-week__detail">{{ detail }}</p>

      <div class="habit-week__metrics">
        <span class="metric">
          <strong>{{ doneDays }}</strong>
          {{ dayWord(doneDays) }}
        </span>
        <span v-if="best" class="metric">
          <strong>{{ best }}</strong>
          рекорд
        </span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { pluralRu } from '~/utils/pluralRu'
export type HabitWeekDay = {
  key: string
  label: string
  shortLabel: string
  count: number
  total: number
  done: boolean
  isToday: boolean
}

const props = withDefaults(
  defineProps<{
    days: HabitWeekDay[]
    streak?: number
    best?: number
    empty?: boolean
  }>(),
  {
    streak: 0,
    best: 0,
    empty: false,
  }
)

const dayWord = (count: number) => pluralRu(count, 'день', 'дня', 'дней')
const hoverKey = ref('')
const doneDays = computed(() => props.days.filter((day) => day.done).length)

const detail = computed(() => {
  const day = props.days.find((entry) => entry.key === hoverKey.value)
  if (!day) return `Дни с отметками: ${doneDays.value} · серия ${props.streak} ${dayWord(props.streak)}`
  return `${day.shortLabel}: ${day.count}/${day.total}`
})

function levelOf(day: HabitWeekDay) {
  if (!day.total || day.count <= 0) return 0
  const ratio = day.count / day.total
  if (ratio < 0.25) return 1
  if (ratio < 0.5) return 2
  if (ratio < 0.75) return 3
  return 4
}

function fillWidth(day: HabitWeekDay) {
  if (!day.total) return day.done ? 100 : 8
  return Math.max(8, Math.round((day.count / day.total) * 100))
}
</script>

<style scoped lang="scss">
.habit-week {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.habit-week__empty {
  display: grid;
  place-content: center;
  gap: var(--space-1);
  flex: 1;
  text-align: center;

  p {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }
}

.habit-week__value {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-width: 0;

  strong {
    color: var(--color-text-primary);
    font-size: var(--metric-habit-size);
    font-weight: var(--weight-bold);
    line-height: var(--metric-leading);
    letter-spacing: var(--metric-tracking);
    font-variant-numeric: tabular-nums;
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
}

.habit-week__heat {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

.heat {
  display: grid;
  grid-template-columns: var(--space-8) minmax(0, 1fr) var(--space-6);
  align-items: center;
  gap: var(--space-2);
  flex: 1 1 0;
  min-height: var(--space-7);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  outline: none;
}

.heat__label {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-transform: lowercase;

  .heat.today &,
  .heat.hot &,
  .heat:focus-visible & {
    color: var(--color-text-primary);
  }
}

.heat__track {
  display: block;
  width: 100%;
  height: 100%;
  min-height: var(--space-5);
  max-height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  overflow: hidden;

  .heat.today & {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 35%, transparent);
  }

  .heat.hot &,
  .heat:focus-visible & {
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 70%, transparent);
  }
}

.heat__fill {
  display: block;
  height: 100%;
  min-width: var(--space-2);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 18%, transparent);
  transition: width var(--transition-chart-grow);

  &.level-1 {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  &.level-2 {
    background: color-mix(in srgb, var(--accent) 48%, transparent);
  }

  &.level-3 {
    background: color-mix(in srgb, var(--accent) 74%, var(--color-text-primary) 8%);
  }

  &.level-4 {
    background: var(--accent);
  }
}

.heat__count {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  text-align: right;

  .heat.hot &,
  .heat:focus-visible &,
  .heat.level-3 &,
  .heat.level-4 & {
    color: var(--color-text-primary);
  }
}

.habit-week__detail {
  margin: 0;
  min-height: 1.2em;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.habit-week__metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  margin-top: auto;
}

.metric {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }
}
</style>
