<template>
  <div v-if="cards.length" class="timi-info-widgets">
    <section v-for="(widget, index) in cards" :key="widget.kind + ':' + index"
      class="timi-info-card" :data-kind="widget.kind" :aria-label="widget.title">
      <header class="timi-info-card__header">
        <component :is="timiInfoIcon(TIMI_INFO_GLYPH[widget.kind])" :size="18" class="timi-info-card__glyph" aria-hidden="true" />
        <div class="timi-info-card__copy">
          <h3>{{ widget.title }}</h3>
          <p v-if="widget.subtitle" class="timi-info-card__detail">{{ widget.subtitle }}</p>
        </div>
      </header>
      <ul class="timi-info-card__items" :class="{ 'is-grid': gridKinds.has(widget.kind) && widget.items.length > 1 }">
        <li v-for="(item, row) in widget.items" :key="row" class="timi-info-card__item">
          <div class="timi-info-card__main">
            <div v-if="widget.kind === 'progress' && infoRatio(item) !== null" class="timi-info-card__meter"
              role="progressbar" :aria-label="item.label" :aria-valuemin="0" :aria-valuemax="100" :aria-valuenow="percent(item)">
              <svg width="62" height="62" viewBox="0 0 66 66" aria-hidden="true">
                <circle cx="33" cy="33" r="27" class="timi-info-card__ring-track" />
                <circle cx="33" cy="33" r="27" pathLength="100" :stroke-dasharray="percent(item) + ' 100'" transform="rotate(-90 33 33)" class="timi-info-card__ring-progress" />
              </svg>
              <span>{{ percent(item) }}%</span>
            </div>
            <span v-else class="timi-info-card__item-icon" aria-hidden="true">
              <template v-if="timelineKinds.has(widget.kind)">{{ row + 1 }}</template>
              <component v-else :is="timiInfoIcon(item.icon || TIMI_INFO_GLYPH[widget.kind])" :size="17" />
            </span>
            <div class="timi-info-card__copy">
              <span v-if="largeValue(widget.kind) && itemValue(item)" class="timi-info-card__big">{{ itemValue(item) }}</span>
              <span class="timi-info-card__label">{{ item.label }}</span>
              <span v-if="!largeValue(widget.kind) && itemValue(item)" class="timi-info-card__value">{{ itemValue(item) }}</span>
              <span v-if="item.detail" class="timi-info-card__detail">{{ item.detail }}</span>
            </div>
          </div>
          <div v-if="barRatio(widget, row) !== null" class="timi-info-card__track" aria-hidden="true">
            <span :style="{ inlineSize: (barRatio(widget, row)! * 100) + '%' }" />
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
<script setup lang="ts">
import { infoRatio, infoComparable, normalizeTimiInfoWidgets, type TimiInfoItem, type TimiInfoKind, type TimiInfoWidget } from '~/shared/timiNativeInfo'
import { TIMI_INFO_GLYPH, timiInfoIcon } from '~/utils/timiInfoIcons'

const props = defineProps<{ widgets?: unknown }>()
const cards = computed(() => normalizeTimiInfoWidgets(props.widgets))
const gridKinds = new Set<TimiInfoKind>(['metric', 'weather', 'facts', 'nutrition', 'conversion', 'countdown'])
const timelineKinds = new Set<TimiInfoKind>(['timeline', 'schedule', 'recipe'])
const barKinds = new Set<TimiInfoKind>(['comparison', 'ranking', 'chart', 'budget'])
const largeValue = (kind: TimiInfoKind) => gridKinds.has(kind)
const itemValue = (item: TimiInfoItem) => item.value ?? (item.number === undefined ? '' : String(item.number) + (item.unit ? ' ' + item.unit : ''))
const percent = (item: TimiInfoItem) => Math.round((infoRatio(item) ?? 0) * 100)
const barRatio = (widget: TimiInfoWidget, index: number) => barKinds.has(widget.kind) ? infoComparable(widget.items)?.[index] ?? null : null
</script>
<style scoped lang="scss">
.timi-info-widgets {
  display: grid;
  min-inline-size: 0;
  inline-size: 100%;
  gap: var(--space-2);
}
.timi-info-card {
  @include card-surface-surface;
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  border-radius: var(--radius-lg);
  padding: var(--space-2);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
  &__header {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-1);
  }
  &__glyph {
    flex: 0 0 auto;
    color: var(--timi-accent, var(--color-accent));
    margin-block-start: var(--inline-glyph-optical-offset);
  }
  h3 {
    margin: 0;
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
  }
  p { margin: 0; }
  &__copy {
    display: grid;
    min-inline-size: 0;
    gap: calc(var(--space-1) / 2);
    flex: 1;
  }
  &__items {
    display: grid;
    gap: var(--space-1);
    padding: 0;
    margin: 0;
    list-style: none;
    &.is-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 116px), 1fr)); }
  }
  &__item {
    min-inline-size: 0;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2);
    border-radius: var(--radius-md);
    border: var(--ui-border);
    background-color: color-mix(in srgb, var(--color-text-primary) 3%, transparent);
  }
  &__main {
    display: flex;
    min-inline-size: 0;
    align-items: center;
    gap: var(--space-2);
  }
  .is-grid &__main {
    align-items: flex-start;
    flex-direction: column;
    min-block-size: 74px;
  }
  &__item-icon {
    @include card-head-icon;
    color: var(--timi-accent, var(--color-accent));
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }
  .is-grid &__item-icon {
    background: transparent;
    inline-size: var(--space-5);
    block-size: var(--space-5);
  }
  &__label {
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    line-height: var(--leading-normal);
  }
  &__value, &__big {
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-tight);
  }
  &__value { font-size: var(--text-md); }
  &__big { font-size: var(--text-xl); }
  &__detail {
    font-size: var(--text-xs);
    color: var(--color-text-secondary);
    line-height: var(--leading-normal);
  }
  &__meter {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    inline-size: 62px;
    block-size: 62px;
  }
  &__meter svg, &__meter span { grid-area: 1 / 1; }
  &__meter span {
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }
  &__ring-track, &__ring-progress {
    fill: none;
    stroke-width: 5;
  }
  &__ring-track {
    stroke: var(--ui-border-color, var(--color-text-secondary));
    opacity: 0.45;
  }
  &__ring-progress {
    stroke: var(--timi-accent, var(--color-accent));
    stroke-linecap: round;
  }
  &__track {
    block-size: 6px;
    border-radius: var(--radius-full);
    overflow: hidden;
    background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  }
  &__track span {
    display: block;
    block-size: 100%;
    background: var(--timi-accent, var(--color-accent));
    border-radius: inherit;
  }
}
</style>
