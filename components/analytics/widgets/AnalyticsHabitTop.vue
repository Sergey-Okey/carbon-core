<template>
  <div class="habit-top">
    <div v-if="empty || !items.length" class="habit-top__empty">
      <p>Нет привычек</p>
      <span>Лидеры появятся после первых отметок</span>
    </div>
    <div v-else class="habit-top__chart" role="group" aria-label="Топ привычек">
      <button
        v-for="(item, index) in items.slice(0, 6)"
        :key="item.id"
        type="button"
        class="col"
        :class="{ on: item.activeToday, hot: hoverId === item.id }"
        :title="item.title"
        :aria-label="`${item.title}: стрик ${item.streak || 0}`"
        @pointerenter="hoverId = item.id"
        @pointerleave="hoverId = ''"
        @focus="hoverId = item.id"
        @blur="hoverId = ''"
      >
        <span class="col__stack" aria-hidden="true">
          <span
            v-for="t in BARS"
            :key="t"
            class="bar"
            :class="{ on: t <= filled(item) }"
          />
        </span>
        <span class="col__icon" aria-hidden="true">
          <component :is="iconOf(item)" :size="18" weight="bold" />
        </span>
        <strong class="col__streak">{{ item.streak || 0 }}д</strong>
        <span class="col__rank">{{ index + 1 }}</span>
      </button>
    </div>
    <p v-if="!empty && items.length" class="habit-top__detail">{{ detail }}</p>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import { boardIconComponent, habitIconFromTitle } from '~/utils/boardIcons'

export type HabitTopItem = {
  id: string
  title: string
  streak: number
  longest: number
  completions: number
  activeToday: boolean
  status: string
  icon?: string
}

const BARS = 7

const props = withDefaults(
  defineProps<{
    items: HabitTopItem[]
    empty?: boolean
  }>(),
  { empty: false }
)

const hoverId = ref('')

const maxStreak = computed(() =>
  Math.max(...props.items.map((item) => item.streak || item.longest || 0), 1)
)

const detail = computed(() => {
  const item = props.items.find((entry) => entry.id === hoverId.value)
  if (!item) return `Топ ${Math.min(props.items.length, 6)} по стрику`
  return `${item.title} · ${item.streak || 0}д`
})

function filled(item: HabitTopItem) {
  const value = item.streak || item.longest || 0
  return Math.max(1, Math.round((value / maxStreak.value) * BARS))
}

function iconOf(item: HabitTopItem): Component {
  return boardIconComponent(item.icon || habitIconFromTitle(item.title))
}
</script>

<style scoped lang="scss">
.habit-top {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-height: 0;
  min-width: 0;
}

.habit-top__empty {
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

.habit-top__chart {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  align-items: stretch;
  gap: var(--space-2);
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

.col {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto auto auto;
  justify-items: center;
  gap: var(--space-1);
  height: 100%;
  min-height: 0;
  min-width: 0;
  margin: 0;
  padding: var(--space-1);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  cursor: pointer;
  outline: none;
  transition: background var(--transition-standard);

  &.hot,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  }
}

.col__stack {
  display: flex;
  flex-direction: column-reverse;
  justify-content: flex-start;
  align-items: stretch;
  gap: var(--space-1);
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: var(--space-1) 0;
  overflow: hidden;
}

.bar {
  flex: 1 1 0;
  width: 100%;
  min-height: var(--space-3);
  max-height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 12%, transparent);

  &.on {
    background: color-mix(in srgb, var(--accent) 72%, transparent);

    .col.on &,
    .col.hot & {
      background: var(--accent);
    }
  }
}

.col__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);

  .col.on &,
  .col.hot & {
    background: color-mix(in srgb, var(--accent) 32%, transparent);
  }
}

.col__streak {
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

.col__rank {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

.habit-top__detail {
  margin: 0;
  margin-top: auto;
  min-height: 1.2em;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  overflow-wrap: anywhere;
}
@media (max-width: 420px) {
  .habit-top__chart {
    grid-auto-flow: row;
    grid-auto-columns: auto;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .col__stack {
    min-height: calc(var(--space-16) * 2);
  }

  .col__streak {
    overflow-wrap: anywhere;
  }
}
</style>
