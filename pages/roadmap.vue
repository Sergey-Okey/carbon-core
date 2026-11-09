<template>
  <main class="roadmap-page">
    <nav class="roadmap-nav" aria-label="Публичные страницы">
      <NuxtLink class="roadmap-nav__brand" to="/onboarding">COF</NuxtLink>
      <div class="roadmap-nav__links">
        <NuxtLink to="/roadmap" aria-current="page">Roadmap</NuxtLink>
        <NuxtLink to="/onboarding">Onboarding</NuxtLink>
        <NuxtLink to="/support">Поддержка</NuxtLink>
        <NuxtLink to="/auth">Войти</NuxtLink>
      </div>
      <ThemeToggleButton class="roadmap-theme" />
    </nav>

    <header class="roadmap-hero">
      <p class="roadmap-eyebrow">Публичная карта продукта</p>
      <h1 class="roadmap-title">Что уже работает и что дальше</h1>
      <p class="roadmap-lead">
        Core of Life помогает вести задачи, привычки и цели в одном месте.
        Здесь видно, что уже готово, над чем мы работаем сейчас и что будет дальше.
      </p>
    </header>

    <section class="roadmap-progress" aria-label="Прогресс">
      <div class="roadmap-progress__head">
        <p class="roadmap-progress__title">
          <strong>{{ doneCount }}</strong> из {{ total }} этапов готово
        </p>
        <p v-if="current" class="roadmap-progress__now">
          Сейчас в работе: <strong>{{ current.title }}</strong>
        </p>
      </div>
      <div
        class="roadmap-progress__track"
        role="progressbar"
        aria-label="Готовность этапов"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progress"
      >
        <span class="roadmap-progress__fill" :style="{ width: `${progress}%` }" />
      </div>
    </section>

    <section class="roadmap-stages" aria-labelledby="roadmap-stages-title">
      <div class="roadmap-stages__head">
        <h2 id="roadmap-stages-title" class="roadmap-stages__title">Этапы</h2>
        <p class="roadmap-stages__note">
          Сверху вниз: что готово, что в работе и что впереди.
        </p>
      </div>

      <ol class="roadmap-list">
        <li
          v-for="item in items"
          :key="item.id"
          class="roadmap-stage"
          :class="`is-${item.status}`"
          :aria-current="item.id === currentId ? 'step' : undefined"
        >
          <div class="roadmap-stage__rail" aria-hidden="true">
            <span class="roadmap-stage__marker">
              <Check v-if="item.status === 'done'" class="roadmap-stage__check" />
              <span v-else class="roadmap-stage__dot" />
            </span>
          </div>

          <article class="roadmap-stage__card">
            <div class="roadmap-stage__meta">
              <span class="roadmap-status" :class="`roadmap-status--${item.status}`">
                {{ statusLabel(item) }}
              </span>
              <span
                v-if="item.phase.toLowerCase() !== statusLabel(item).toLowerCase()"
                class="roadmap-stage__phase"
              >{{ item.phase }}</span>
            </div>

            <h3 class="roadmap-stage__title">{{ item.title }}</h3>

            <ul class="roadmap-stage__points">
              <li v-for="point in item.points" :key="point">{{ point }}</li>
            </ul>
          </article>
        </li>
      </ol>
    </section>

    <footer class="roadmap-foot">
      <p class="roadmap-foot__copy">
        © Core of Life. Все права защищены, <span class="roadmap-foot__years">2025–2026</span>
      </p>
      <div class="roadmap-foot__actions">
        <NuxtLink class="roadmap-btn roadmap-btn--primary" to="/onboarding">
          Как это работает
        </NuxtLink>
        <NuxtLink class="roadmap-btn" to="/auth">Открыть приложение</NuxtLink>
      </div>
    </footer>
  </main>
</template>

<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { useRoadmap } from '~/composables/useRoadmap'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Roadmap — Core of Life',
  description:
    'Что уже работает в Core of Life и что будет дальше: доски, привычки, фокус, аналитика, совместная работа и цель COF 3.0.',
  robots: 'index, follow',
  ogUrl: 'https://cof-board.com/roadmap',
})

const { currentId, items, current, doneCount, total, progress, statusLabel } = useRoadmap()

onMounted(() => {
  document.documentElement.classList.add('is-roadmap')
  document.body.classList.add('is-roadmap')
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('is-roadmap')
  document.body.classList.remove('is-roadmap')
})
</script>

<style scoped lang="scss">
.roadmap-page {
  position: relative;
  z-index: 10;
  isolation: isolate;
  box-sizing: border-box;
  width: 100%;
  min-block-size: 100vh;
  min-block-size: 100dvh;
  padding: clamp(var(--space-4), 4vw, var(--space-12));
  padding-bottom: calc(
    clamp(var(--space-4), 4vw, var(--space-12)) + env(safe-area-inset-bottom, 0px)
  );
  overflow-x: hidden;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
}

.roadmap-nav,
.roadmap-hero,
.roadmap-progress,
.roadmap-stages,
.roadmap-foot {
  width: min(860px, 100%);
  margin-inline: auto;
}

.roadmap-nav {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding-block-end: var(--space-6);
  border-bottom: var(--ui-border);
}

.roadmap-nav__brand {
  flex: 0 0 auto;
  color: var(--text);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.02em;
  text-decoration: none;
}

.roadmap-nav__links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
  min-width: 0;
  margin-inline-start: auto;

  a {
    @include inline-link;
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    color: var(--color-text-secondary);
    font-size: var(--body-size);
    font-weight: var(--weight-medium);
    line-height: var(--body-leading);

    &[aria-current='page'],
    &:hover {
      color: var(--color-text-primary);
    }
  }
}

.roadmap-theme {
  flex: 0 0 auto;
}

.roadmap-hero {
  padding-block: clamp(var(--space-10), 7vw, var(--space-16)) var(--space-8);
}

.roadmap-eyebrow {
  margin: 0 0 var(--space-3);
  color: var(--dim);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: 0.08em;
  line-height: var(--leading-tight);
  text-transform: uppercase;
}

.roadmap-title {
  max-width: 19ch;
  margin: 0;
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--heading-hero);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--heading-display-tracking);
  line-height: var(--heading-display-leading);
  text-wrap: balance;
}

.roadmap-lead {
  max-width: 62ch;
  margin: var(--space-5) 0 0;
  color: var(--dim);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
  text-wrap: pretty;
}

.roadmap-progress {
  @include surface-panel;
  box-sizing: border-box;
  padding: var(--space-5);
  border-radius: var(--radius-md);
}

.roadmap-progress__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  min-width: 0;
}

.roadmap-progress__title {
  margin: 0;
  color: var(--text);
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);

  strong {
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }
}

.roadmap-progress__now {
  margin: 0;
  color: var(--dim);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);

  strong {
    color: var(--text);
    font-weight: var(--weight-medium);
  }
}

.roadmap-progress__track {
  position: relative;
  height: var(--space-1);
  margin-block-start: var(--space-4);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--text) 10%, transparent);
}

.roadmap-progress__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--success);
  transition-property: width;
  transition-duration: var(--duration-emphasized);
  transition-timing-function: var(--ease-emphasized);
}

.roadmap-stages {
  padding-block-start: var(--space-12);
}

.roadmap-stages__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  margin-block-end: var(--space-6);
}

.roadmap-stages__title {
  @include heading-2;
  font-family: 'Space Grotesk', var(--font-sans);
}

.roadmap-stages__note {
  margin: 0;
  color: var(--dim);
  font-size: var(--body-size);
  line-height: var(--body-leading);
}

.roadmap-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.roadmap-stage {
  --stage-marker: var(--space-8);
  display: grid;
  grid-template-columns: var(--stage-marker) minmax(0, 1fr);
  column-gap: var(--space-4);
  min-width: 0;
}

.roadmap-stage__rail {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}

.roadmap-stage:not(:last-child) .roadmap-stage__rail::after {
  position: absolute;
  top: calc(var(--stage-marker) + var(--space-2));
  bottom: calc(-1 * var(--space-3));
  left: 50%;
  width: 1px;
  content: '';
  background: color-mix(in srgb, var(--text) 18%, transparent);
  transform: translateX(-50%);
}

.roadmap-stage__marker {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: var(--stage-marker);
  height: var(--stage-marker);
  border: 1px solid var(--ui-border-color);
  border-radius: var(--radius-full);
  background: var(--bg);
  color: var(--dim);
}

.roadmap-stage__check {
  width: var(--space-4);
  height: var(--space-4);
}

.roadmap-stage__dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: currentColor;
}

.roadmap-stage.is-done .roadmap-stage__marker {
  border-color: var(--success);
  background: var(--success);
  color: var(--color-text-inverse);
}

.roadmap-stage.is-progress .roadmap-stage__marker {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  box-shadow: 0 0 0 var(--space-1) color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
}

.roadmap-stage.is-planned .roadmap-stage__marker {
  border-color: color-mix(in srgb, var(--dim) 45%, transparent);
  color: color-mix(in srgb, var(--dim) 70%, transparent);
}

.roadmap-stage.is-goal .roadmap-stage__marker {
  border-color: color-mix(in srgb, var(--gold) 60%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--gold) 10%, transparent);
  color: var(--gold);
}

.roadmap-stage.is-goal .roadmap-stage__dot {
  border-radius: var(--radius-sm);
}

.roadmap-stage__card {
  box-sizing: border-box;
  min-width: 0;
  padding: var(--space-4) var(--space-5);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
}

.roadmap-stage.is-done .roadmap-stage__card {
  background: color-mix(in srgb, var(--color-surface-1) 55%, transparent);
}

.roadmap-stage.is-progress .roadmap-stage__card {
  border-color: color-mix(in srgb, var(--accent) 30%, transparent);
  box-shadow: var(--shadow-sm);
}

.roadmap-stage.is-goal .roadmap-stage__card {
  border-color: color-mix(in srgb, var(--gold) 35%, transparent);
  background: color-mix(in srgb, var(--gold) 5%, var(--color-surface-1));
}

.roadmap-stage__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
  margin-block-end: var(--space-2);
}

.roadmap-stage__phase {
  color: var(--dim);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: 0.08em;
  line-height: var(--leading-tight);
  text-transform: uppercase;
}

.roadmap-status {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--ui-border-color);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  white-space: nowrap;

  &::before {
    width: var(--space-1);
    height: var(--space-1);
    border-radius: var(--radius-full);
    content: '';
    background: currentColor;
  }

  &--done {
    border-color: color-mix(in srgb, var(--success) 40%, transparent);
    background: color-mix(in srgb, var(--success) 10%, transparent);
    color: color-mix(in srgb, var(--success) 75%, var(--color-text-primary));
  }

  &--progress {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    color: var(--color-text-primary);
  }

  &--goal {
    border-color: color-mix(in srgb, var(--gold) 40%, transparent);
    background: color-mix(in srgb, var(--gold) 10%, transparent);
    color: color-mix(in srgb, var(--gold) 75%, var(--color-text-primary));
  }
}

.roadmap-stage__title {
  margin: 0 0 var(--space-2);
  color: var(--text);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.01em;
  line-height: var(--leading-tight);
  text-wrap: balance;
}

.roadmap-stage.is-progress .roadmap-stage__title,
.roadmap-stage.is-goal .roadmap-stage__title {
  font-size: var(--text-xl);
}

.roadmap-stage__points {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    position: relative;
    padding-inline-start: var(--space-4);
    color: var(--dim);
    font-size: var(--body-size);
    line-height: var(--leading-relaxed);
    text-wrap: pretty;

    &::before {
      position: absolute;
      top: 0.6em;
      left: 0;
      width: var(--space-1);
      height: var(--space-1);
      border-radius: var(--radius-full);
      content: '';
      background: color-mix(in srgb, var(--text) 32%, transparent);
    }
  }
}

.roadmap-stage.is-progress .roadmap-stage__points li {
  color: var(--text);
}

.roadmap-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-6);
  margin-block-start: clamp(var(--space-10), 8vw, var(--space-16));
  padding-block-start: var(--space-6);
  border-top: var(--ui-border);
}

.roadmap-foot__copy {
  flex: 1 1 16rem;
  min-width: 0;
  margin: 0;
  color: var(--dim);
  font-size: var(--body-size);
  font-weight: var(--weight-normal);
  line-height: var(--body-leading);
}

.roadmap-foot__years {
  white-space: nowrap;
}

.roadmap-foot__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.roadmap-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--touch-target);
  padding: var(--space-2) var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--surface) 72%, transparent);
  color: var(--text);
  font-size: var(--body-size);
  font-weight: var(--weight-medium);
  line-height: var(--body-leading);
  text-decoration: none;
  transition-property: background-color, border-color, color, transform;
  transition-duration: var(--duration-fast);
  transition-timing-function: var(--ease-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--text) 35%, var(--ui-border-color));
  }

  &:active {
    transform: scale(0.96);
  }

  &--primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--bg);

    &:hover {
      background: color-mix(in srgb, var(--accent) 88%, transparent);
    }
  }
}

@include mobile {
  .roadmap-page {
    padding-inline:
      max(var(--space-3), env(safe-area-inset-left, 0px))
      max(var(--space-3), env(safe-area-inset-right, 0px));
  }

  .roadmap-nav {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }

  .roadmap-nav__brand {
    grid-area: 1 / 1;
  }

  .roadmap-theme {
    grid-area: 1 / 2;
    justify-self: end;
  }

  .roadmap-nav__links {
    grid-area: 2 / 1 / 3 / -1;
    justify-content: flex-start;
    margin-inline-start: 0;
  }

  .roadmap-hero {
    padding-block: var(--space-10) var(--space-6);
  }

  .roadmap-title {
    max-width: none;
  }

  .roadmap-progress {
    padding: var(--space-4);
  }

  .roadmap-progress__head {
    display: grid;
    gap: var(--space-1);
  }

  .roadmap-stages {
    padding-block-start: var(--space-8);
  }

  .roadmap-stages__head {
    display: grid;
    gap: var(--space-1);
  }

  .roadmap-stage {
    --stage-marker: var(--space-7);
    column-gap: var(--space-3);
  }

  .roadmap-stage__card {
    padding: var(--space-4);
  }

  .roadmap-stage__title {
    font-size: var(--text-md);
  }

  .roadmap-stage.is-progress .roadmap-stage__title,
  .roadmap-stage.is-goal .roadmap-stage__title {
    font-size: var(--text-lg);
  }

  .roadmap-foot {
    display: grid;
  }
}

@media (prefers-reduced-motion: reduce) {
  .roadmap-progress__fill,
  .roadmap-btn {
    transition: none;
  }
}
</style>
