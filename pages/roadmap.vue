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
      <p class="roadmap-hero__eyebrow">Product direction · 2026</p>
      <h1 class="roadmap-hero__title">Что уже в Core of Life и что дальше</h1>
      <p class="roadmap-hero__lead">
        Одна карта фокуса: доски, задачи, привычки, Pomodoro и облачная синхронизация —
        без шума и без лишних экранов.
      </p>
      <div class="roadmap-hero__meta" role="list">
        <span class="status-chip is-live" role="listitem">{{ liveCount }} в продукте</span>
        <span class="status-chip is-progress" role="listitem">{{ progressCount }} в работе</span>
        <span class="status-chip is-planned" role="listitem">{{ plannedCount }} в плане</span>
      </div>
    </header>

    <section class="roadmap-now page-enter-stack" aria-label="Сейчас в продукте">
      <div class="roadmap-now__head">
        <h2>Сейчас</h2>
        <p>База, на которой уже можно жить каждый день.</p>
      </div>
      <div class="roadmap-now__grid">
        <article
          v-for="(item, index) in liveItems"
          :key="item.id"
          class="now-card"
          :style="{ '--enter-i': index }"
        >
          <div class="now-card__icon" aria-hidden="true">
            <component :is="item.icon" :size="18" />
          </div>
          <div class="now-card__body">
            <h3>{{ item.title }}</h3>
            <p>{{ item.body }}</p>
          </div>
          <span class="status-chip is-live">В продукте</span>
        </article>
      </div>
    </section>

    <section class="roadmap-track page-enter-stack" aria-label="Дорожная карта">
      <div class="roadmap-track__head">
        <h2>Дальше</h2>
        <p>Приоритеты по мере готовности — без обещаний сроков.</p>
      </div>

      <ol class="track-list">
        <li
          v-for="(item, index) in upcomingItems"
          :key="item.id"
          class="track-item"
          :class="`is-${item.status}`"
          :style="{ '--enter-i': index }"
        >
          <div class="track-item__rail" aria-hidden="true">
            <span class="track-item__dot" />
          </div>
          <div class="track-item__card">
            <div class="track-item__top">
              <div class="track-item__title-row">
                <span class="track-item__icon" aria-hidden="true">
                  <component :is="item.icon" :size="16" />
                </span>
                <h3>{{ item.title }}</h3>
              </div>
              <span class="status-chip" :class="`is-${item.status}`">
                {{ statusLabel(item.status) }}
              </span>
            </div>
            <p class="track-item__body">{{ item.body }}</p>
            <ul class="track-item__points">
              <li v-for="point in item.points" :key="point">{{ point }}</li>
            </ul>
            <div
              class="track-item__bar"
              role="img"
              :aria-label="`Готовность ${item.progress}%`"
            >
              <i :style="{ width: `${item.progress}%` }" />
            </div>
          </div>
        </li>
      </ol>
    </section>

    <footer class="roadmap-foot">
      <div class="roadmap-foot__copy">
        <strong>Прозрачный план</strong>
        <p>Обновляем roadmap вместе с релизом. Запросы и баги — через поддержку.</p>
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
  Layers3,
  RadioTower,
  Tags,
  Sparkles,
  Share2,
  ShieldCheck,
} from 'lucide-vue-next'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Roadmap — Core of Life',
  description:
    'Дорожная карта Core of Life: доски, привычки, друзья, общая работа и облачная синхронизация.',
  robots: 'index, follow',
})

onMounted(() => {
  document.documentElement.classList.add('is-roadmap')
  document.body.classList.add('is-roadmap')
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('is-roadmap')
  document.body.classList.remove('is-roadmap')
})

type RoadmapStatus = 'live' | 'progress' | 'planned'

type RoadmapItem = {
  id: string
  title: string
  body: string
  points?: string[]
  status: RoadmapStatus
  progress: number
  icon: Component
}

const liveItems: RoadmapItem[] = [
  {
    id: 'board',
    title: 'Доски и связи',
    body: 'Несколько досок, ветки, этапы, автолейаут и PNG-экспорт.',
    status: 'live',
    progress: 100,
    icon: LayoutGrid,
  },
  {
    id: 'habits',
    title: 'Привычки и горизонты',
    body: 'Слоты дня/недели/месяца/года, streak и архив без шума.',
    status: 'live',
    progress: 100,
    icon: Flame,
  },
  {
    id: 'focus',
    title: 'Pomodoro',
    body: 'Сессия с задачей, свои длительности и счётчик дня.',
    status: 'live',
    progress: 100,
    icon: Timer,
  },
  {
    id: 'analytics',
    title: 'Аналитика',
    body: 'Виджеты активности, тепловая карта, категории и баланс.',
    status: 'live',
    progress: 100,
    icon: BarChart2,
  },
  {
    id: 'cloud',
    title: 'Облачный аккаунт',
    body: 'Вход, числовой ID, синхронизация workspace между устройствами.',
    status: 'live',
    progress: 100,
    icon: ShieldCheck,
  },
  {
    id: 'share',
    title: 'Общий доступ',
    body: 'Друзья, приглашения и совместные доски по коду.',
    status: 'live',
    progress: 100,
    icon: RadioTower,
  },
]

const upcomingItems: RoadmapItem[] = [
  {
    id: 'collab-rights',
    title: 'Права на общих досках',
    body: 'Роли владельца и участника заметнее: кто правит, кто только смотрит.',
    points: ['Явные роли в UI', 'Безопасное удаление / выход', 'Присутствие на доске'],
    status: 'progress',
    progress: 62,
    icon: Share2,
  },
  {
    id: 'tags',
    title: 'Теги глубже',
    body: 'Теги уже живут в фильтрах — усиливаем аналитику и быстрые срезы.',
    points: ['Цвет и ветка тега', 'Фильтры без лагов', 'Виджет тегов в аналитике'],
    status: 'progress',
    progress: 58,
    icon: Tags,
  },
  {
    id: 'archive',
    title: 'Архив и корзина',
    body: 'Дожимаем сценарии восстановления и привязку архивных задач к этапам.',
    points: ['TTL корзины 3 дня', 'Архив без выполнения', 'Связь с этапами'],
    status: 'progress',
    progress: 74,
    icon: Layers3,
  },
  {
    id: 'agent',
    title: 'Агент на доске',
    body: 'Подсказки и правки карты через агента — спокойно и по делу.',
    points: ['Контекст активной доски', 'Безопасное применение', 'Короткие ответы'],
    status: 'planned',
    progress: 22,
    icon: Sparkles,
  },
]

const liveCount = computed(() => liveItems.length)
const progressCount = computed(
  () => upcomingItems.filter((item) => item.status === 'progress').length
)
const plannedCount = computed(
  () => upcomingItems.filter((item) => item.status === 'planned').length
)

function statusLabel(status: RoadmapStatus) {
  if (status === 'live') return 'В продукте'
  if (status === 'progress') return 'В работе'
  return 'В плане'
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
  opacity: 0.32;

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
    bottom: 18%;
    background: color-mix(in srgb, var(--color-success) 16%, transparent);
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
.roadmap-now,
.roadmap-track,
.roadmap-foot {
  position: relative;
  z-index: 1;
  width: min(960px, 100%);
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
  max-width: 16ch;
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
}

.roadmap-now,
.roadmap-track {
  margin-top: clamp(var(--space-6), 4vw, var(--space-10));
}

.roadmap-now__head,
.roadmap-track__head {
  margin-bottom: var(--space-5);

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

.roadmap-now__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.now-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto auto;
  column-gap: var(--space-3);
  row-gap: var(--space-2);
  align-items: start;
  min-width: 0;
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--glass-surface) 88%, transparent);
}

.now-card__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--text);
}

.now-card__body {
  min-width: 0;

  h3 {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  p {
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);
    text-wrap: pretty;
  }
}

.now-card .status-chip {
  grid-column: 1 / -1;
  width: max-content;
}

.track-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--space-4);
}

.track-item {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: var(--space-3);
  align-items: stretch;
}

.track-item__rail {
  position: relative;
  display: flex;
  justify-content: center;
}

.track-item__rail::before {
  content: '';
  position: absolute;
  inset-block: 0;
  width: 1px;
  background: color-mix(in srgb, var(--ui-border-color) 80%, transparent);
}

.track-item:last-child .track-item__rail::before {
  inset-block-end: 50%;
}

.track-item__dot {
  position: relative;
  z-index: 1;
  width: 10px;
  height: 10px;
  margin-top: 1.35rem;
  border-radius: 50%;
  border: 2px solid var(--ui-border-color);
  background: var(--bg);
}

.track-item.is-progress .track-item__dot {
  border-color: var(--warning);
  background: color-mix(in srgb, var(--warning) 35%, var(--bg));
}

.track-item.is-planned .track-item__dot {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--ui-border-color));
}

.track-item__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--glass-surface) 92%, transparent);
}

.track-item__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.track-item__title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;

  h3 {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.track-item__icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
  flex: 0 0 auto;
}

.track-item__body {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  text-wrap: pretty;
}

.track-item__points {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--space-1);

  li {
    position: relative;
    padding-inline-start: var(--space-4);
    color: var(--dim);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0.45em;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--color-accent);
    }
  }
}

.track-item__bar {
  margin-top: auto;
  height: 4px;
  border-radius: var(--border-radius-pill);
  background: var(--ui-border-color);
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--color-accent) 65%, transparent),
      var(--color-accent)
    );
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

@media (max-width: 720px) {
  .roadmap-now__grid {
    grid-template-columns: 1fr;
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
</style>
