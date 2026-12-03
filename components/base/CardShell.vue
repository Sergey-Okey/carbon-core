<template>
  <article class="card-shell" :class="[`variant-${variant}`, { 'is-bare': bare }]">
    <header v-if="title || $slots.head" class="card-shell__head">
      <slot name="head">
        <div class="card-shell__title">
          <span v-if="icon" class="card-shell__icon" aria-hidden="true">
            <component :is="icon" :size="16" />
          </span>
          <div class="card-shell__copy">
            <h2>{{ title }}</h2>
            <p v-if="subtitle">{{ subtitle }}</p>
          </div>
        </div>
      </slot>
      <div v-if="$slots.aside || $slots.actions || aside" class="card-shell__meta">
        <div v-if="$slots.aside || aside" class="card-shell__aside">
          <slot name="aside">{{ aside }}</slot>
        </div>
        <slot name="actions" />
      </div>
    </header>

    <div class="card-shell__body" :aria-busy="state === 'loading' ? 'true' : undefined">
      <p v-if="state === 'error'" class="card-shell__state card-shell__state--error" role="alert">
        {{ errorText }}
      </p>
      <div v-else-if="state === 'loading'" class="card-shell__skeleton" role="status">
        <span class="card-shell__visually-hidden">{{ loadingText }}</span>
        <span class="card-shell__bar" aria-hidden="true" />
        <span class="card-shell__bar card-shell__bar--short" aria-hidden="true" />
        <span class="card-shell__bar" aria-hidden="true" />
      </div>
      <p v-else-if="state === 'empty'" class="card-shell__state">{{ emptyText }}</p>
      <slot v-else />
    </div>

    <footer v-if="$slots.footer || metric" class="card-shell__foot">
      <slot name="footer">
        <span class="card-shell__metric">{{ metric }}</span>
        <span v-if="metricLabel" class="card-shell__metric-label">{{ metricLabel }}</span>
      </slot>
    </footer>
  </article>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

export type CardState = 'ready' | 'loading' | 'empty' | 'error'
export type CardSurface = 'glass' | 'frosted' | 'surface'

withDefaults(
  defineProps<{
    title?: string
    subtitle?: string
    aside?: string
    icon?: Component
    metric?: string | number
    metricLabel?: string
    state?: CardState
    loadingText?: string
    emptyText?: string
    errorText?: string
    variant?: CardSurface
    bare?: boolean
  }>(),
  {
    title: undefined,
    subtitle: undefined,
    aside: undefined,
    icon: undefined,
    metric: undefined,
    metricLabel: undefined,
    state: 'ready',
    loadingText: 'Загружаем данные',
    emptyText: 'Пока нет данных за этот период',
    errorText: 'Не удалось загрузить данные. Попробуйте обновить',
    variant: 'glass',
    bare: false,
  }
)
</script>

<style scoped lang="scss">
.card-shell {
  @include card-base;

  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  box-sizing: border-box;
  min-width: 0;
  transition:
    outline-color var(--transition-standard),
    box-shadow var(--transition-standard),
    border-color var(--transition-standard);

  &.variant-glass {
    @include card-surface-glass;
  }

  &.variant-surface {
    @include card-surface-surface;
  }

  &.variant-frosted {
    @include card-surface-frosted;
  }

  &.is-bare {
    padding: 0;
    border: none;
    background: transparent;
    box-shadow: none;
  }
}

// Шапка карточки: иконка-чип, заголовок с подписью, метрика справа.
.card-shell__head {
  @include card-head;
}

.card-shell__title {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.card-shell__icon {
  @include card-head-icon;
}

.card-shell__copy {
  @include card-head-copy;
}

.card-shell__meta {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
}

.card-shell__aside {
  @include card-head-aside;
}

.card-shell__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

// Подвал: действие или метрика «крупное число + мелкая подпись».
.card-shell__foot {
  display: grid;
  gap: var(--space-1);
  margin-top: auto;
  padding-top: var(--space-3);
  border-top: 1px solid color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  color: var(--color-text-muted);
  font-size: var(--caption-size);
}

.card-shell__metric {
  color: var(--color-text-primary);
  font-size: var(--text-2xl);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-none);
}

.card-shell__metric-label {
  color: var(--color-text-muted);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
}

// Состояния: пусто и ошибка — текстом, загрузка — тихим скелетом без скачка высоты.
.card-shell__state {
  display: flex;
  align-items: center;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--body-size);
  line-height: var(--body-leading);
}

.card-shell__state--error {
  color: var(--color-error);
}

.card-shell__skeleton {
  display: grid;
  gap: var(--space-2);
  align-content: start;
}

.card-shell__bar {
  display: block;
  height: var(--space-3);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.card-shell__bar--short {
  width: 60%;
}

.card-shell__visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

// Единственная анимация примитива — дыхание скелета, и только если человек
// не просил её отключить.
@media (prefers-reduced-motion: no-preference) {
  .card-shell__bar {
    animation: card-shell-breathe var(--duration-emphasized) var(--ease-emphasized) infinite alternate;
  }
}

@keyframes card-shell-breathe {
  from {
    opacity: 0.55;
  }

  to {
    opacity: 1;
  }
}

@media (max-width: 767px) {
  .card-shell {
    gap: var(--space-3);
    padding: var(--space-4);
  }

  .card-shell__head {
    gap: var(--space-2);
    padding-bottom: var(--space-2);
  }

  .card-shell__title {
    gap: var(--space-2);
  }

  .card-shell__icon {
    width: var(--space-7);
    height: var(--space-7);
  }
}

@media (max-width: 420px) {
  .card-shell {
    padding: var(--space-3);
  }

  .card-shell__copy p {
    display: none;
  }
}
</style>
