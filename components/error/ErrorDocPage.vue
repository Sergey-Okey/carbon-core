<template>
  <main class="error-page">
    <div class="error-shell">
      <NuxtLink class="brand" to="/" @click.prevent="goHome">
        <img src="/favicon.svg" alt="" aria-hidden="true" />
        <span>CORE OF LIFE</span>
      </NuxtLink>

      <section class="error-center">
        <span class="eyebrow">{{ eyebrow }}</span>
        <p class="error-code" aria-hidden="true">{{ code }}</p>
        <h1>{{ title }}</h1>
        <p class="description">{{ description }}</p>
        <p v-if="joke" class="joke">{{ joke }}</p>

        <div class="actions">
          <AppButton variant="primary" @click="handlePrimaryAction">
            <RefreshCw v-if="primaryAction === 'reload'" :size="17" />
            <Home v-else :size="17" />
            {{ primaryLabel }}
          </AppButton>
          <AppButton
            v-if="primaryAction === 'reload'"
            variant="secondary"
            @click="goHome"
          >
            На главную
          </AppButton>
        </div>
      </section>

      <p class="footer-note">Код ошибки: {{ code }}</p>
    </div>
  </main>
</template>

<script setup lang="ts">
import { Home, RefreshCw } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    code: number | string
    eyebrow: string
    title: string
    description: string
    joke: string
    primaryLabel?: string
    primaryAction?: 'home' | 'reload'
  }>(),
  {
    primaryLabel: 'На главную',
    primaryAction: 'home',
  }
)

function goHome() {
  if (typeof window === 'undefined') return
  window.location.assign('/')
}

function handlePrimaryAction() {
  if (props.primaryAction === 'reload') {
    window.location.reload()
    return
  }

  goHome()
}
</script>

<style scoped lang="scss">
.error-page {
  box-sizing: border-box;
  min-height: 100vh;
  min-height: 100dvh;
  padding: var(--space-4);
  background: var(--color-bg);
  color: var(--color-text-primary);

  @media (min-width: 768px) {
    padding: var(--space-6);
  }
}

.error-shell {
  @include nest-shell(var(--radius-lg), var(--panel-padding));
  @include surface-panel;
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: var(--panel-gap);
  box-sizing: border-box;
  width: 100%;
  max-width: 720px;
  min-height: calc(100vh - var(--space-8));
  min-height: calc(100dvh - var(--space-8));
  margin: 0 auto;
  border: var(--ui-border);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  letter-spacing: 0.04em;
  text-decoration: none;
  text-transform: uppercase;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  img {
    flex: 0 0 auto;
    width: var(--space-7);
    height: var(--space-7);
  }
}

.error-center {
  display: grid;
  align-content: center;
  justify-items: start;
  gap: var(--space-3);
  width: 100%;
  min-width: 0;
}

.eyebrow {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.08em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
  min-width: 0;
  max-width: 100%;
}

.error-code {
  margin: 0;
  color: color-mix(in srgb, var(--color-text-primary) 16%, transparent);
  font-family: var(--font-sans);
  font-size: clamp(4.5rem, 18vw, 8rem);
  font-weight: var(--weight-bold);
  line-height: 0.9;
  letter-spacing: -0.06em;
  user-select: none;
}

h1 {
  margin: 0;
  max-width: 22ch;
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-size: clamp(var(--text-xl), 4vw, var(--heading-1-size));
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: -0.03em;
}

.description,
.joke {
  margin: 0;
  max-width: 42ch;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.joke {
  color: var(--color-text-muted);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
  width: 100%;
}

.footer-note {
  margin: 0;
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

@include mobile {
  .error-shell {
    min-height: calc(100dvh - var(--space-8));
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr;

    :deep(.app-button) {
      width: 100%;
    }
  }
}
</style>
