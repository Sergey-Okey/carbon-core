<template>
  <div class="app-settings-row" role="group" :aria-labelledby="labelId" :aria-describedby="hint ? hintId : undefined">
    <div class="app-settings-row__body" :class="'is-' + layout">
      <div class="app-settings-row__summary">
        <span v-if="$slots.icon" class="app-settings-row__icon" aria-hidden="true"><slot name="icon" /></span>
        <div class="app-settings-row__copy">
          <span :id="labelId">{{ label }}</span>
          <p v-if="hint" :id="hintId">{{ hint }}</p>
        </div>
      </div>
      <div class="app-settings-row__control"><slot /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  label: string
  hint?: string
  layout?: 'inline' | 'responsive' | 'stack'
}>(), { layout: 'inline', hint: '' })

const labelId = useId()
const hintId = useId()
</script>

<style scoped lang="scss">
.app-settings-row {
  container: settings-row / inline-size;
  min-inline-size: 0;
  padding-block: var(--space-3);

  & + & { border-block-start: var(--ui-border); }
}

.app-settings-row__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3) var(--space-4);

  &.is-inline { grid-template-columns: minmax(0, 1fr) auto; }

  @container settings-row (min-width: 600px) {
    &.is-responsive {
      grid-template-columns: minmax(0, 3fr) minmax(16rem, 2fr);
    }
  }
}

.app-settings-row__summary {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-inline-size: 0;
}

.app-settings-row__icon {
  display: grid;
  place-items: center;
  flex: none;
  color: var(--color-text-secondary);
}

.app-settings-row__copy {
  min-inline-size: 0;
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  line-height: var(--leading-normal);
  overflow-wrap: anywhere;
  color: var(--color-text-primary);

  p {
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    font-weight: var(--weight-normal);
  }
}

.app-settings-row__control {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-inline-size: 0;
}
</style>
