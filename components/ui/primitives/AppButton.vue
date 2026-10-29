<template>
  <component
    :is="href ? 'a' : 'button'"
    :type="href ? undefined : type"
    :href="href"
    class="app-button"
    :class="[`variant-${variant}`, `size-${size}`, { icon: iconOnly }]"
    :disabled="href ? undefined : isDisabled"
    :aria-busy="loading || undefined"
    :data-disabled="isDisabled ? '' : undefined"
    :data-loading="loading ? '' : undefined"
  >
    <AppSpinner
      v-if="loading"
      class="app-button__spinner"
      size="md"
      :shape="spinner"
      aria-hidden="true"
    />
    <span
      class="label"
      :class="{
        'is-loading-icon': loading && iconOnly,
        'is-loading-text': loading && !iconOnly,
      }"
    >
      <slot />
    </span>
  </component>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    type?: 'button' | 'submit' | 'reset'
    /**
     * Ссылка: когда задан — примитив рендерит `<a>` вместо `<button>`. Нужен для
     * внешних переходов (target/rel тогда приходят через fallthrough-атрибуты),
     * чтобы кнопка-ссылка оставалась тем же примитивом, а не рукописным «пиллом».
     */
    href?: string
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'link'
    size?: 'sm' | 'md'
    iconOnly?: boolean
    disabled?: boolean
    loading?: boolean
    spinner?: 'circle' | 'cube'
  }>(),
  {
    type: 'button',
    href: undefined,
    variant: 'secondary',
    size: 'md',
    iconOnly: false,
    disabled: false,
    loading: false,
    spinner: 'circle',
  }
)

const isDisabled = computed(() => props.disabled || props.loading)
</script>

<style scoped lang="scss">
.app-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-width: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  font: inherit;
  font-weight: var(--weight-medium);
  line-height: var(--leading-none);
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 2px;
  }

  &:active:not(:disabled):not([data-disabled]):not([data-loading]) {
    transform: scale(0.96);
  }

  &:disabled,
  &[data-disabled] {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &[data-loading] {
    cursor: wait;
  }
}

.label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-width: 0;

  &.is-loading-text {
    opacity: 0;
  }

  &.is-loading-icon {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
}


.app-button__spinner {
  position: absolute;
  inset: 0;
  margin: auto;
}

.size-md {
  min-height: var(--control-height-md);
  padding-inline: var(--space-4);
  font-size: var(--text-sm);
}

.size-sm {
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  font-size: var(--text-xs);
}

.icon {
  position: relative;
  inline-size: var(--control-icon-size);
  block-size: var(--control-icon-size);
  min-height: var(--control-icon-size);
  padding-inline: 0;
  border: none;
  border-radius: var(--radius-full);
}

.variant-primary {
  background: var(--color-accent);
  color: var(--color-bg);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      opacity: 0.88;
    }
  }
}

.variant-secondary:not(.icon) {
  border: var(--ui-border);
  background: transparent;
  color: var(--color-text-secondary);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }
}

.variant-danger {
  border: none;
  background: var(--color-error);
  color: var(--color-bg);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      opacity: 0.88;
    }
  }
}

.variant-ghost {
  border: none;
  color: var(--color-text-secondary);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }
}

.variant-link {
  min-height: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: var(--body-size);
  font-weight: var(--weight-medium);
  line-height: var(--body-leading);
  white-space: normal;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      background: transparent;
      color: var(--color-accent);
    }
  }
}

.size-sm.variant-link,
.size-md.variant-link {
  min-height: 0;
  padding: 0;
  font-size: var(--body-size);
}

@media (pointer: coarse), (max-width: 767px) {
  .size-md:not(.variant-link),
  .size-sm:not(.variant-link) {
    min-height: var(--space-11);
  }

  .icon {
    inline-size: var(--space-11);
    block-size: var(--space-11);
    min-height: var(--space-11);
  }
}
</style>
