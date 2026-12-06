<template>
  <nav
    class="social-links"
    :class="{ 'social-links--compact': compact, 'social-links--brand': tone === 'brand' }"
    :aria-label="label"
  >
    <ul class="social-links__list">
      <li v-for="channel in channels" :key="channel.id">
        <a
          class="social-links__link"
          :data-channel="channel.id"
          :href="channel.url"
          :aria-label="socialAriaLabel(channel)"
          :title="channel.handle"
          target="_blank"
          rel="noopener noreferrer"
        >
          <component
            :is="channelIcons[channel.id]"
            :size="tone === 'brand' ? 18 : compact ? 16 : 18"
            :weight="tone === 'brand' ? 'fill' : undefined"
            aria-hidden="true"
          />
        </a>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import {
  PhInstagramLogo,
  PhTelegramLogo,
  PhThreadsLogo,
  PhTiktokLogo,
} from '@phosphor-icons/vue'
import {
  SOCIAL_CHANNELS,
  socialAriaLabel,
  socialLinksFor,
  type SocialChannelId,
} from '~/utils/socialLinks'

// Иконки — только из набора проекта: третий набор иконок правилами запрещён.
const channelIcons: Record<SocialChannelId, Component> = {
  telegram: PhTelegramLogo,
  instagram: PhInstagramLogo,
  tiktok: PhTiktokLogo,
  threads: PhThreadsLogo,
}

const props = withDefaults(
  defineProps<{
    label?: string
    /** Узкий вариант для подвала документов и страниц поддержки. */
    compact?: boolean
    ids?: SocialChannelId[]
    /** Фирменная заливка иконок: только для плашки подписки. */
    tone?: 'default' | 'brand'
  }>(),
  {
    label: 'COF Board в соцсетях',
    compact: false,
    ids: undefined,
    tone: 'default',
  }
)

const channels = computed(() =>
  props.ids ? socialLinksFor(props.ids) : SOCIAL_CHANNELS
)
</script>

<style scoped lang="scss">
.social-links__list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.social-links__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);
  text-decoration: none;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.social-links--compact .social-links__link {
  width: var(--space-7);
  height: var(--space-7);
}

.social-links--brand .social-links__link {
  inline-size: var(--space-10);
  block-size: var(--space-10);
  border-radius: var(--radius-full);
  color: var(--brand-on-solid);

  &[data-channel='telegram'] {
    background: linear-gradient(180deg, var(--brand-telegram-from), var(--brand-telegram-to));
  }

  &[data-channel='instagram'] {
    background: linear-gradient(
      45deg,
      var(--brand-instagram-1) 0%,
      var(--brand-instagram-2) 50%,
      var(--brand-instagram-3) 100%
    );
  }

  &[data-channel='tiktok'],
  &[data-channel='threads'] {
    background: var(--color-surface-3);
    color: var(--color-text-primary);

    &:hover {
      color: var(--color-text-primary);
    }
  }

  &:hover {
    background-clip: border-box;
    filter: brightness(1.08);
    color: var(--brand-on-solid);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}
</style>
