<template>
  <main class="roadmap-page" :class="{ 'is-ready': ready }">
    <nav class="roadmap-nav" aria-label="Публичные страницы">
      <NuxtLink class="roadmap-nav__brand" to="/onboarding">COF</NuxtLink>
      <div class="roadmap-nav__links">
        <NuxtLink to="/roadmap" aria-current="page">Roadmap</NuxtLink>
        <NuxtLink to="/onboarding">Onboarding</NuxtLink>
        <NuxtLink to="/support">Поддержка</NuxtLink>
        <NuxtLink to="/auth">Войти</NuxtLink>
        <ThemeToggleButton class="roadmap-theme" />
      </div>
    </nav>

    <header class="roadmap-hero">
      <p class="roadmap-hero__eyebrow">Публичная карта продукта</p>
      <h1 class="roadmap-hero__title">Roadmap</h1>
      <div class="roadmap-hero__lead">
        <p>
          Программисты снова ходят в дырявых носках и едят доширак на завтрак, обед
          и ужин. В бэклоге задач навалили столько, что он уже начинает издавать
          тревожные звуки и просится в отпуск. Руководство, конечно, все понимает и
          торжественно обещает:
        </p>
        <blockquote>
          Ребята, премии будут! Честно-честно. Сразу после релиза COF 3.0.
          <br />
          Ну… наверное.
        </blockquote>
        <p>
          Если, конечно, COF 3.0 когда-нибудь выйдет. И если к тому моменту у нас
          еще останутся программисты.
        </p>
      </div>
    </header>

    <section
      ref="mapRef"
      class="roadmap-map"
      aria-label="Путь развития Core of Life"
      :class="{ 'is-ready': ready }"
      :style="{ '--progress': `${progress}%`, '--cols': items.length }"
    >
      <div class="roadmap-map__inner">
        <ol class="roadmap-list">
          <li class="roadmap-rail-item" aria-hidden="true">
            <span class="roadmap-rail__base" />
            <span class="roadmap-rail__fill" />
            <span class="roadmap-rail__sweep" />
            <span class="roadmap-rail__tip" />
          </li>

          <li
            v-for="(item, index) in items"
            :key="item.id"
            class="roadmap-node"
            :class="{
              'is-done': item.status === 'done',
              'is-current': item.id === currentId,
              'is-goal': item.goal,
              'is-next': item.status === 'planned',
            }"
            :style="{ '--i': index, '--col': index + 1 }"
          >
            <div class="roadmap-node__meta">
              <span class="roadmap-node__idx">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="roadmap-node__phase">{{ item.phase }}</span>
            </div>

            <div class="roadmap-node__axis" aria-hidden="true">
              <span class="roadmap-node__dot">
                <span class="roadmap-node__dot-core" />
              </span>
            </div>

            <article class="roadmap-node__card">
              <h2 class="roadmap-node__title">
                <span class="roadmap-node__name">{{ item.title }}</span>
                <span
                  v-if="item.status === 'progress' || item.goal"
                  class="roadmap-node__flag"
                >{{ flag(item) }}</span>
              </h2>
              <ul class="roadmap-node__points">
                <li v-for="point in item.points" :key="point">{{ point }}</li>
              </ul>
            </article>
          </li>
        </ol>
      </div>
    </section>

    <footer class="roadmap-foot">
      <p class="roadmap-foot__copy">© Core of Life. Все права защищены 2025-2026</p>
      <div class="roadmap-foot__actions">
        <NuxtLink class="roadmap-btn roadmap-btn--primary" to="/onboarding">К onboarding</NuxtLink>
        <NuxtLink class="roadmap-btn" to="/auth">Открыть приложение</NuxtLink>
      </div>
    </footer>
  </main>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })

useSeoMeta({
  title: 'Roadmap - Core of Life',
  description:
    'Путь Core of Life: доски, привычки, фокус, аналитика, облако и совместная работа.',
  robots: 'index, follow',
})

const mapRef = ref<HTMLElement | null>(null)
const ready = ref(false)

let scrollTarget = 0
let scrollRaf = 0

function clampScroll(el: HTMLElement, value: number) {
  const max = Math.max(0, el.scrollWidth - el.clientWidth)
  return Math.min(max, Math.max(0, value))
}

function tickScroll() {
  const el = mapRef.value
  if (!el) {
    scrollRaf = 0
    return
  }

  const current = el.scrollLeft
  const delta = scrollTarget - current
  if (Math.abs(delta) < 0.4) {
    el.scrollLeft = scrollTarget
    scrollRaf = 0
    return
  }

  el.scrollLeft = current + delta * 0.22
  scrollRaf = requestAnimationFrame(tickScroll)
}

function onMapWheel(event: WheelEvent) {
  const el = mapRef.value
  if (!el || window.matchMedia('(max-width: 767px)').matches) return
  if (el.scrollWidth <= el.clientWidth) return
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
    scrollTarget = clampScroll(el, el.scrollLeft + event.deltaX)
    return
  }

      event.preventDefault()
  scrollTarget = clampScroll(
    el,
    (scrollRaf ? scrollTarget : el.scrollLeft) + event.deltaY
  )
  if (!scrollRaf) scrollRaf = requestAnimationFrame(tickScroll)
}

function onMapScroll() {
  const el = mapRef.value
  if (!el || scrollRaf) return
  scrollTarget = el.scrollLeft
}

onMounted(() => {
  document.documentElement.classList.add('is-roadmap')
  document.body.classList.add('is-roadmap')
  const el = mapRef.value
  if (el) {
    scrollTarget = el.scrollLeft
    el.addEventListener('wheel', onMapWheel, { passive: false })
    el.addEventListener('scroll', onMapScroll, { passive: true })
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ready.value = true
    })
  })
})

onBeforeUnmount(() => {
  const el = mapRef.value
  el?.removeEventListener('wheel', onMapWheel)
  el?.removeEventListener('scroll', onMapScroll)
  if (scrollRaf) cancelAnimationFrame(scrollRaf)
  document.documentElement.classList.remove('is-roadmap')
  document.body.classList.remove('is-roadmap')
})

type Status = 'done' | 'progress' | 'planned' | 'goal'

type Item = {
  id: string
  phase: string
  title: string
  points: string[]
  status: Status
  goal?: boolean
}

const currentId = 'sync'

const items: Item[] = [
  {
    id: 'boards',
    phase: 'ядро',
    title: 'Доски',
    points: [
      'ветки, этапы и связи на одной карте',
      'несколько досок в workspace',
      'автолейаут и перенос элементов между досками',
    ],
    status: 'done',
  },
  {
    id: 'habits',
    phase: 'ритм',
    title: 'Привычки',
    points: [
      'горизонты: день, неделя, месяц и год',
      'streak, архив и привязки к этапам',
      'задачи и привычки в общем workspace',
    ],
    status: 'done',
  },
  {
    id: 'focus',
    phase: 'ритм',
    title: 'Фокус',
    points: [
      'режимы фокуса с отдельной задачей сессии',
      'цвета, иконки и управление режимами',
      'плотный интерфейс для ежедневной работы',
    ],
    status: 'done',
  },
  {
    id: 'analytics',
    phase: 'обзор',
    title: 'Аналитика',
    points: [
      'обзор дня, ритма, состава и динамики',
      'аналитические виджеты и графики',
      'понятная плотность данных без перегруза',
    ],
    status: 'done',
  },
  {
    id: 'cloud',
    phase: 'сеть',
    title: 'Облако',
    points: [
      'облачный аккаунт и короткий ID',
      'workspace sync между устройствами',
      'локальный и серверный backup с восстановлением',
    ],
    status: 'done',
  },
  {
    id: 'share',
    phase: 'сеть',
    title: 'Совместно',
    points: [
      'приглашения с подтверждением через уведомление',
      'роли владельца, редактора и наблюдателя',
      'live-синхронизация доски и курсоров',
    ],
    status: 'done',
  },
  {
    id: 'testing',
    phase: 'ядро',
    title: 'Стабильность',
    points: [
      'контрактные тесты API и общих досок',
      'проверка мобильных форм и навигации',
      'стабильные модалки, backup и board workflow',
    ],
    status: 'done',
  },
  {
    id: 'sync',
    phase: 'сейчас',
    title: 'Надёжная совместная работа',
    points: [
      'сохранять каждое действие владельца и редактора',
      'не затирать локальные изменения при live-обновлении',
      'делать конфликты и права доступа явными',
    ],
    status: 'progress',
  },
  {
    id: 'ai',
    phase: 'далее',
    title: 'AI-агент',
    points: [
      'контекст текущей доски в ответах',
      'безопасные правки по запросу',
      'короткие и точные ответы',
    ],
    status: 'planned',
  },
  {
    id: 'desktop',
    phase: 'далее',
    title: 'Desktop-слой',
    points: [
      'быстрый запуск и системные жесты',
      'единое состояние между устройствами',
      'спокойная работа с большими картами',
    ],
    status: 'planned',
  },
  {
    id: 'cof-3',
    phase: 'цель',
    title: 'COF 3.0',
    points: [
      'надёжное ядро продукта',
      'совместные доски без потери изменений',
      'AI и desktop поверх устойчивой синхронизации',
    ],
    status: 'goal',
    goal: true,
  },
]

const progress = computed(() => {
  const index = items.findIndex((item) => item.id === currentId)
  if (index < 0) return 0
  const steps = items.length - 1
  if (steps <= 0) return 100
  // Rail starts at left edge of first column and ends at left edge of last;
  // left-aligned knots sit on that path.
  return Math.round((index / steps) * 100)
})

function flag(item: Item) {
  if (item.goal) return 'цель'
  if (item.status === 'progress') return 'сейчас'
  return ''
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
.roadmap-map,
.roadmap-foot {
  width: min(1080px, 100%);
  margin-inline: auto;
  opacity: 0;
  transform: translateY(var(--space-4));
  transition-property: opacity, transform;
  transition-duration: var(--duration-emphasized);
  transition-timing-function: var(--ease-emphasized);
}

.roadmap-page.is-ready {
  .roadmap-nav {
    opacity: 1;
    transform: none;
    transition-delay: 40ms;
  }

  .roadmap-hero {
    opacity: 1;
    transform: none;
    transition-delay: 120ms;
  }

  .roadmap-map {
    opacity: 1;
    transform: none;
    transition-delay: 220ms;
  }

  .roadmap-foot {
    opacity: 1;
    transform: none;
    transition-delay: 320ms;
  }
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
  flex: 0 0 auto;
  color: var(--text);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  text-decoration: none;
  letter-spacing: -0.02em;
}

.roadmap-nav__links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
  min-width: 0;

  a {
    @include inline-link;
    min-block-size: var(--touch-target);
    display: inline-flex;
    align-items: center;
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

.roadmap-hero__eyebrow {
  margin: 0 0 var(--space-3);
  color: var(--dim);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.roadmap-hero__title {
  margin: 0;
  max-width: 12ch;
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--heading-hero);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--heading-display-tracking);
  line-height: var(--heading-display-leading);
  text-wrap: balance;
}

.roadmap-hero__lead {
  max-width: 90ch;
  margin: var(--space-5) 0 0;
  color: var(--dim);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);

  p {
    margin: 0 0 var(--space-3);
    text-wrap: pretty;

    &:last-child {
      margin-bottom: 0;
    }
  }

  blockquote {
    margin: 0 0 var(--space-3);
    padding-left: var(--space-4);
    border-left: 1px solid color-mix(in srgb, var(--text) 28%, transparent);
    color: var(--text);
    font-style: normal;
    text-wrap: pretty;
  }
}

.roadmap-map {
  --roadmap-col: calc(var(--space-16) * 4);
  --roadmap-gap: var(--space-6);
  position: relative;
  width: min(1080px, 100%);
  margin-inline: auto;
  padding-block: var(--space-4);
}

.roadmap-map__inner {
  position: relative;
}

.roadmap-rail-item {
  display: none;
}

.roadmap-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
}

.roadmap-node {
  display: grid;
  grid-template-columns: var(--space-8) minmax(0, 1fr);
  grid-template-areas:
    'axis meta'
    'axis card';
  column-gap: var(--space-4);
  row-gap: var(--space-2);
  min-width: 0;
}

.roadmap-node__meta,
.roadmap-node__axis,
.roadmap-node__card {
  opacity: 0;
  transform: translateY(var(--space-3));
  transition-property: opacity, transform;
  transition-duration: var(--duration-emphasized);
  transition-timing-function: var(--ease-emphasized);
  transition-delay: calc(260ms + var(--i) * 48ms);

  .roadmap-map.is-ready & {
    opacity: 1;
    transform: none;
  }
}

.roadmap-node__meta {
  grid-area: meta;
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

.roadmap-node__idx,
.roadmap-node__phase,
.roadmap-node__flag {
  @include meta-text;
  font-family: var(--font-sans);
  font-variant-numeric: tabular-nums;
}

.roadmap-node__phase {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.roadmap-node__axis {
  grid-area: axis;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.roadmap-node__axis::after {
  content: '';
  flex: 1 1 auto;
  width: 1px;
  min-height: var(--space-8);
  margin-top: var(--space-2);
  background: var(--ui-border-color);
}

.roadmap-node__dot {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--space-4);
  height: var(--space-4);
  border-radius: var(--radius-full);
  border: 1px solid var(--dim);
  background: var(--bg);
  flex: 0 0 auto;
}

.roadmap-node__dot-core {
  width: var(--space-1);
  height: var(--space-1);
  border-radius: var(--radius-full);
  background: transparent;
}

.roadmap-node__card {
  grid-area: card;
  min-width: 0;
  padding-bottom: var(--space-3);
  border-bottom: var(--ui-border);
}

.roadmap-node__title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin: 0 0 var(--space-3);
  min-width: 0;
  font-family: var(--font-sans);
  font-size: var(--heading-3-size);
  font-weight: var(--heading-3-weight);
  line-height: var(--heading-3-leading);
  letter-spacing: var(--heading-3-tracking);
}

.roadmap-node__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.roadmap-node__points {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);

  li {
    position: relative;
    padding-left: var(--space-4);
    color: var(--dim);
    font-family: var(--font-sans);
    font-size: var(--body-size);
    font-weight: var(--weight-normal);
    line-height: var(--leading-relaxed);
    text-wrap: pretty;

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0.55em;
      width: var(--space-1);
      height: var(--space-1);
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--text) 40%, transparent);
    }
  }
}

.roadmap-node.is-done {
  .roadmap-node__dot {
    border-color: var(--success);
    background: var(--success);
  }

  .roadmap-node__dot-core {
    opacity: 0;
  }

  .roadmap-node__name {
    text-decoration: line-through;
    text-decoration-thickness: 1px;
    text-decoration-color: color-mix(in srgb, var(--text) 45%, transparent);
  }

  .roadmap-node__card::before {
    background: color-mix(in srgb, var(--success) 55%, transparent);
  }
}

.roadmap-node.is-current {
  .roadmap-node__dot {
    width: var(--space-5);
    height: var(--space-5);
    border-color: var(--text);
    background: var(--bg);
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--text) 35%, transparent);
    animation: roadmap-pulse 1.7s var(--ease-emphasized) infinite;
  }

  .roadmap-node__dot-core {
    width: var(--space-2);
    height: var(--space-2);
    background: var(--text);
    opacity: 1;
  }

  .roadmap-node__name,
  .roadmap-node__flag,
  .roadmap-node__points li {
    color: var(--text);
  }
}

.roadmap-node.is-goal {
  .roadmap-node__dot {
    border-radius: var(--radius-sm);
    border-color: var(--text);
    background: var(--bg);
  }

  .roadmap-node__dot-core {
    width: var(--space-2);
    height: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--text);
    opacity: 1;
  }
}

.roadmap-node.is-next {
  .roadmap-node__dot {
    border-color: var(--dim);
    background: transparent;
  }

  .roadmap-node__dot-core {
    opacity: 0;
  }
}

@keyframes roadmap-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--text) 40%, transparent);
  }
  70% {
    box-shadow: 0 0 0 var(--space-3) transparent;
  }
  100% {
    box-shadow: 0 0 0 0 transparent;
  }
}

@keyframes roadmap-fill-run {
  from {
    width: 0;
  }
  to {
    width: var(--progress);
  }
}

@keyframes roadmap-tip-run {
  0% {
    left: 0;
    opacity: 1;
  }
  85% {
    left: var(--progress);
    opacity: 1;
  }
  100% {
    left: var(--progress);
    opacity: 0;
  }
}

@keyframes roadmap-sweep-run {
  from {
    left: 0;
    opacity: 0.9;
  }
  to {
    left: var(--progress);
    opacity: 0;
  }
}

.roadmap-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-6);
  margin-top: clamp(var(--space-10), 8vw, var(--space-16));
  padding-top: var(--space-6);
  border-top: var(--ui-border);
}

.roadmap-foot__copy {
  min-width: 0;
  margin: 0;
  flex: 1 1 16rem;
  color: var(--dim);
  font-family: var(--font-sans);
  font-size: var(--body-size);
  font-weight: var(--weight-normal);
  line-height: var(--body-leading);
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

@media (min-width: 768px) {
  .roadmap-map {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    padding-block: var(--space-8) var(--space-4);
    scrollbar-width: none;
    -ms-overflow-style: none;
    scroll-behavior: auto;

    &::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }
  }

  .roadmap-map__inner {
    width: max-content;
    min-width: 100%;
    padding-inline: 0;
  }

  .roadmap-list {
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--roadmap-col));
    grid-template-rows: auto var(--space-8) auto;
    column-gap: var(--roadmap-gap);
    row-gap: 0;
    align-items: start;
    width: max-content;
    min-width: 100%;
  }

  .roadmap-node {
    display: contents;
  }

  .roadmap-rail-item {
    --rail-span: calc((var(--cols) - 1) * (var(--roadmap-col) + var(--roadmap-gap)));
    display: block;
    position: relative;
    grid-row: 2;
    grid-column: 1 / -1;
    align-self: center;
    justify-self: start;
    width: var(--rail-span);
    max-width: 100%;
    height: 1px;
    margin: 0;
    pointer-events: none;
    z-index: 0;
  }

  .roadmap-rail__base,
  .roadmap-rail__fill,
  .roadmap-rail__sweep,
  .roadmap-rail__tip {
    position: absolute;
    inset-block: 0;
    height: 1px;
  }

  .roadmap-rail__base {
    inset-inline: 0;
    background: color-mix(in srgb, var(--text) 28%, transparent);
  }

  .roadmap-rail__fill {
    left: 0;
    width: 0;
    background: var(--success);
    transform-origin: left center;

    .roadmap-map.is-ready & {
      animation: roadmap-fill-run var(--duration-emphasized) var(--ease-emphasized) forwards;
    }
  }

  .roadmap-rail__sweep {
    top: 50%;
    left: 0;
    width: var(--space-10);
    height: var(--space-1);
    border-radius: var(--radius-full);
    background: linear-gradient(
      90deg,
      transparent 0%,
      color-mix(in srgb, var(--success) 85%, transparent) 50%,
      transparent 100%
    );
    opacity: 0;
    translate: 0 -50%;
    pointer-events: none;

    .roadmap-map.is-ready & {
      animation: roadmap-sweep-run 1.2s var(--ease-emphasized) 0.05s forwards;
    }
  }

  .roadmap-rail__tip {
    top: 50%;
    left: 0;
    width: var(--space-2);
    height: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--success);
    translate: -50% -50%;
    opacity: 0;
    pointer-events: none;
    z-index: 0;

    .roadmap-map.is-ready & {
      animation: roadmap-tip-run var(--duration-emphasized) var(--ease-emphasized) forwards;
    }
  }

  .roadmap-node__meta {
    grid-row: 1;
    grid-column: var(--col);
    justify-content: flex-start;
    margin-bottom: var(--space-3);
    text-align: left;
  }

  .roadmap-node__axis {
    grid-row: 2;
    grid-column: var(--col);
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    height: var(--space-8);
    z-index: 1;
  }

  .roadmap-node__axis::after {
    display: none;
  }

  .roadmap-node__dot {
    position: relative;
    z-index: 1;
  }

  .roadmap-node__card {
    grid-row: 3;
    grid-column: var(--col);
    border-bottom: 0;
    padding-bottom: 0;
  }

  .roadmap-node__card::before {
    content: '';
    display: block;
    width: 1px;
    height: var(--space-6);
    margin: 0 0 var(--space-4);
    margin-left: calc(var(--space-4) / 2 - 0.5px);
    background: var(--ui-border-color);
  }

  .roadmap-node.is-current .roadmap-node__card::before {
    margin-left: calc(var(--space-5) / 2 - 0.5px);
  }

  .roadmap-node__title {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
    text-align: left;
  }

  .roadmap-node__name {
    white-space: normal;
    text-align: left;
    @include text-clamp(2);
  }

  .roadmap-node__points li {
    text-align: left;
  }
}

@media (max-width: 767px) {
  .roadmap-page {
    padding-inline: max(var(--space-3), env(safe-area-inset-left, 0px))
      max(var(--space-3), env(safe-area-inset-right, 0px));
  }

  .roadmap-nav {
    flex-wrap: wrap;
  }

  .roadmap-nav__links {
    flex: 1 1 100%;
    justify-content: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .roadmap-nav,
  .roadmap-hero,
  .roadmap-map,
  .roadmap-foot,
  .roadmap-node__meta,
  .roadmap-node__axis,
  .roadmap-node__card,
  .roadmap-rail__fill,
  .roadmap-rail__tip,
  .roadmap-rail__sweep,
  .roadmap-btn {
    transition: none !important;
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
  }

  .roadmap-map.is-ready .roadmap-rail__fill {
    width: var(--progress);
  }

  .roadmap-map.is-ready .roadmap-rail__tip {
    left: var(--progress);
    opacity: 0;
  }

  .roadmap-node.is-current .roadmap-node__dot {
    animation: none;
  }
}
</style>
