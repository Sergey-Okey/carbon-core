<template>
  <component
    :is="href ? 'a' : 'button'"
    :type="href ? undefined : type"
    :href="isDisabled ? undefined : href"
    :role="href && isDisabled ? 'link' : undefined"
    :aria-disabled="href && isDisabled ? true : undefined"
    :tabindex="href && isDisabled ? -1 : undefined"
    @click.capture="guardLink"
    class="app-button"
    :class="[`variant-${variant}`, `size-${size}`, { icon: iconOnly }]"
    :disabled="href ? undefined : isDisabled"
    :aria-busy="loading || undefined"
    :data-disabled="isDisabled ? '' : undefined"
    :data-loading="loading ? '' : undefined"
  >
    <AppSpinner
      v-if="loading && iconOnly"
      class="app-button__spinner"
      size="md"
      :shape="spinner"
      aria-hidden="true"
    />
    <span
      class="label"
      :class="{
        'is-loading-icon': loading && iconOnly,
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
    href?: string
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'link'
    size?: 'sm' | 'md' | 'lg'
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

function guardLink(event: MouseEvent) {
  if (!props.href || !isDisabled.value) return
  event.preventDefault()
  event.stopImmediatePropagation()
}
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
  border-radius: var(--radius-sm);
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
    outline: 2px solid var(--color-accent);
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
    opacity: 1;
    cursor: wait;
  }

  &[data-loading]:not(.icon)::after {
    position: absolute;
    inset-inline: var(--space-3);
    inset-block-end: 2px;
    block-size: 2px;
    border-radius: var(--radius-full);
    background: linear-gradient(90deg, transparent, currentColor, transparent);
    background-size: 200% 100%;
    opacity: 0.6;
    content: '';
    pointer-events: none;

    @media (prefers-reduced-motion: no-preference) {
      animation: button-activity 1.4s ease-in-out infinite alternate;
    }
  }
}

.label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-width: 0;

  &.is-loading-icon {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}


@keyframes button-activity {
  from { background-position: 100% 0; }
  to { background-position: 0 0; }
}

.app-button__spinner {
  position: absolute;
  inset: 0;
  margin: auto;
}

.size-md {
  min-height: var(--control-height-md);
  padding-inline: var(--space-4);
  font-size: var(--control-font-md);
}

.size-lg {
  min-height: var(--control-height-lg);
  padding-inline: var(--space-6);
  font-size: var(--control-font-lg);
}

.size-sm {
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  font-size: var(--control-font-sm);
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
  color: var(--color-accent-ink, var(--color-bg));

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      opacity: 0.88;
    }
  }
}

.variant-secondary:not(.icon) {
  border: var(--ui-border);
  background: var(--color-surface-1);
  color: var(--color-text-primary);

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
.size-md.variant-link,
.size-lg.variant-link {
  min-height: 0;
  padding: 0;
  font-size: var(--body-size);
}

@media (pointer: coarse), (max-width: 767px) {
  .icon {
    inline-size: var(--space-11);
    block-size: var(--space-11);
    min-height: var(--space-11);
  }
}
</style>
