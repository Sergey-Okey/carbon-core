<template>
  <main class="roadmap-page">
    <div class="roadmap-bg" aria-hidden="true">
      <div class="roadmap-bg__glow roadmap-bg__glow--a" />
      <div class="roadmap-bg__glow roadmap-bg__glow--b" />
      <div class="roadmap-bg__noise" />
    </div>

    <nav class="roadmap-nav" aria-label="Публичные страницы">
      <NuxtLink class="roadmap-nav__brand" to="/onboarding">COF</NuxtLink>
      <div class="roadmap-nav__links">
        <NuxtLink to="/roadmap" aria-current="page">Roadmap</NuxtLink>
        <NuxtLink to="/onboarding">Onboarding</NuxtLink>
        <NuxtLink to="/support">Поддержка</NuxtLink>
        <NuxtLink to="/auth">Войти</NuxtLink>
        <ThemeToggleButton class="roadmap-theme-toggle" />
      </div>
    </nav>

    <header class="roadmap-hero page-enter-stack">
      <p class="roadmap-hero__eyebrow">Путь к COF 3.0</p>
      <h1 class="roadmap-hero__title">От живого ядра к релизу на Mac</h1>
      <p class="roadmap-hero__lead">
        Центральная полоса - прогресс продукта. Цвет доходит до текущего этапа.
        Ответвления - ключевые вехи: уже сделанные и те, что ведут к COF 3.0.
      </p>
      <div class="roadmap-hero__meta" role="list">
        <span class="status-chip is-live" role="listitem">{{ doneCount }} сделано</span>
        <span class="status-chip is-progress" role="listitem">Сейчас: тестирование</span>
        <span class="status-chip is-goal" role="listitem">Цель: COF 3.0</span>
      </div>
    </header>

    <section
      class="roadmap-spine page-enter-stack"
      aria-label="Дорожная карта к COF 3.0"
      :style="{ '--spine-progress': `${spineProgress}%` }"
    >
      <div class="roadmap-spine__head">
        <h2>Траектория</h2>
        <p>Полоса окрашена до этапа, на котором мы сейчас.</p>
      </div>

      <div class="spine" :class="{ 'is-ready': spineReady }">
        <div class="spine__rail" aria-hidden="true">
          <span class="spine__rail-base" />
          <span class="spine__rail-fill" />
          <span class="spine__rail-glow" />
        </div>

        <ol class="spine__list">
          <li
            v-for="(item, index) in spineItems"
            :key="item.id"
            class="spine-node"
            :class="[
              `is-${item.side}`,
              `is-${item.status}`,
              { 'is-current': item.id === currentId, 'is-goal': item.goal },
            ]"
            :style="{ '--enter-i': index }"
          >
            <div class="spine-node__axis" aria-hidden="true">
              <span class="spine-node__stem" />
              <span class="spine-node__knot">
                <component :is="item.icon" :size="14" />
              </span>
            </div>

            <article class="spine-node__card">
              <div class="spine-node__top">
                <h3>{{ item.title }}</h3>
                <span class="status-chip" :class="chipClass(item)">
                  {{ statusLabel(item) }}
                </span>
              </div>
              <p>{{ item.body }}</p>
            </article>
          </li>
        </ol>
      </div>
    </section>

    <footer class="roadmap-foot">
      <div class="roadmap-foot__copy">
        <strong>COF 3.0</strong>
        <p>
          Тестирование, доводка AI-агента, приложение под Mac и новая система достижений -
          финальный отрезок перед релизом.
        </p>
      </div>
      <div class="roadmap-foot__actions">
        <NuxtLink class="roadmap-btn roadmap-btn--primary" to="/onboarding">К onboarding</NuxtLink>
        <NuxtLink class="roadmap-btn" to="/auth">Открыть приложение</NuxtLink>
      </div>
    </footer>
  </main>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import {
  LayoutGrid,
  Flame,
  Timer,
  BarChart2,
  Cloud,
  RadioTower,
  FlaskConical,
  Sparkles,
  Laptop,
  Trophy,
  Rocket,
} from 'lucide-vue-next'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Roadmap - Core of Life',
  description:
    'Дорожная карта Core of Life к COF 3.0: сделанные вехи, тестирование, AI-агент, Mac и достижения.',
  robots: 'index, follow',
})

onMounted(() => {
  document.documentElement.classList.add('is-roadmap')
  document.body.classList.add('is-roadmap')
  requestAnimationFrame(() => {
    spineReady.value = true
  })
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('is-roadmap')
  document.body.classList.remove('is-roadmap')
})

type SpineStatus = 'done' | 'progress' | 'planned' | 'goal'
type SpineSide = 'left' | 'right'

type SpineItem = {
  id: string
  title: string
  body: string
  status: SpineStatus
  side: SpineSide
  icon: Component
  goal?: boolean
}

const currentId = 'testing'

const spineItems: SpineItem[] = [
  {
    id: 'boards',
    title: 'Доски и связи',
    body: 'Ветки, этапы, автолейаут и несколько досок в одном workspace.',
    status: 'done',
    side: 'left',
    icon: LayoutGrid,
  },
  {
    id: 'habits',
    title: 'Привычки и горизонты',
    body: 'Слоты дня, недели, месяца и года со streak и архивом.',
    status: 'done',
    side: 'right',
    icon: Flame,
  },
  {
    id: 'focus',
    title: 'Pomodoro',
    body: 'Фокус-сессия с задачей, своими длительностями и счетчиком дня.',
    status: 'done',
    side: 'left',
    icon: Timer,
  },
  {
    id: 'analytics',
    title: 'Аналитика',
    body: 'Виджеты активности, тепловая карта и баланс по категориям.',
    status: 'done',
    side: 'right',
    icon: BarChart2,
  },
  {
    id: 'cloud',
    title: 'Облако и синхронизация',
    body: 'Аккаунт, короткий ID и синхронизация workspace между устройствами.',
    status: 'done',
    side: 'left',
    icon: Cloud,
  },
  {
    id: 'share',
    title: 'Общий доступ',
    body: 'Друзья, приглашения и совместные доски по коду.',
    status: 'done',
    side: 'right',
    icon: RadioTower,
  },
  {
    id: 'testing',
    title: 'Тестирование',
    body: 'Прогон сценариев, стабильность sync и полировка edge-cases перед релизом.',
    status: 'progress',
    side: 'left',
    icon: FlaskConical,
  },
  {
    id: 'agent',
    title: 'AI-агент',
    body: 'Доводка агента: контекст доски, безопасные правки и короткие ответы.',
    status: 'planned',
    side: 'right',
    icon: Sparkles,
  },
  {
    id: 'mac',
    title: 'Приложение для Mac',
    body: 'Нативный shell под macOS: быстрый запуск и привычные системные жесты.',
    status: 'planned',
    side: 'left',
    icon: Laptop,
  },
  {
    id: 'achievements',
    title: 'Система достижений',
    body: 'Переработанные награды: понятный прогресс без шума и геймификации ради галочек.',
    status: 'planned',
    side: 'right',
    icon: Trophy,
  },
  {
    id: 'cof-3',
    title: 'COF 3.0',
    body: 'Целевой релиз: стабильное ядро, Mac, AI и новая мотивация в одном ритме.',
    status: 'goal',
    side: 'left',
    icon: Rocket,
    goal: true,
  },
]

const spineReady = ref(false)
const doneCount = computed(() => spineItems.filter((item) => item.status === 'done').length)

const spineProgress = computed(() => {
  const currentIndex = spineItems.findIndex((item) => item.id === currentId)
  if (currentIndex < 0) return 0
  // Fill through completed nodes and into the current stage.
  const steps = spineItems.length - 1
  return Math.round(((currentIndex + 0.55) / steps) * 100)
})

function statusLabel(item: SpineItem) {
  if (item.goal) return 'Цель'
  if (item.status === 'done') return 'Сделано'
  if (item.status === 'progress') return 'Сейчас'
  return 'Далее'
}

function chipClass(item: SpineItem) {
  if (item.goal) return 'is-goal'
  if (item.status === 'done') return 'is-live'
  if (item.status === 'progress') return 'is-progress'
  return 'is-planned'
}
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
  padding: clamp(var(--space-4), 4vw, var(--space-10));
  padding-bottom: calc(
    clamp(var(--space-4), 4vw, var(--space-10)) + env(safe-area-inset-bottom, 0px)
  );
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
}

.roadmap-theme-toggle {
  flex: 0 0 auto;
}

.roadmap-bg {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.roadmap-bg__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.28;

  &--a {
    width: min(52vw, 440px);
    height: min(52vw, 440px);
    top: -10%;
    left: -8%;
    background: color-mix(in srgb, var(--color-accent) 26%, transparent);
  }

  &--b {
    width: min(40vw, 340px);
    height: min(40vw, 340px);
    right: -6%;
    bottom: 12%;
    background: color-mix(in srgb, var(--color-success) 14%, transparent);
  }
}

.roadmap-bg__noise {
  position: absolute;
  inset: 0;
  opacity: 0.04;
  background-image: radial-gradient(var(--ui-border-color) 0.6px, transparent 0.6px);
  background-size: 3px 3px;
  mask-image: linear-gradient(180deg, #000 0%, transparent 88%);
}

.roadmap-nav,
.roadmap-hero,
.roadmap-spine,
.roadmap-foot {
  position: relative;
  z-index: 1;
  width: min(920px, 100%);
  margin-inline: auto;
}

.roadmap-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding-block-end: var(--space-5);
  border-bottom: var(--ui-border);
}

.roadmap-nav__brand {
  color: var(--text);
  font-family: 'Space Grotesk', sans-serif;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  text-decoration: none;
  letter-spacing: -0.02em;
}

.roadmap-nav__links {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-3);

  a {
    @include inline-link;
    min-block-size: var(--touch-target);
    display: inline-flex;
    align-items: center;
    color: var(--color-text-secondary);
    font-size: var(--body-size);
    font-weight: var(--weight-medium);

    &[aria-current='page'],
    &:hover {
      color: var(--color-text-primary);
    }
  }
}

.roadmap-hero {
  padding-block: clamp(var(--space-10), 7vw, var(--space-16)) var(--space-8);
}

.roadmap-hero__eyebrow {
  margin: 0 0 var(--space-2);
  color: var(--dim);
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.roadmap-hero__title {
  margin: 0;
  max-width: 18ch;
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(var(--text-2xl), 4.6vw, 2.75rem);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.roadmap-hero__lead {
  max-width: 40rem;
  margin: var(--space-4) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  text-wrap: pretty;
}

.roadmap-hero__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-5);
}

.status-chip {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  padding: 2px var(--space-2);
  border-radius: var(--border-radius-pill);
  border: 1px solid var(--ui-border-color);
  background: var(--glass-surface);
  color: var(--dim);
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.02em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.is-live {
    border-color: color-mix(in srgb, var(--success) 40%, var(--ui-border-color));
    color: var(--success);
    background: color-mix(in srgb, var(--success) 12%, transparent);
  }

  &.is-progress {
    border-color: color-mix(in srgb, var(--warning) 40%, var(--ui-border-color));
    color: var(--warning);
    background: color-mix(in srgb, var(--warning) 12%, transparent);
  }

  &.is-planned {
    border-color: color-mix(in srgb, var(--accent) 28%, var(--ui-border-color));
    color: var(--text);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  &.is-goal {
    border-color: color-mix(in srgb, var(--accent) 50%, var(--ui-border-color));
    color: var(--text);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
}

.roadmap-spine {
  margin-top: clamp(var(--space-4), 3vw, var(--space-8));
}

.roadmap-spine__head {
  margin-bottom: var(--space-8);
  text-align: center;

  h2 {
    margin: 0;
    font-family: 'Space Grotesk', sans-serif;
    font-size: var(--text-xl);
    font-weight: var(--weight-semibold);
    letter-spacing: -0.02em;
    text-wrap: balance;
  }

  p {
    margin: var(--space-2) 0 0;
    color: var(--dim);
    font-size: var(--text-sm);
    text-wrap: pretty;
  }
}

.spine {
  --spine-pad: clamp(7.5rem, 22vw, 11.5rem);
  position: relative;
  padding-block: var(--space-2);
}

.spine__rail {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  z-index: 0;
  width: 3px;
  transform: translateX(-50%);
  border-radius: var(--border-radius-pill);
  overflow: hidden;
}

.spine__rail-base {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--ui-border-color) 88%, transparent);
}

.spine__rail-fill {
  position: absolute;
  inset-inline: 0;
  top: 0;
  height: 0;
  border-radius: inherit;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--success) 75%, var(--accent)),
    color-mix(in srgb, var(--accent) 80%, var(--warning)),
    var(--warning)
  );
  box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 28%, transparent);
  transition: height 1.1s var(--ease-emphasized);
}

.spine.is-ready .spine__rail-fill {
  height: var(--spine-progress);
}

.spine__rail-glow {
  position: absolute;
  left: 50%;
  top: calc(var(--spine-progress) - 8px);
  width: 14px;
  height: 14px;
  border-radius: 50%;
  transform: translate(-50%, 0) scale(0.4);
  background: color-mix(in srgb, var(--warning) 70%, white);
  opacity: 0;
  pointer-events: none;
}

.spine.is-ready .spine__rail-glow {
  opacity: 1;
  transform: translate(-50%, 0) scale(1);
  transition:
    top 1.1s var(--ease-emphasized),
    opacity var(--duration-slow) var(--ease-standard),
    transform var(--duration-slow) var(--ease-emphasized);
  animation: spine-pulse 2.4s var(--ease-standard) 1.1s infinite;
}

.spine__list {
  position: relative;
  z-index: 1;
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: clamp(var(--space-5), 3vw, var(--space-8));
}

.spine-node {
  --enter-i: 0;
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
  opacity: 0;
  transform: translateY(12px);
}

.spine.is-ready .spine-node {
  animation: spine-node-in 520ms var(--ease-emphasized) forwards;
  animation-delay: calc(120ms + var(--enter-i) * 70ms);
}

.spine-node__axis {
  position: relative;
  z-index: 2;
  grid-column: 2;
  grid-row: 1;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
}

.spine-node__stem {
  position: absolute;
  top: 50%;
  width: calc(var(--spine-pad) * 0.28);
  height: 1px;
  background: color-mix(in srgb, var(--ui-border-color) 90%, transparent);
}

.spine-node.is-left .spine-node__stem {
  right: 50%;
}

.spine-node.is-right .spine-node__stem {
  left: 50%;
}

.spine-node.is-done .spine-node__stem {
  background: color-mix(in srgb, var(--success) 45%, var(--ui-border-color));
}

.spine-node.is-progress .spine-node__stem,
.spine-node.is-current .spine-node__stem {
  background: color-mix(in srgb, var(--warning) 55%, var(--ui-border-color));
}

.spine-node.is-goal .spine-node__stem {
  background: color-mix(in srgb, var(--accent) 50%, var(--ui-border-color));
}

.spine-node__knot {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid var(--ui-border-color);
  background: var(--bg);
  color: var(--dim);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--bg) 88%, transparent);
}

.spine-node.is-done .spine-node__knot {
  border-color: color-mix(in srgb, var(--success) 55%, var(--ui-border-color));
  color: var(--success);
  background: color-mix(in srgb, var(--success) 12%, var(--bg));
}

.spine-node.is-progress .spine-node__knot,
.spine-node.is-current .spine-node__knot {
  border-color: color-mix(in srgb, var(--warning) 60%, var(--ui-border-color));
  color: var(--warning);
  background: color-mix(in srgb, var(--warning) 14%, var(--bg));
}

.spine-node.is-goal .spine-node__knot {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--ui-border-color));
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--bg));
}

.spine-node.is-current .spine-node__knot {
  animation: knot-pulse 2.2s var(--ease-standard) infinite;
}

.spine-node__card {
  @include nest-shell(var(--radius-lg), var(--space-4));
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  max-width: 22rem;
  border: var(--ui-border);
  background: color-mix(in srgb, var(--glass-surface) 92%, transparent);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard),
    transform var(--transition-standard);
}

.spine-node.is-left .spine-node__card {
  grid-column: 1;
  grid-row: 1;
  justify-self: end;
  text-align: right;
}

.spine-node.is-right .spine-node__card {
  grid-column: 3;
  grid-row: 1;
  justify-self: start;
  text-align: left;
}

.spine-node.is-left .spine-node__card .spine-node__top {
  flex-direction: row-reverse;
}

.spine-node__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.spine-node__card h3 {
  margin: 0;
  min-width: 0;
  font-family: 'Space Grotesk', sans-serif;
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spine-node__card p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  text-wrap: pretty;
}

.spine-node.is-done .spine-node__card {
  border-color: color-mix(in srgb, var(--success) 22%, var(--ui-border-color));
}

.spine-node.is-progress .spine-node__card,
.spine-node.is-current .spine-node__card {
  border-color: color-mix(in srgb, var(--warning) 28%, var(--ui-border-color));
  background: color-mix(in srgb, var(--warning) 6%, var(--glass-surface));
}

.spine-node.is-goal .spine-node__card {
  border-color: color-mix(in srgb, var(--accent) 32%, var(--ui-border-color));
  background: color-mix(in srgb, var(--accent) 8%, var(--glass-surface));
}

@media (hover: hover) and (pointer: fine) {
  .spine-node__card:hover {
    border-color: color-mix(in srgb, var(--accent) 35%, var(--ui-border-color));
    transform: translateY(-1px);
  }
}

.roadmap-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-5);
  margin-top: clamp(var(--space-10), 6vw, var(--space-14));
  padding-block: var(--space-8);
  border-top: var(--ui-border);
}

.roadmap-foot__copy {
  min-width: 0;
  max-width: 36rem;

  strong {
    display: block;
    margin-bottom: var(--space-2);
    font-size: var(--text-md);
  }

  p {
    margin: 0;
    color: var(--dim);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    text-wrap: pretty;
  }
}

.roadmap-foot__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  width: max-content;
  max-width: 100%;
}

.roadmap-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--touch-target);
  padding: 0 var(--space-4);
  border: 1px solid var(--ui-border-color);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-decoration: none;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard);

  &--primary {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--ui-border-color));
    background: color-mix(in srgb, var(--accent) 16%, var(--glass-surface));
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--accent) 55%, var(--ui-border-color));
      background: color-mix(in srgb, var(--accent) 12%, var(--glass-surface));
    }
  }
}

@keyframes spine-node-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes spine-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--warning) 35%, transparent);
  }
  50% {
    box-shadow: 0 0 0 8px color-mix(in srgb, var(--warning) 0%, transparent);
  }
}

@keyframes knot-pulse {
  0%,
  100% {
    box-shadow:
      0 0 0 4px color-mix(in srgb, var(--bg) 88%, transparent),
      0 0 0 0 color-mix(in srgb, var(--warning) 30%, transparent);
  }
  50% {
    box-shadow:
      0 0 0 4px color-mix(in srgb, var(--bg) 88%, transparent),
      0 0 0 8px color-mix(in srgb, var(--warning) 0%, transparent);
  }
}

@media (max-width: 760px) {
  .spine {
    --spine-pad: 0;
    padding-inline-start: var(--space-2);
  }

  .spine__rail {
    left: 18px;
    transform: none;
  }

  .spine-node {
    grid-template-columns: 36px minmax(0, 1fr);
    gap: var(--space-3);
  }

  .spine-node__axis {
    grid-column: 1;
  }

  .spine-node.is-left .spine-node__card,
  .spine-node.is-right .spine-node__card {
    grid-column: 2;
    grid-row: 1;
    justify-self: stretch;
    width: 100%;
    max-width: none;
    text-align: left;
  }

  .spine-node.is-left .spine-node__card .spine-node__top {
    flex-direction: row;
  }

  .spine-node__stem {
    width: 14px;
  }

  .spine-node.is-left .spine-node__stem,
  .spine-node.is-right .spine-node__stem {
    left: 50%;
    right: auto;
  }
}

@media (max-width: 640px) {
  .roadmap-nav {
    flex-direction: column;
    align-items: flex-start;
  }

  .roadmap-nav__links {
    width: 100%;
    justify-content: flex-start;
  }

  .roadmap-theme-toggle {
    margin-inline-start: auto;
  }

  .roadmap-foot {
    flex-direction: column;
    align-items: stretch;
  }

  .roadmap-foot__actions {
    width: 100%;

    .roadmap-btn {
      flex: 1 1 auto;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .spine.is-ready .spine-node {
    animation: none;
    opacity: 1;
    transform: none;
  }

  .spine__rail-fill,
  .spine__rail-glow {
    transition: none;
  }

  .spine.is-ready .spine__rail-glow,
  .spine-node.is-current .spine-node__knot {
    animation: none;
  }

  .spine-node__card {
    transition: none;
  }
}
</style>
