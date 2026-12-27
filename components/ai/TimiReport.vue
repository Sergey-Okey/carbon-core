<template>
  <div class="timi-report">
    <header class="timi-report__head">
      <div class="timi-report__heading">
        <h2 class="timi-report__title">{{ presentation.heading }}</h2>
        <span class="timi-report__count" role="status" aria-live="polite">{{ countLabel }}</span>
      </div>
      <button
        ref="closeEl"
        type="button"
        class="timi-report__close"
        aria-label="Закрыть отчёт"
        @click="emit('close')"
      >
        <X :size="18" aria-hidden="true" />
      </button>
    </header>

    <div ref="listEl" class="timi-report__list">
      <div
        v-for="item in actions"
        :key="item.id"
        class="timi-report__row"
        :class="{ 'is-warn': item.kind === 'warn' }"
      >
        <span class="timi-report__icon" aria-hidden="true">
          <component :is="item.kind !== 'warn' && !presentation.serverVerified ? Clock3 : TIMI_ACTION_ICONS[item.kind]" :size="16" />
        </span>
        <span class="timi-report__text">
          <span v-if="item.kind === 'warn'" class="timi-report__warn">Не выполнено</span>
          {{ item.text }}
        </span>
        <button
          v-if="item.undoable"
          type="button"
          class="timi-report__undo"
          :aria-label="`Отменить: ${item.text}`"
          @click="emit('undo', item.id); keepFocus($event)"
        >
          <Undo2 :size="16" aria-hidden="true" />
        </button>
      </div>
    </div>

    <button type="button" class="timi-report__done" @click="emit('close')">
      Готово
    </button>
  </div>
</template>

<script setup lang="ts">
import Clock3 from 'lucide-vue-next/dist/esm/icons/clock-3.js'
import { timiActionPresentation, type TimiActionReceiptStatus } from '~/utils/timiActionStatus'
import AlertCircle from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Undo2 from 'lucide-vue-next/dist/esm/icons/undo-2.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { pluralRu } from '~/utils/pluralRu'
import type { TimiActionReport } from '~/composables/useTimi'

const props = defineProps<{ actions: TimiActionReport[]; receiptStatus?: TimiActionReceiptStatus }>()
const presentation = computed(() => timiActionPresentation(props.actions, props.receiptStatus))
const emit = defineEmits<{ close: []; undo: [id: string] }>()

const TIMI_ACTION_ICONS: Record<TimiActionReport['kind'], typeof Plus> = {
  add: Plus,
  archive: Archive,
  remove: Trash2,
  complete: Check,
  update: Pencil,
  warn: AlertCircle,
}

const closeEl = ref<HTMLButtonElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const countLabel = computed(() => {
  const count = props.actions.length
  return `${count} ${pluralRu(count, 'строка', 'строки', 'строк')}`
})

function keepFocus(event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement | null
  const undoButtons = Array.from(listEl.value?.querySelectorAll<HTMLButtonElement>('.timi-report__undo') ?? [])
  const index = button ? undoButtons.indexOf(button) : -1
  nextTick(() => {
    const buttons = listEl.value?.querySelectorAll<HTMLButtonElement>('.timi-report__undo')
    const target = buttons?.[index] ?? buttons?.[index - 1] ?? closeEl.value
    target?.focus()
  })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  closeEl.value?.focus()
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped lang="scss">
.timi-report {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  min-block-size: 0;
  inline-size: 100%;
}

.timi-report__head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-block-end: var(--space-2);
  border-block-end: 1px solid var(--ui-border);
}

.timi-report__heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-inline-size: 0;
}

.timi-report__title {
  margin: 0;
  color: var(--input-text-ink, var(--color-text-primary));
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  @include text-ellipsis;
}

.timi-report__count {
  @include caption-text;
  flex: 0 0 auto;
  color: var(--color-text-secondary);
}

.timi-report__close {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: 1px solid var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color, var(--color-accent));
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--adaptive-icon-color, var(--color-accent));
      background: color-mix(in srgb, var(--color-surface-2) 70%, transparent);
    }
  }
}

.timi-report__list {
  display: grid;
  flex: 1;
  align-content: start;
  gap: var(--space-1);
  min-block-size: 0;
  padding-block: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;

  @include hide-scrollbar;
}

.timi-report__row {
  display: grid;
  grid-template-columns: var(--space-7) minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-2) 82%, transparent);
  color: var(--input-text-ink, var(--color-text-primary));

  &.is-warn {
    color: var(--color-warning);
  }
}

.timi-report__icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
}

.timi-report__text {
  min-inline-size: 0;
  overflow-wrap: break-word;
  line-height: var(--leading-normal);
  text-align: start;
}

.timi-report__warn {
  margin-inline-end: var(--space-1);
  color: var(--color-warning);
  font-weight: var(--weight-semibold);
}

.timi-report__undo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--adaptive-icon-color, var(--color-accent)) 45%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--glass-surface) 55%, transparent);
  color: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color, var(--color-accent));
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--base-accent, var(--color-accent)) 12%, transparent);
      border-color: var(--adaptive-icon-color, var(--color-accent));
    }
  }
}

.timi-report__done {
  flex: 0 0 auto;
  inline-size: 100%;
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-4);
  border: 1px solid color-mix(in srgb, var(--base-accent, var(--color-accent)) 60%, transparent);
  border-radius: var(--radius-full);
  background-color: var(--base-accent, var(--color-accent));
  color: var(--accent-ink, var(--color-text-inverse));
  font: inherit;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    opacity var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid var(--input-text-ink, var(--color-text-primary));
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      filter: brightness(1.1);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .timi-report__close,
  .timi-report__undo,
  .timi-report__done {
    transition: none;
  }
}
</style>