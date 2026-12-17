<template>
  <aside class="stage-proposals" aria-label="Предложения Тими" @keydown.esc.stop="emit('dismiss')">
    <header class="stage-proposals__head">
      <span class="stage-proposals__sign">
        <TimiAvatar :size="16" />
        Тими
      </span>
      <button type="button" class="stage-proposals__close" aria-label="Убрать предложения"
        @click="emit('dismiss')">
        <X :size="16" aria-hidden="true" />
      </button>
    </header>

    <p class="stage-proposals__anchor">
      После этапа <strong>«{{ stageName }}»</strong>
    </p>

    <p v-if="loading" class="stage-proposals__state" role="status">Тими подбирает следующие шаги…</p>
    <template v-else-if="applied">
      <p class="stage-proposals__state" role="status">План обновлён</p>
      <AppButton variant="secondary" @click="emit('undo')">Отменить изменения</AppButton>
    </template>
    <template v-else-if="error">
      <p class="stage-proposals__state" role="alert">{{ error }}</p>
      <AppButton variant="secondary" @click="emit('retry')">Повторить</AppButton>
    </template>
    <template v-else>
      <p v-if="draft.some(item => item.task)" class="stage-proposals__state">
        {{ capacity ? 'Какие задачи добавить на неделю?' : 'Лимит задач на неделю исчерпан' }}
      </p>
      <div v-if="draft.some(item => item.task)" class="stage-proposals__list">
        <template v-for="(item, index) in draft" :key="item.title">
          <label v-if="item.task" :for="`proposal-task-${index}`" class="stage-proposals__task">
            <input :id="`proposal-task-${index}`" v-model="item.includeTask"
              @change="emit('change', index, ($event.target as HTMLInputElement).checked)" type="checkbox"
              :aria-label="`${item.title} — ${item.task}`"
              :disabled="!item.includeTask && selected >= capacity" />
            {{ index + 1 }} · {{ item.task }}
          </label>
        </template>
      </div>
    </template>
    <footer v-if="!applied">
      <AppButton variant="ghost" @click="emit('dismiss')">Отмена</AppButton>
      <AppButton v-if="draft.length" variant="primary" :disabled="selected > capacity"
        @click="emit('accept', draft)">Применить</AppButton>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import type { StageChange } from '~/utils/stageContinuation'

const props = defineProps<{
  stageName: string
  items: StageChange[]
  loading: boolean
  capacity: number
  applied: boolean
  error: string
}>()

const emit = defineEmits<{ change: [index: number, includeTask: boolean]; accept: [items: StageChange[]]; dismiss: []; retry: []; undo: [] }>()
const draft = ref<StageChange[]>([])
watch(() => props.items, (items) => {
  draft.value = items.map(item => ({ ...item }))
}, { immediate: true })
const selected = computed(() => draft.value.filter(item => item.includeTask).length)
</script>

<style scoped lang="scss">
.stage-proposals {
  position: absolute;
  inset-block-start: calc(var(--space-4) + var(--space-14));
  inset-inline-end: var(--space-4);
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  inline-size: min(340px, calc(100% - var(--space-8)));
  max-block-size: min(70%, 520px);
  padding: var(--space-3);
  overflow-wrap: anywhere;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-md);

  footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  @media (max-width: 767px) {
    inset-block-start: var(--space-3);
    inset-inline: var(--space-3);
    inline-size: auto;
  }
}

.stage-proposals__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.stage-proposals__sign {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  :deep(svg) { color: var(--color-agent-gradient-core); }
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-primary);
}

.stage-proposals__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  }
}

.stage-proposals__anchor {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.stage-proposals__state {
  @include body-text;
  margin: 0;
  color: var(--color-text-secondary);
}

.stage-proposals__list {
  display: grid;
  min-block-size: 0;
  overflow-y: auto;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.stage-proposals__task {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-block-size: var(--control-height-sm);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  border-radius: var(--radius-sm);
  padding-inline: var(--space-2);
  cursor: pointer;

  &:has(input:checked) {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  input {
    flex-shrink: 0;
    accent-color: var(--color-agent-gradient-core);
    &:focus-visible { outline: 2px solid var(--color-accent); }
  }
}
</style>
