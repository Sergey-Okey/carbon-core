<template>
  <section class="timi-widget" :class="`timi-widget--${widget.kind}`" :aria-label="widget.title || 'Ответ Тими'">
    <header v-if="widget.title" class="timi-widget__head">
      <span class="timi-widget__title">{{ widget.title }}</span>
    </header>

    <ul v-if="widget.kind === 'stats'" class="timi-widget__stats">
      <li v-for="(item, index) in widget.items" :key="index" class="timi-widget__stat">
        <span class="timi-widget__stat-value">{{ item.value || item.label }}</span>
        <span class="timi-widget__stat-label">{{ item.value ? item.label : item.hint }}</span>
      </li>
    </ul>

    <ul v-else-if="widget.kind === 'list'" class="timi-widget__list">
      <li v-for="(item, index) in widget.items" :key="index" class="timi-widget__row">
        <span class="timi-widget__icon" aria-hidden="true">
          <component :is="iconOf(item)" :size="16" />
        </span>
        <span class="timi-widget__copy">
          <span class="timi-widget__label">{{ item.label }}</span>
          <span v-if="item.hint" class="timi-widget__hint">{{ item.hint }}</span>
        </span>
        <span v-if="item.value" class="timi-widget__value">{{ item.value }}</span>
      </li>
    </ul>

    <ul v-else class="timi-widget__cards">
      <li v-for="(item, index) in widget.items" :key="index" class="timi-widget__card">
        <span class="timi-widget__icon" aria-hidden="true">
          <component :is="iconOf(item)" :size="18" />
        </span>
        <span class="timi-widget__label">{{ item.label }}</span>
        <span v-if="item.value" class="timi-widget__value">{{ item.value }}</span>
        <span v-if="item.hint" class="timi-widget__hint">{{ item.hint }}</span>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import {
  Calendar,
  Check,
  Clock,
  Flame,
  Heart,
  Leaf,
  List,
  Rocket,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Wallet,
  Zap,
} from 'lucide-vue-next'
import type { TimiWidget, TimiWidgetItem } from '~/composables/useTimi'

defineProps<{ widget: TimiWidget }>()

// Белый список тот же, что на сервере: произвольные имена не рендерим.
const ICONS: Record<string, unknown> = {
  sparkles: Sparkles,
  target: Target,
  flame: Flame,
  clock: Clock,
  check: Check,
  chart: TrendingUp,
  wallet: Wallet,
  heart: Heart,
  star: Star,
  list: List,
  calendar: Calendar,
  zap: Zap,
  trophy: Trophy,
  rocket: Rocket,
  leaf: Leaf,
}

function iconOf(item: TimiWidgetItem) {
  return (item.icon && ICONS[item.icon]) || Sparkles
}
</script>

<style scoped lang="scss">
.timi-widget {
  @include glass;
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  color: var(--timi-ink, var(--color-text-primary));

  &__head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  &__title {
    @include meta-text;
    color: var(--timi-ink, var(--color-text-secondary));
    opacity: 0.8;
  }

  &__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__stat {
    display: grid;
    gap: 2px;
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--timi-accent, var(--color-accent)) 10%, transparent);
  }

  &__stat-value {
    font-size: var(--heading-3, var(--text-xl));
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
  }

  &__stat-label {
    @include caption-text;
    color: var(--timi-ink, var(--color-text-secondary));
  }

  &__list,
  &__cards {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__cards {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }

  &__row,
  &__card {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2);
    border: 1px solid color-mix(in srgb, var(--timi-ink, var(--color-text-primary)) 12%, transparent);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--glass-surface) 86%, transparent);
  }

  &__row {
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
  }

  &__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--space-6);
    block-size: var(--space-6);
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--timi-accent, var(--color-accent)) 16%, transparent);
    color: var(--timi-accent, var(--color-accent));
  }

  &__copy {
    display: grid;
    gap: 2px;
    min-inline-size: 0;
  }

  &__label {
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    overflow-wrap: break-word;
  }

  &__hint {
    @include caption-text;
    color: var(--timi-ink, var(--color-text-secondary));
    opacity: 0.85;
  }

  &__value {
    @include meta-text;
    font-weight: var(--weight-semibold);
    color: var(--timi-accent, var(--color-accent));
    white-space: nowrap;
  }
}
</style>
