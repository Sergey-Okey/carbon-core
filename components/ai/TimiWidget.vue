<template>
  <TimiInfoWidgets v-if="legacy" :widgets="[legacy]" />
  <section v-else class="timi-widget" :class="`timi-widget--${widget.kind}`" :aria-label="widget.title || 'Ответ Тими'">
    <header v-if="widget.title" class="timi-widget__head">
      <span class="timi-widget__title">{{ widget.title }}</span>
    </header>

    <ol v-if="widget.presentation === 'tree'" class="timi-widget__tree" aria-label="Дерево этапов плана">
      <li v-for="node in treeNodes" :key="node.index" class="timi-widget__tree-node"
        :data-stage="node.index + 1" :data-depth="node.depth" :style="{ '--tree-depth': Math.min(node.depth, 6) }">
        <div class="timi-widget__card">
          <span class="timi-widget__sequence-index">Этап {{ node.index + 1 }} · {{ node.parent === undefined ? 'Начальный этап' : 'После этапа ' + (node.parent + 1) }}</span>
          <span class="timi-widget__label">{{ node.item.label }}</span>
          <span v-if="node.item.hint" class="timi-widget__hint">{{ node.item.hint }}</span>
        </div>
      </li>
    </ol>

    <ol v-else-if="widget.presentation === 'sequence'" class="timi-widget__sequence" tabindex="0" aria-label="Этапы предложенного плана">
      <li v-for="(item, index) in widget.items" :key="index" class="timi-widget__card">
        <span class="timi-widget__sequence-index">Этап {{ index + 1 }}</span>
        <span class="timi-widget__label">{{ item.label }}</span>
        <span v-if="item.hint" class="timi-widget__hint">{{ item.hint }}</span>
      </li>
    </ol>

    <ul v-else-if="widget.kind === 'stats' && !hasActions" class="timi-widget__stats">
      <li v-for="(item, index) in widget.items" :key="index" class="timi-widget__stat">
        <span class="timi-widget__stat-value">{{ item.value || item.label }}</span>
        <span class="timi-widget__stat-label">{{ item.value ? item.label : item.hint }}</span>
      </li>
    </ul>

    <ul v-else-if="widget.kind === 'list' || hasActions" class="timi-widget__list">
      <li v-for="(item, index) in widget.items" :key="index" class="timi-widget__row">
        <span class="timi-widget__icon" aria-hidden="true">
          <component :is="iconOf(item)" :size="16" />
        </span>
        <span class="timi-widget__copy">
          <span class="timi-widget__label">{{ item.label }}</span>
          <span v-if="item.hint" class="timi-widget__hint">{{ item.hint }}</span>
        </span>
        <span v-if="item.value && !item.actions?.length" class="timi-widget__value">{{ item.value }}</span>
        <span v-if="item.actions?.length" class="timi-widget__actions">
          <button
            v-for="action in item.actions"
            :key="action"
            type="button"
            class="timi-widget__action"
            :aria-label="actionLabels[action] + ': ' + item.label"
            @click="chooseAction(index, action)"
          >
            <component :is="actionMeta[action]" :size="14" aria-hidden="true" />
          </button>
        </span>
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
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Clock from 'lucide-vue-next/dist/esm/icons/clock.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import type { TimiWidget, TimiWidgetActionKind } from '~/composables/useTimi'
import { timiIcon } from '~/utils/timiIcons'
import { legacyInfoWidget } from '~/shared/timiNativeInfo'
import TimiInfoWidgets from './TimiInfoWidgets.vue'
import { useConfirm } from '~/composables/useConfirm'

const props = defineProps<{ widget: TimiWidget }>()
const hasActions = computed(() => props.widget.items.some(item => item.actions?.length))
const legacy = computed(() => props.widget.presentation ? null : legacyInfoWidget(props.widget))
const treeNodes = computed(() => {
  const items = props.widget.items
  const children = new Map<number | undefined, number[]>()
  function parentOf(index: number) {
    const parent = items[index].parent
    return typeof parent === 'number' && Number.isInteger(parent) && parent >= 0 && parent < index ? parent : undefined
  }
  for (const [index] of items.entries()) {
    const parent = parentOf(index)
    const group = children.get(parent) ?? []
    group.push(index)
    children.set(parent, group)
  }
  const result: Array<{ index: number; depth: number; parent?: number; item: TimiWidget['items'][number] }> = []
  function visit(index: number, depth: number) {
    result.push({ index, depth, parent: parentOf(index), item: items[index] })
    for (const child of children.get(index) ?? []) visit(child, depth + 1)
  }
  for (const root of children.get(undefined) ?? []) visit(root, 0)
  return result
})

const emit = defineEmits<{
  (event: 'action', payload: { index: number; action: TimiWidgetActionKind }): void
}>()

const actionMeta: Record<TimiWidgetActionKind, typeof Check> = {
  complete: Check,
  snooze: Clock,
  remove: Trash2,
}

const actionLabels: Record<TimiWidgetActionKind, string> = {
  complete: 'Выполнить',
  snooze: 'Отложить',
  remove: 'Удалить',
}

const { confirm } = useConfirm()
async function chooseAction(index: number, action: TimiWidgetActionKind) {
  const item = props.widget.items[index]
  if (!item?.actions?.includes(action)) return
  if (action === 'remove' && !await confirm('Удалить напоминание «' + item.label + '»?')) return
  // The widget could have been replaced while a confirmation was visible.
  if (props.widget.items[index] !== item || !item.actions?.includes(action)) return
  emit('action', { index, action })
}

function iconOf(item: { icon?: string }) {
  return timiIcon(item.icon)
}
</script>

<style scoped lang="scss">
.timi-widget {
  @include card-surface-surface;
  display: grid;
  min-inline-size: 0;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  color: var(--color-text-primary);

  &__head {
    @include card-head;
    gap: var(--space-2);
    padding-block-end: var(--space-2);
  }

  &__title {
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
    color: var(--color-text-primary);
  }

  &__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(74px, 1fr));
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__stat {
    display: grid;
    min-inline-size: 0;
    gap: var(--space-1);
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    border: var(--ui-border);
  }

  &__stat-value {
    font-size: var(--text-xl);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    overflow-wrap: anywhere;
  }

  &__stat-label {
    @include caption-text;
    color: var(--color-text-secondary);
    overflow-wrap: anywhere;
  }

  &__tree {
    display: grid;
    gap: var(--space-1);
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    .timi-widget__hint { white-space: pre-line; overflow-wrap: anywhere; }
  }
  &__tree-node {
    min-inline-size: 0;
    margin-inline-start: calc(var(--tree-depth) * var(--space-2));
    &[data-depth]:not([data-depth='0']) {
      border-inline-start: var(--ui-border);
      padding-inline-start: var(--space-1);
    }
  }

  &__sequence {
    @include hide-scrollbar;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(min(88%, 180px), 1fr);
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    min-inline-size: 0;
    overflow-x: auto;
    scroll-snap-type: inline mandatory;
    list-style: none;
    &:focus-visible { @include focus-ring; }
    .timi-widget__card { scroll-snap-align: start; align-content: start; }
    .timi-widget__hint { white-space: pre-line; overflow-wrap: anywhere; }
  }
  &__sequence-index { font-size: var(--text-xs); font-weight: var(--weight-semibold); color: var(--timi-accent, var(--color-accent)); }

  &__list,
  &__cards {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__cards { grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); }

  &__row,
  &__card {
    display: grid;
    min-inline-size: 0;
    gap: var(--space-1);
    padding: var(--space-2);
    border-radius: var(--radius-sm);
  }

  &__card {
    border: var(--ui-border);
    background-color: var(--color-surface-1);
  }

  &__row {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-2);
  }

  &__row + &__row { border-block-start: var(--ui-border); }

  &__actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  &__action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--space-8);
    block-size: var(--space-8);
    padding: 0;
    border: var(--ui-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    cursor: pointer;
    transition: background-color var(--transition-standard), border-color var(--transition-standard);

    &:focus-visible { @include focus-ring; }

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background: var(--color-surface-2);
        color: var(--color-text-primary);
      }
    }
  }

  &__icon {
    @include card-head-icon;
    color: var(--color-text-secondary);
  }

  &__copy {
    display: grid;
    gap: var(--space-1);
    min-inline-size: 0;
  }

  &__label {
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    overflow-wrap: anywhere;
  }

  &__hint {
    @include caption-text;
    color: var(--color-text-secondary);
  }

  &__value {
    @include meta-text;
    font-weight: var(--weight-semibold);
    color: var(--color-text-primary);
    overflow-wrap: anywhere;
  }
}
</style>
