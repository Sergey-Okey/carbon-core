<template>
  <div class="dock-status">
    <div class="dock-status__request">
      <span>{{ request }}</span>
    </div>
    <div class="dock-status__result" :class="{ 'is-busy': busy, 'is-error': failed }" role="status">
      <i aria-hidden="true" />
      <span>{{ result }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">

defineProps<{ request: string; result: string; busy: boolean; failed: boolean }>()
</script>

<style scoped lang="scss">
.dock-status {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-1);
  padding: var(--space-2);
  border-block-end: var(--ui-border);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  color: var(--color-text-primary);
}

.dock-status__request,
.dock-status__result {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-inline: var(--space-2);
}

.dock-status__request {
  padding-block-start: var(--space-2);
  color: var(--color-text-secondary);
  span { @include text-ellipsis; }
}

.dock-status__result {
  gap: var(--space-3);
  padding-block: var(--space-2);
  align-items: flex-start;

  i {
    flex: none;
    margin-block-start: var(--space-2);
    inline-size: var(--space-2);
    block-size: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--color-agent-gradient-core);
  }

  span {
    max-block-size: min(28dvh, 12em);
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  &.is-error i { background: var(--color-error); }
}
</style>
