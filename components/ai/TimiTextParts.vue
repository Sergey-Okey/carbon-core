<template>
  <template v-for="(part, index) in parts" :key="index">
    <strong v-if="part.kind === 'bold'">{{ part.text }}</strong>
    <em v-else-if="part.kind === 'italic'">{{ part.text }}</em>
    <code v-else-if="part.kind === 'code'">{{ part.text }}</code>
    <a v-else-if="part.kind === 'link'" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a>
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<script setup lang="ts">
import type { TimiTextPart } from '~/utils/timiResponseFormat'
defineProps<{ parts: TimiTextPart[] }>()
</script>

<style scoped lang="scss">
strong {
  color: var(--color-text-primary);
  font-weight: var(--weight-semibold);
}
code {
  color: var(--color-text-primary);
  font-family: var(--font-mono, monospace);
  background: var(--color-surface-raised, var(--color-bg));
  border-radius: var(--radius-sm);
  padding-inline: var(--space-1);
}
a {
  color: var(--timi-accent, var(--color-accent));
  text-decoration: none;
  font-weight: var(--weight-medium);
  overflow-wrap: anywhere;
}
</style>
