<template>
  <div class="habit-today">
    <div v-if="empty" class="habit-today__empty">
      <p>Нет привычек</p>
      <span>Добавьте привычки — чеклист появится здесь</span>
    </div>
    <template v-else>
      <div class="habit-today__value">
        <strong>{{ done }}</strong>
        <span>из {{ total }}</span>
      </div>

      <div
        class="habit-today__grid"
        role="list"
        :aria-label="`Закрыто ${done} из ${total}`"
        :style="gridStyle"
      >
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="dot"
          role="listitem"
          :class="{ on: item.activeToday, hot: hoverId === item.id }"
          :style="{ '--habit': item.color || 'var(--accent)' }"
          :title="item.title"
          :aria-label="item.title"
          @pointerenter="hoverId = item.id"
          @pointerleave="hoverId = ''"
          @focus="hoverId = item.id"
          @blur="hoverId = ''"
        >
          <component
            :is="iconOf(item)"
            class="dot__icon"
            :size="22"
            weight="bold"
            aria-hidden="true"
          />
        </button>
      </div>

      <p class="habit-today__detail">{{ hoverHint }}</p>

      <div class="habit-today__metrics">
        <span class="metric">
          <strong>{{ progress }}%</strong>
          сегодня
        </span>
        <span class="metric">
          <strong>{{ waiting }}</strong>
          ждут
        </span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import { boardIconComponent, habitIconFromTitle } from '~/utils/boardIcons'

export type HabitTodayItem = {
  id: string
  title: string
  activeToday: boolean
  label: string
  icon?: string
  color?: string
  completions?: number
  streak?: number
}

const props = withDefaults(
  defineProps<{
    items: HabitTodayItem[]
    empty?: boolean
  }>(),
  { empty: false }
)

const hoverId = ref('')
const total = computed(() => props.items.length)
const done = computed(() => props.items.filter((item) => item.activeToday).length)
const waiting = computed(() => total.value - done.value)
const progress = computed(() =>
  total.value ? Math.round((done.value / total.value) * 100) : 0
)

const gridStyle = computed(() => {
  const n = Math.max(total.value, 1)
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(n))))
  const rows = Math.max(1, Math.ceil(n / cols))
  return { '--cols': String(cols), '--rows': String(rows) }
})

const hoverHint = computed(() => {
  const item = props.items.find((entry) => entry.id === hoverId.value)
  if (!item) return `${done.value} закрыто · ${waiting.value} ждут`
  const streak = item.streak != null ? ` · ${item.streak}д` : ''
  return `${item.title}${streak}`
})

function iconOf(item: HabitTodayItem): Component {
  return boardIconComponent(item.icon || habitIconFromTitle(item.title))
}
</script>

<style scoped lang="scss">
.habit-today {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.habit-today__empty {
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

.habit-today__value {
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

.habit-today__grid {
  --cols: 3;
  --rows: 3;
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
  gap: var(--space-2);
  flex: 1 1 auto;
  align-content: stretch;
  justify-items: center;
  align-items: center;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.dot {
  --habit: var(--accent);
  display: grid;
  place-items: center;
  aspect-ratio: 1 / 1;
  width: 100%;
  height: auto;
  max-width: 100%;
  max-height: 100%;
  margin: 0;
  padding: var(--space-2);
  border: none;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--habit) 16%, transparent);
  color: var(--habit);
  cursor: pointer;
  outline: none;
  box-sizing: border-box;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    box-shadow var(--transition-standard);

  &.on {
    background: color-mix(in srgb, var(--habit) 36%, transparent);
    color: var(--habit);
  }

  &.hot,
  &:focus-visible {
    background: color-mix(in srgb, var(--habit) 52%, transparent);
    color: var(--habit);
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--habit) 72%, transparent);
  }
}

.dot__icon {
  display: block;
  flex: 0 0 auto;
  width: clamp(var(--space-4), 38%, var(--space-6));
  height: clamp(var(--space-4), 38%, var(--space-6));
  color: inherit;
}

.habit-today__detail {
  margin: 0;
  min-height: 1.2em;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.habit-today__metrics {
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
