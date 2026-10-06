<template>
  <div class="onboarding">
    <div class="top-progress">
      <div class="progress-fill" :style="{ width: progress + '%' }" />
    </div>

    <ThemeToggleButton class="onboarding-theme-toggle" />

    <div class="deck-glow" aria-hidden="true">
      <span class="glow glow--one"></span>
      <span class="glow glow--two"></span>
    </div>

    <header class="deck-header">
      <div class="deck-brand">
        <span class="logo">COF</span>
        <AppBadge size="sm" class="beta-badge">beta</AppBadge>
      </div>
      <AppButton
        size="sm"
        variant="secondary"
        class="skip-btn"
        @click="finishOnboarding"
      >
        Пропустить
        <ChevronRight :size="16" />
      </AppButton>
    </header>

    <nav class="deck-nav" aria-label="Главы онбординга">
      <ul class="nav-track">
        <li v-for="chapter in chapters" :key="chapter.id">
          <button
            type="button"
            class="nav-chip"
            :class="{ 'is-active': activeChapter === chapter.id }"
            :aria-current="activeChapter === chapter.id ? 'true' : undefined"
            @click="goToChapter(chapter.id)"
          >
            <span class="nav-num">{{ chapter.num }}</span>
            <span class="nav-title">{{ chapter.title }}</span>
          </button>
        </li>
      </ul>
    </nav>

    <div class="scroll-container" ref="scrollContainer" @scroll="handleScroll">
      <section id="step-1" class="section section--intro" data-chapter="intro">
        <div class="section-content intro-grid">
          <div
            v-motion
            class="intro-lead"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 60 },
            }"
          >
            <AppBadge variant="eyebrow" class="eyebrow">Core of Life</AppBadge>
            <h1 class="display-title">
              <span class="line">Управляйте</span>
              <span class="line">спокойно</span>
            </h1>
            <p class="lead-text">
              COF — минималистичная система для тех, кто хочет вести задачи,
              привычки и цели без лишнего шума.
            </p>
          </div>

          <div
            v-motion
            class="intro-stats"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 140 },
            }"
          >
            <div class="stat-panel">
              <span class="stat-value">3</span>
              <span class="stat-label">задачи на день</span>
            </div>
            <div class="stat-panel stat-panel--accent">
              <span class="stat-value">100%</span>
              <span class="stat-label">контроль над данными</span>
            </div>
          </div>

          <div
            v-motion
            class="intro-wide"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 220 },
            }"
          >
            <div class="wide-head">
              <span class="wide-tag">Правило трёх</span>
              <span class="wide-meta">Фокус вместо списков</span>
            </div>
            <p class="wide-text">
              Три задачи на день, три на неделю, три на месяц, три на год.
              Короткий список держит внимание там, где оно нужно.
            </p>
          </div>
        </div>
      </section>

      <section id="step-2" class="section section--split" data-chapter="philosophy">
        <div class="section-content split-grid">
          <div
            v-motion
            class="split-lead"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360 },
            }"
          >
            <AppBadge variant="eyebrow" class="eyebrow">01 — Философия</AppBadge>
            <h2 class="display-title">Три — число осознанности</h2>
            <p class="lead-text">
              Длинные списки создают иллюзию занятости. Правило трёх на каждый
              горизонт освобождает внимание и направляет энергию туда, где она
              действительно нужна.
            </p>
          </div>

          <div
            v-motion
            class="rule-grid"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 100 },
            }"
          >
            <GlassCard
              v-for="rule in rules"
              :key="rule.label"
              variant="surface"
              no-padding
              class="rule-panel"
            >
              <div class="rule-inner">
                <span class="rule-index">{{ rule.index }}</span>
                <span class="rule-value">{{ rule.number }}</span>
                <span class="rule-label">{{ rule.label }}</span>
              </div>
            </GlassCard>
          </div>
        </div>
      </section>

      <section id="step-3" class="section section--split" data-chapter="progress">
        <div class="section-content split-grid split-grid--reverse">
          <div
            v-motion
            class="split-lead"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360 },
            }"
          >
            <AppBadge variant="eyebrow" class="eyebrow">02 — Прогресс</AppBadge>
            <h2 class="display-title">Видеть путь</h2>
            <p class="lead-text">
              Интерактивная доска показывает маршрут развития: добавляйте этапы,
              связывайте их, отмечайте пройденное. Вы всегда знаете, куда
              движетесь и что уже позади.
            </p>
          </div>

          <div
            v-motion
            class="feature-grid"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 100 },
            }"
          >
            <GlassCard
              v-for="feature in features"
              :key="feature.title"
              variant="surface"
              no-padding
              class="feature-panel"
              :class="{ 'feature-panel--accent': feature.accent }"
            >
              <div class="feature-inner">
                <span class="feature-icon">
                  <component :is="feature.icon" :size="24" />
                </span>
                <span class="feature-title">{{ feature.title }}</span>
                <span class="feature-text">{{ feature.text }}</span>
              </div>
            </GlassCard>
          </div>
        </div>
      </section>

      <section id="step-4" class="section section--split" data-chapter="tools">
        <div class="section-content split-grid">
          <div
            v-motion
            class="split-lead"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360 },
            }"
          >
            <AppBadge variant="eyebrow" class="eyebrow">03 — Инструменты</AppBadge>
            <h2 class="display-title">Всё, что нужно</h2>
            <p class="lead-text">
              Привычки, задачи и персонализация живут в одном пространстве.
              Ничего лишнего, только то, чем пользуешься каждый день.
            </p>
          </div>

          <div
            v-motion
            class="tool-grid"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 100 },
            }"
          >
            <GlassCard
              v-for="tool in tools"
              :key="tool.title"
              variant="surface"
              no-padding
              class="tool-panel"
              :class="{ 'tool-panel--accent': tool.accent }"
            >
              <div class="tool-inner">
                <span class="tool-icon">
                  <component :is="tool.icon" :size="28" />
                </span>
                <h3 class="tool-title">{{ tool.title }}</h3>
                <p class="tool-text">{{ tool.text }}</p>
              </div>
            </GlassCard>
          </div>
        </div>
      </section>

      <section id="step-5" class="section section--split" data-chapter="data">
        <div class="section-content split-grid split-grid--reverse">
          <div
            v-motion
            class="split-lead"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360 },
            }"
          >
            <AppBadge variant="eyebrow" class="eyebrow">04 — Данные</AppBadge>
            <h2 class="display-title">Только ваши</h2>
            <p class="lead-text">
              Облачный аккаунт синхронизирует данные между устройствами, а
              экспорт, импорт и локальные резервные копии оставляют контроль у
              вас.
            </p>
          </div>

          <div
            v-motion
            class="data-grid"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 100 },
            }"
          >
            <GlassCard
              v-for="item in dataItems"
              :key="item.title"
              variant="surface"
              no-padding
              class="data-panel"
              :class="{ 'data-panel--accent': item.accent }"
            >
              <div class="data-inner">
                <span class="data-icon">
                  <component :is="item.icon" :size="20" />
                </span>
                <span class="data-title">{{ item.title }}</span>
                <span class="data-text">{{ item.text }}</span>
              </div>
            </GlassCard>
          </div>
        </div>
      </section>

      <section id="step-6" class="section section--about" data-chapter="about">
        <div class="section-content">
          <div
            v-motion
            class="about-head"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360 },
            }"
          >
            <AppBadge variant="eyebrow" class="eyebrow">05 — О проекте</AppBadge>
            <h2 class="display-title">Независимая разработка</h2>
            <p class="lead-text about-text">
              COF создаётся одним разработчиком как персональный инструмент для
              осознанного управления задачами. Проект в активной бета‑стадии:
              возможны мелкие недочёты, но каждая деталь дорабатывается.
            </p>
            <p class="lead-text about-text">
              Поддержите разработку — любая сумма помогает быстрее выпускать
              новые возможности.
            </p>
          </div>

          <GlassCard
            v-motion
            variant="surface"
            no-padding
            class="about-panel"
            :initial="{ opacity: 0, y: 24 }"
            :visible-once="{
              opacity: 1,
              y: 0,
              transition: { duration: 360, delay: 120 },
            }"
          >
            <div class="about-inner">
              <div class="donation-wrapper">
                <AppButton
                  variant="secondary"
                  size="md"
                  class="donation-btn"
                  :aria-expanded="showDonation"
                  @click="showDonation = !showDonation"
                >
                  <Heart :size="18" />
                  Поддержать проект
                  <ChevronRight :size="16" class="chevron" />
                </AppButton>

                <div v-if="showDonation" class="donation-content">
                  <div class="donation-options">
                    <div class="wallet-info">
                      <span class="network-badge">TRC-20 (USDT)</span>
                      <code class="wallet-code"
                        >TXjoHFudFFQT6hXSqb55xz5W2KQUAAbnF8</code
                      >
                      <p class="donation-hint">
                        Нажмите на адрес, чтобы скопировать
                      </p>
                    </div>
                    <div class="cloudtips-card">
                      <div class="cloudtips-head">
                        <span class="network-badge">CloudTips</span>
                        <span>Быстрый перевод</span>
                      </div>
                      <p>
                        Поддержать разработку банковской картой или через СБП.
                      </p>
                      <a
                        class="cloudtips-link"
                        href="https://pay.cloudtips.ru/p/f36fd8ac"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Перейти к переводу
                        <ArrowRight :size="16" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div class="contacts">
                <a
                  href="https://t.me/borisov_1"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Send :size="16" />
                  <span>Telegram</span>
                </a>
                <a
                  href="https://www.instagram.com/borisov.volkov/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Instagram :size="16" />
                  <span>Instagram</span>
                </a>
                <a href="mailto:sergeyborisov_1@vk.ru">
                  <Mail :size="16" />
                  <span>Email</span>
                </a>
              </div>
            </div>
          </GlassCard>
        </div>
      </section>

      <section id="step-7" class="section section--start">
        <div
          v-motion
          class="section-content start-content"
          :initial="{ opacity: 0, y: 24 }"
          :visible-once="{
            opacity: 1,
            y: 0,
            transition: { duration: 360 },
          }"
        >
          <h2 class="display-title display-title--center">Начните сегодня</h2>
          <p class="start-text">
            Создайте три задачи и почувствуйте, как фокус меняет всё.
          </p>

          <AppButton
            variant="primary"
            size="md"
            class="start-button"
            @click="finishOnboarding"
          >
            Открыть COF
            <ArrowRight :size="20" />
          </AppButton>

          <p class="start-hint">
            Вернуться к гайду можно в любой момент — иконка вопроса в хедере.
          </p>

          <div class="final-links">
            <NuxtLink to="/privacy">Конфиденциальность</NuxtLink>
            <NuxtLink to="/terms">Условия</NuxtLink>
            <NuxtLink to="/support">Поддержка</NuxtLink>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  ArrowRight,
  Calendar,
  ChevronRight,
  Download,
  GitBranch,
  Heart,
  Instagram,
  Mail,
  Move,
  Palette,
  RotateCw,
  Send,
  Shield,
  Target,
  Upload,
} from 'lucide-vue-next'

definePageMeta({
  layout: false,
})

useSeoMeta({
  title: 'Управление задачами, привычками и целями',
  description:
    'Core of Life объединяет задачи, привычки, цели, аналитику и фокус в одном приложении.',
  ogTitle: 'Core of Life',
  ogDescription:
    'Управляйте задачами, привычками, целями и фокусом в едином личном пространстве.',
  ogType: 'website',
  twitterCard: 'summary',
  robots: 'index, follow',
})

useHead({
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Core of Life',
        applicationCategory: 'ProductivityApplication',
        operatingSystem: 'Web',
        description:
          'Приложение для управления задачами, привычками, целями, аналитикой и фокусом.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      }),
    },
  ],
})

const onboardingStore = useOnboardingStore()
const authStore = useAuthStore()
const router = useRouter()

const scrollContainer = ref<HTMLElement | null>(null)
const progress = ref(0)
const activeChapter = ref('intro')
const showDonation = ref(false)

const chapters = [
  { id: 'intro', num: '00', title: 'Начало' },
  { id: 'philosophy', num: '01', title: 'Философия' },
  { id: 'progress', num: '02', title: 'Прогресс' },
  { id: 'tools', num: '03', title: 'Инструменты' },
  { id: 'data', num: '04', title: 'Данные' },
  { id: 'about', num: '05', title: 'О проекте' },
]

const rules = [
  { index: '01', number: 3, label: 'задачи на день' },
  { index: '02', number: 3, label: 'на неделю' },
  { index: '03', number: 3, label: 'на месяц' },
  { index: '04', number: 3, label: 'на год' },
]

const features = [
  {
    icon: GitBranch,
    title: 'Связывайте этапы',
    text: 'Ветки показывают, как одно решение тянет за собой следующее.',
    accent: false,
  },
  {
    icon: Target,
    title: 'Отмечайте пройденное',
    text: 'Пройденные вехи остаются на карте и держат темп.',
    accent: false,
  },
  {
    icon: Move,
    title: 'Меняйте траекторию',
    text: 'Планы сдвигаются — доска двигается вместе с ними.',
    accent: true,
  },
]

const tools = [
  {
    icon: RotateCw,
    title: 'Привычки',
    text: 'Повторяйте без ограничений — закрепляйте ритуалы.',
    accent: true,
  },
  {
    icon: Calendar,
    title: 'Задачи',
    text: 'Три на день, неделю, месяц и год — фокус на главном.',
    accent: false,
  },
  {
    icon: Palette,
    title: 'Персонализация',
    text: 'Тема, акценты, аватар — настройте под себя.',
    accent: false,
  },
]

const dataItems = [
  {
    icon: Shield,
    title: 'Синхронизация',
    text: 'Облачный аккаунт держит данные в актуальном состоянии на всех устройствах.',
    accent: false,
  },
  {
    icon: Download,
    title: 'Экспорт',
    text: 'Выгружайте свои данные в любой момент, без запросов в поддержку.',
    accent: false,
  },
  {
    icon: Upload,
    title: 'Импорт',
    text: 'Переносите записи из резервной копии и продолжайте с того же места.',
    accent: true,
  },
]

function finishOnboarding() {
  onboardingStore.markAsSeen()
  router.push(authStore.isAuthenticated ? '/' : '/register')
}

function goToChapter(id: string) {
  const container = scrollContainer.value
  const target = container?.querySelector<HTMLElement>(`[data-chapter="${id}"]`)
  if (!container || !target) return

  container.scrollTo({
    top: target.offsetTop,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function handleScroll() {
  const container = scrollContainer.value
  if (!container) return

  const scrollHeight = container.scrollHeight - container.clientHeight
  progress.value =
    scrollHeight > 0 ? (container.scrollTop / scrollHeight) * 100 : 0

  const marker = container.scrollTop + container.clientHeight * 0.35
  const sections =
    container.querySelectorAll<HTMLElement>('[data-chapter]')

  let current = 'intro'
  sections.forEach((section) => {
    if (section.offsetTop - container.offsetTop <= marker) {
      current = section.dataset.chapter ?? current
    }
  })
  activeChapter.value = current
}

onMounted(() => {
  handleScroll()
})

onUnmounted(() => {
  progress.value = 0
})
</script>

<style scoped lang="scss">
.onboarding {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  isolation: isolate;
  z-index: 9999;
}

.onboarding-theme-toggle {
  position: fixed;
  right: max(var(--space-5), env(safe-area-inset-right, 0px));
  bottom: max(var(--space-5), env(safe-area-inset-bottom, 0px));
  z-index: 260;
}

.top-progress {
  position: fixed;
  top: 0;
  right: 0;
  left: 0;
  z-index: 200;
  height: 2px;
  background: var(--ui-border-color);

  .progress-fill {
    width: 0%;
    height: 100%;
    background: var(--color-accent);
    transition: width var(--duration-fast) linear;
  }
}

.deck-glow {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 0;
}

.glow {
  position: absolute;
  border-radius: var(--radius-full);
  filter: blur(120px);

  &--one {
    top: -20%;
    left: -10%;
    width: min(60vw, 620px);
    aspect-ratio: 1;
    background: color-mix(in srgb, var(--color-accent) 6%, transparent);
  }

  &--two {
    right: -15%;
    bottom: -25%;
    width: min(52vw, 520px);
    aspect-ratio: 1;
    background: color-mix(in srgb, var(--color-accent) 4%, transparent);
  }
}

.deck-header {
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-block: calc(env(safe-area-inset-top, 0px) + var(--panel-padding))
    var(--space-3);
  padding-inline: max(var(--space-5), env(safe-area-inset-left, 0px))
    max(var(--space-5), env(safe-area-inset-right, 0px));
}

.deck-brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.logo {
  @include heading-2;
  @include text-ellipsis;
  color: var(--color-accent);
}

.beta-badge {
  @include text-ellipsis;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.skip-btn {
  flex: 0 0 auto;
}

.deck-nav {
  position: relative;
  z-index: 10;
  padding-inline: max(var(--space-5), env(safe-area-inset-left, 0px))
    max(var(--space-5), env(safe-area-inset-right, 0px));
}

.nav-track {
  @include hide-scrollbar;
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0 0 var(--space-3);
  overflow-x: auto;
  list-style: none;
}

.nav-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-1);
  color: var(--color-text-secondary);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 34%, transparent);
    color: var(--color-text-primary);
  }

  &.is-active {
    border-color: transparent;
    background: var(--color-accent);
    color: var(--color-bg);
  }
}

.nav-num {
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-semibold);
  opacity: 0.7;
}

.nav-chip.is-active .nav-num {
  opacity: 1;
}

.scroll-container {
  position: relative;
  z-index: 5;
  flex: 1;
  overflow-x: hidden;
  overflow-y: auto;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
}

.section {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: var(--space-12) var(--space-10) var(--space-12);
}

.section-content {
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
}

.display-title {
  margin: 0 0 var(--space-5);
  font-size: var(--heading-hero);
  font-weight: var(--weight-bold);
  line-height: var(--heading-display-leading);
  letter-spacing: var(--heading-display-tracking);
  color: var(--color-text-primary);
  text-wrap: balance;

  .line {
    display: block;
  }

  &--center {
    text-align: center;
  }
}

.eyebrow {
  margin-bottom: var(--space-4);
}

.lead-text {
  @include body-text;
  max-width: 62ch;
  margin: 0;
  color: var(--color-text-secondary);
  text-wrap: pretty;
}

/* Intro */

.intro-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: var(--space-6);
  align-items: start;
}

.intro-lead {
  min-width: 0;
}

.intro-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.stat-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  justify-content: space-between;
  min-height: calc(var(--space-16) * 2);
  padding: var(--panel-padding);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);

  &--accent {
    border-color: transparent;
    background: var(--color-accent);
    color: var(--color-bg);

    .stat-label {
      color: inherit;
    }
  }
}

.stat-value {
  @include heading-1;
  font-size: var(--heading-hero);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
}

.stat-label {
  @include caption-text;
  color: var(--color-text-secondary);
  text-wrap: pretty;
}

.intro-wide {
  grid-column: 1 / -1;
  min-width: 0;
}

.wide-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.wide-tag {
  @include heading-3;
  color: var(--color-text-primary);
}

.wide-meta {
  @include caption-text;
  @include text-ellipsis;
  color: var(--color-text-muted);
}

.wide-text {
  @include body-text;
  max-width: 72ch;
  margin: 0;
  color: var(--color-text-secondary);
  text-wrap: pretty;
}

/* Split sections */

.split-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  gap: var(--space-10);
  align-items: center;

  &--reverse {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);

    .split-lead {
      order: 2;
    }
  }
}

.split-lead {
  min-width: 0;
}

/* Rule of three */

.rule-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.rule-panel {
  @include nest-shell(var(--radius-lg), var(--panel-gap));
}

.rule-inner {
  @include nest-item;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  min-height: calc(var(--space-16) * 1.6);
  padding: var(--panel-padding);
  background: var(--color-surface-2);
}

.rule-index {
  @include caption-text;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

.rule-value {
  @include heading-1;
  font-size: var(--heading-hero);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
  color: var(--color-accent);
}

.rule-label {
  @include caption-text;
  margin-top: auto;
  color: var(--color-text-secondary);
  text-wrap: pretty;
}

/* Feature / tool / data panels */

.feature-grid,
.tool-grid,
.data-grid {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.feature-grid,
.data-grid {
  grid-template-columns: 1fr;
}

.tool-grid {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  align-items: stretch;
}

.feature-panel,
.tool-panel,
.data-panel {
  @include nest-shell(var(--radius-lg), var(--panel-gap));

  &--accent {
    border-color: transparent;
    background: var(--color-accent);
  }
}

.feature-inner,
.tool-inner,
.data-inner {
  @include nest-item;
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--panel-padding);
  background: var(--color-surface-2);
}

.feature-inner {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;

  .feature-text {
    grid-column: 2;
  }
}

.feature-icon,
.tool-icon,
.data-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-accent);
}

.feature-title,
.data-title {
  @include heading-3;
  @include text-ellipsis;
  color: var(--color-text-primary);
}

.feature-text,
.tool-text,
.data-text {
  @include caption-text;
  margin: 0;
  color: var(--color-text-secondary);
  text-wrap: pretty;
}

.tool-inner {
  align-content: start;
  min-height: 100%;
}

.tool-title {
  @include heading-3;
  margin: 0;
  color: var(--color-text-primary);
}

.feature-panel--accent,
.tool-panel--accent,
.data-panel--accent {
  .feature-inner,
  .tool-inner,
  .data-inner {
    background: color-mix(in srgb, var(--color-bg) 12%, transparent);
  }

  .feature-icon,
  .tool-icon,
  .data-icon,
  .feature-title,
  .tool-title,
  .data-title {
    color: var(--color-bg);
  }

  .feature-text,
  .tool-text,
  .data-text {
    color: color-mix(in srgb, var(--color-bg) 72%, transparent);
  }
}

/* About */

.about-head {
  max-width: 72ch;
  margin-bottom: var(--space-6);
}

.about-text + .about-text {
  margin-top: var(--space-3);
}

.about-panel {
  @include nest-shell(var(--radius-lg), var(--panel-gap));
}

.about-inner {
  @include nest-item;
  padding: var(--panel-padding);
  background: var(--color-surface-2);
}

.donation-wrapper {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}

.chevron {
  transition: transform var(--duration-normal) var(--ease-standard);
}

.donation-btn[aria-expanded='true'] .chevron {
  transform: rotate(90deg);
}

.donation-content {
  width: 100%;
}

.donation-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.wallet-info,
.cloudtips-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
}

.wallet-info {
  align-items: flex-start;
}

.network-badge {
  @include caption-text;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  color: var(--color-text-muted);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
}

.wallet-code {
  font-family: 'JetBrains Mono', monospace;
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  color: var(--color-accent);
  overflow-wrap: break-word;
  user-select: all;
  cursor: copy;
}

.donation-hint {
  @include caption-text;
  margin: 0;
  color: var(--color-text-muted);
}

.cloudtips-card {
  p {
    @include caption-text;
    margin: 0;
    color: var(--color-text-secondary);
    text-wrap: pretty;
  }
}

.cloudtips-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.cloudtips-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  color: var(--color-bg);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-decoration: none;
  transition:
    opacity var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover {
    opacity: 0.88;
  }

  &:active {
    transform: scale(0.98);
  }
}

.contacts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-4);

  a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--control-height-sm);
    padding-inline: var(--space-3);
    border: var(--ui-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    text-decoration: none;
    transition:
      background var(--transition-standard),
      border-color var(--transition-standard),
      color var(--transition-standard);
    @include text-ellipsis;

    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 42%, transparent);
      background: color-mix(in srgb, var(--color-accent) 6%, transparent);
      color: var(--color-accent);
    }
  }
}

/* Start */

.section--start {
  padding-bottom: calc(var(--space-16) + var(--space-10));
}

.start-content {
  display: grid;
  justify-items: center;
  width: min(100%, 760px);
  text-align: center;
}

.start-text {
  @include body-text;
  max-width: 52ch;
  margin: 0 0 var(--space-8);
  color: var(--color-text-secondary);
  text-wrap: pretty;
}

.start-button {
  min-height: var(--control-height-lg);
  padding-inline: var(--space-8);
  font-size: var(--text-lg);
}

.start-hint {
  @include caption-text;
  max-width: 48ch;
  margin: var(--space-4) 0 0;
  color: var(--color-text-muted);
  text-wrap: pretty;
}

.final-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
  margin-top: var(--space-8);
  color: var(--color-text-muted);
  font-size: var(--text-xs);

  a {
    @include inline-link;
    color: var(--color-text-muted);
  }
}

/* Tablet */

@include tablet {
  .deck-header,
  .deck-nav {
    padding-inline: max(var(--space-6), env(safe-area-inset-left, 0px))
      max(var(--space-6), env(safe-area-inset-right, 0px));
  }

  .section {
    padding-inline: var(--space-6);
  }

  .intro-grid {
    grid-template-columns: 1fr;
    gap: var(--space-5);
  }

  .intro-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .split-grid,
  .split-grid--reverse {
    grid-template-columns: 1fr;
    gap: var(--space-6);

    .split-lead {
      order: 0;
    }
  }
}

/* Mobile */

@include mobile {
  .onboarding-theme-toggle {
    right: max(var(--space-3), env(safe-area-inset-right, 0px));
    bottom: max(var(--space-3), env(safe-area-inset-bottom, 0px));
  }

  .deck-header {
    padding-inline: max(var(--space-4), env(safe-area-inset-left, 0px))
      max(var(--space-4), env(safe-area-inset-right, 0px));
  }

  .deck-nav {
    padding-inline: max(var(--space-4), env(safe-area-inset-left, 0px))
      max(var(--space-4), env(safe-area-inset-right, 0px));
  }

  .logo {
    font-size: var(--text-lg);
  }

  .beta-badge {
    display: none;
  }

  .section {
    padding: var(--space-8) var(--space-4) var(--space-10);
  }

  .display-title {
    margin-bottom: var(--space-4);
  }

  .lead-text {
    font-size: var(--text-sm);
  }

  .intro-stats {
    grid-template-columns: 1fr;
  }

  .stat-panel {
    min-height: 0;
  }

  .stat-value {
    font-size: var(--heading-display);
  }

  .rule-grid {
    grid-template-columns: 1fr;
  }

  .rule-inner {
    min-height: 0;
  }

  .rule-value {
    font-size: var(--heading-display);
  }

  .tool-grid {
    grid-template-columns: 1fr;
  }

  .wide-head {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
  }

  .contacts {
    width: 100%;

    a {
      flex: 1 1 auto;
      justify-content: center;
    }
  }

  .start-button {
    width: 100%;
    min-height: var(--touch-target);
    font-size: var(--text-md);
  }

  .section--start {
    padding-bottom: calc(var(--space-12) + var(--space-6));
  }
}

@media (prefers-reduced-motion: reduce) {
  .scroll-container {
    scroll-behavior: auto;
  }

  .top-progress .progress-fill,
  .chevron {
    transition: none;
  }
}
</style>
