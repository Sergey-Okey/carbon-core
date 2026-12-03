<template>
  <nav class="social-links" :class="{ 'social-links--compact': compact }" :aria-label="label">
    <ul class="social-links__list">
      <li v-for="channel in channels" :key="channel.id">
        <a
          class="social-links__link"
          :href="channel.url"
          :aria-label="socialAriaLabel(channel)"
          :title="channel.handle"
          target="_blank"
          rel="noopener noreferrer"
        >
          <component :is="channelIcons[channel.id]" :size="compact ? 16 : 18" aria-hidden="true" />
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
  }>(),
  {
    label: 'COF Board в соцсетях',
    compact: false,
    ids: undefined,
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
</style>
