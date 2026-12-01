<template>
  <div class="header-agent-button">
    <svg class="header-agent-button__defs" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="header-agent-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop class="header-agent-stop header-agent-stop--edge" offset="0%" />
          <stop class="header-agent-stop header-agent-stop--core" offset="55%" />
          <stop class="header-agent-stop header-agent-stop--tail" offset="100%" />
        </linearGradient>
      </defs>
    </svg>
    <AppButton
      class="header-agent-trigger"
      variant="ghost"
      icon-only
      aria-label="AI"
      @click.stop="emit('toggle')"
    >
      <Sparkles :size="20" aria-hidden="true" />
    </AppButton>
  </div>
</template>

<script setup lang="ts">
import { Sparkles } from 'lucide-vue-next'

defineProps<{
  expanded?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle'): void
}>()
</script>

<style scoped lang="scss">
.header-agent-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  @include mobile {
    display: none;
  }
}

.header-agent-button__defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}

/* Один акцент: светлая кромка → центр → мягкий хвост, всё замесы --color-accent */
.header-agent-stop--edge {
  stop-color: color-mix(in srgb, var(--color-accent) 70%, white);
}

.header-agent-stop--core {
  stop-color: var(--color-accent);
}

.header-agent-stop--tail {
  stop-color: color-mix(in srgb, var(--color-accent) 70%, transparent);
}

.header-agent-trigger {
  position: relative;
}

.header-agent-trigger :deep(svg) {
  color: var(--color-accent);
  stroke: url(#header-agent-gradient);
}
</style>
