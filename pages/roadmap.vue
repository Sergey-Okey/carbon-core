<template>
  <main class="roadmap-page">
    <div class="roadmap-bg" aria-hidden="true">
      <div class="roadmap-bg__glow roadmap-bg__glow--a" />
      <div class="roadmap-bg__glow roadmap-bg__glow--b" />
      <div class="roadmap-bg__grid" />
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
      <p class="roadmap-hero__eyebrow">Product direction</p>
      <h1 class="roadmap-hero__title">Roadmap Core of Life</h1>
      <p class="roadmap-hero__lead">
        Карта развития продукта в языке аналитики: фокус, серии, ясность доски и спокойный
        интерфейс на одних токенах.
      </p>
      <div class="roadmap-hero__meta">
        <span class="status-chip is-live">{{ liveCount }} в продукте</span>
        <span class="status-chip is-progress">{{ progressCount }} в работе</span>
        <span class="status-chip is-planned">{{ plannedCount }} в плане</span>
      </div>
    </header>

    <section class="roadmap-grid page-enter-stack" aria-label="Дорожная карта">
      <AnalyticsWidgetShell
        v-for="(item, index) in roadmapItems"
        :key="item.id"
        :title="item.title"
        :subtitle="item.subtitle"
        :icon="item.icon"
        :span="item.span"
        :enter="item.enter"
        :draggable="false"
        :style="{ '--enter-i': index }"
      >
        <template #aside>
          <span class="status-chip" :class="`is-${item.status}`">{{ statusLabel(item.status) }}</span>
        </template>

        <div class="roadmap-card">
          <p class="roadmap-card__text">{{ item.body }}</p>
          <ul class="roadmap-card__points">
            <li v-for="point in item.points" :key="point">
              <span class="roadmap-card__dot" aria-hidden="true" />
              <span>{{ point }}</span>
            </li>
          </ul>
          <div class="roadmap-card__bar" role="img" :aria-label="`Готовность ${item.progress}%`">
            <i :style="{ width: `${item.progress}%` }" />
          </div>
        </div>
      </AnalyticsWidgetShell>
    </section>

    <footer class="roadmap-foot">
      <div class="roadmap-foot__copy">
        <strong>Аналитика — ориентир UI</strong>
        <p>Виджеты, сетка и статусные чипы используют те же токены, что и рабочее приложение.</p>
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
  Tags,
  Flame,
  Timer,
  Sparkles,
  BarChart2,
  Map,
  Layers3,
} from 'lucide-vue-next'
import AnalyticsWidgetShell from '~/components/analytics/AnalyticsWidgetShell.vue'
import type { WidgetEnterMotion } from '~/components/analytics/AnalyticsWidgetShell.vue'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Roadmap — Core of Life',
  description:
    'Дорожная карта Core of Life: доски, привычки, архив, аналитика и публичные страницы продукта.',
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
  subtitle: string
  body: string
  points: string[]
  status: RoadmapStatus
  progress: number
  span: 4 | 8
  enter: WidgetEnterMotion
  icon: Component
}

const roadmapItems: RoadmapItem[] = [
  {
    id: 'board',
    title: 'Доска и связи',
    subtitle: 'Ветки, этапы, хендлы',
    body: 'Свободное создание этапов, компактный автолейаут и связи, которые можно собрать вручную.',
    points: [
      'Этапы без обязательного выделения ветки',
      'Связь этапов с переносом между ветками',
      'Экспорт PNG с маркерами и выделением',
    ],
    status: 'live',
    progress: 86,
    span: 8,
    enter: 'fade-up',
    icon: LayoutGrid,
  },
  {
    id: 'habits',
    title: 'Привычки на этапах',
    subtitle: 'Стрик вместо прогресс-бара',
    body: 'Привязка привычек к этапам: выполнения и текущая серия прямо на карточке.',
    points: ['Выбор привычек в пикере этапа', 'Счётчик выполнений и streak', 'Задачи и привычки раздельно в деталях'],
    status: 'live',
    progress: 92,
    span: 4,
    enter: 'bounce-in',
    icon: Flame,
  },
  {
    id: 'archive',
    title: 'Архив и удалённые',
    subtitle: 'Горизонты без шума',
    body: 'Архив для задач вне слотов, восстановление удалённых в течение трёх дней.',
    points: ['Нельзя выполнить в архиве', 'Привязка архивных задач к этапам', 'Корзина с TTL 3 дня'],
    status: 'live',
    progress: 88,
    span: 4,
    enter: 'scale-pop',
    icon: Layers3,
  },
  {
    id: 'focus',
    title: 'Pomodoro',
    subtitle: 'Сессия с задачей',
    body: 'Таймер с привязкой к задаче из горизонтов и своими длительностями работы и пауз.',
    points: ['Выбор задачи сессии', 'Сохранение длительностей', 'Только горизонты, без архива'],
    status: 'live',
    progress: 90,
    span: 4,
    enter: 'spin-soft',
    icon: Timer,
  },
  {
    id: 'analytics',
    title: 'Аналитика',
    subtitle: 'Ориентир визуального языка',
    body: 'Сетка виджетов, тренды, тепловая карта и привычки — эталон плотности и движения UI.',
    points: ['Единые shell-виджеты', 'Токены цвета и радиусов', 'Enter-анимации без шума'],
    status: 'live',
    progress: 95,
    span: 4,
    enter: 'expand-blur',
    icon: BarChart2,
  },
  {
    id: 'boards-tabs',
    title: 'Несколько досок',
    subtitle: 'Вкладки пространств',
    body: 'Отдельные доски как вкладки: создание, переключение и изоляция сетей ветвей.',
    points: ['Интерфейс вкладок', 'Создание новой доски', 'Изоляция данных доски'],
    status: 'planned',
    progress: 18,
    span: 4,
    enter: 'slide-left',
    icon: Map,
  },
  {
    id: 'tags',
    title: 'Теги и фильтры',
    subtitle: 'Синхрон настроек',
    body: 'Теги из настроек сразу доступны в фильтрах; дальше — более выразительная аналитика тегов.',
    points: ['Живое обновление фильтров', 'Цвет и ветка тега', 'Глубже в аналитике'],
    status: 'progress',
    progress: 64,
    span: 4,
    enter: 'wipe-up',
    icon: Tags,
  },
  {
    id: 'public',
    title: 'Onboarding и Roadmap',
    subtitle: 'Публичный контур',
    body: 'Отдельные страницы вне основного shell: знакомство с продуктом и прозрачный план развития.',
    points: ['Эта страница как концепт', 'Onboarding без app-chrome', 'Единые токены с аналитикой'],
    status: 'progress',
    progress: 55,
    span: 8,
    enter: 'slide-right',
    icon: Sparkles,
  },
]

const liveCount = computed(() => roadmapItems.filter((item) => item.status === 'live').length)
const progressCount = computed(
  () => roadmapItems.filter((item) => item.status === 'progress').length
)
const plannedCount = computed(
  () => roadmapItems.filter((item) => item.status === 'planned').length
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
  overflow-y: visible;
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
  min-height: 100%;
}

.roadmap-bg__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.35;

  &--a {
    width: min(48vw, 420px);
    height: min(48vw, 420px);
    top: -8%;
    left: -6%;
    background: color-mix(in srgb, var(--color-accent) 28%, transparent);
  }

  &--b {
    width: min(42vw, 360px);
    height: min(42vw, 360px);
    right: -4%;
    bottom: 12%;
    background: color-mix(in srgb, var(--color-success) 18%, transparent);
  }
}

.roadmap-bg__grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(color-mix(in srgb, var(--ui-border-color) 70%, transparent) 1px, transparent 1px),
    linear-gradient(90deg, color-mix(in srgb, var(--ui-border-color) 70%, transparent) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(circle at 50% 20%, #000 20%, transparent 75%);
  opacity: 0.45;
}

.roadmap-nav,
.roadmap-hero,
.roadmap-grid,
.roadmap-foot {
  position: relative;
  z-index: 1;
  width: min(1120px, 100%);
  margin-inline: auto;
}

.roadmap-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding-block-end: var(--space-6);
  border-bottom: var(--ui-border);
}

.roadmap-nav__brand {
  color: var(--text);
  font-family: 'Space Grotesk', sans-serif;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  text-decoration: none;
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
  padding-block: clamp(var(--space-10), 8vw, var(--space-16)) var(--space-8);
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
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(var(--text-2xl), 5vw, 3rem);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  letter-spacing: -0.03em;
}

.roadmap-hero__lead {
  max-width: 42rem;
  margin: var(--space-4) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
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

.roadmap-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--space-4);
  align-items: stretch;
}

.roadmap-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-height: 100%;
  padding: var(--space-1) 0 0;
}

.roadmap-card__text {
  margin: 0;
  color: var(--text);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.roadmap-card__points {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.roadmap-card__points li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-2);
  align-items: start;
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.roadmap-card__dot {
  width: 6px;
  height: 6px;
  margin-top: 0.4em;
  border-radius: 50%;
  background: var(--color-accent);
  flex: 0 0 auto;
}

.roadmap-card__bar {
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
      color-mix(in srgb, var(--color-accent) 70%, transparent),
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
  }
}

.roadmap-foot__actions {
  @include nest-shell(var(--radius-md), var(--space-1));
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  width: max-content;
  max-width: 100%;
  background: transparent;
  border: none;
  padding: 0;
}

.roadmap-btn {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--touch-target);
  padding: 0 var(--space-4);
  border: 1px solid var(--ui-border-color);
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

@media (max-width: 900px) {
  .roadmap-grid {
    grid-template-columns: 1fr;
  }

  :deep(.widget-shell) {
    grid-column: 1 / -1 !important;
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
