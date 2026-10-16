<script setup lang="ts">
import type { Edge, Node } from '@vue-flow/core'
import { Background, Handle, Position, VueFlow } from '@vue-flow/core'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import {
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  Clock,
  FileImage,
  Flame,
  GitBranch,
  Heart,
  Layers3,
  Share2,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-vue-next'
import type { Component } from 'vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

defineOptions({ name: 'OnboardingPage' })

type NodeKind = 'root' | 'branch' | 'task'

interface DemoNodeData {
  label: string
  count: string
  kind: NodeKind
}

interface StepItem {
  number: string
  title: string
  subtitle: string
  bullets: string[]
}

interface FeatureItem {
  icon: Component
  title: string
  description: string
}

const router = useRouter()

const steps: StepItem[] = [
  {
    number: '1',
    title: 'Создай ветки и этапы',
    subtitle: 'Ветка — крупная цель. Этап — шаг к ней. Всё на одной бесконечной доске.',
    bullets: [
      'Ветка — карточка с кубиком-маркером',
      'Этап — точка на графе с кружком',
      'Иконки, цвета, описания — настраивается всё',
    ],
  },
  {
    number: '2',
    title: 'Соединяй хендлами',
    subtitle: 'Тяни связь от этапа к ветке — так рождается дерево планирования.',
    bullets: [
      'Хендлы сверху, снизу и по бокам',
      'Реактивная перестройка графа',
      'Зум, пан, миникарта, сетка',
    ],
  },
  {
    number: '3',
    title: 'Раскидай задачи по горизонтам',
    subtitle: 'День, неделя, месяц, год — не больше трёх активных в каждом.',
    bullets: [
      'Не больше 3 задач в горизонте',
      'Остальное — в архив с реактивацией',
      'Счётчики и прогресс-бары в реальном времени',
    ],
  },
]

const demoNodes: Node<DemoNodeData>[] = [
  { id: 'root', type: 'cof', position: { x: 0, y: 120 }, data: { label: 'Жизнь мечты', count: '11 задач', kind: 'root' } },
  { id: 'body', type: 'cof', position: { x: 280, y: 20 }, data: { label: 'Тело', count: '0 / 4', kind: 'branch' } },
  { id: 'mind', type: 'cof', position: { x: 280, y: 220 }, data: { label: 'Разум', count: '0 / 2', kind: 'branch' } },
  { id: 'train', type: 'cof', position: { x: 560, y: 0 }, data: { label: 'Тренировка', count: '2 / 4', kind: 'task' } },
  { id: 'read', type: 'cof', position: { x: 560, y: 200 }, data: { label: 'Чтение', count: '0 / 1', kind: 'task' } },
  { id: 'deep', type: 'cof', position: { x: 560, y: 320 }, data: { label: 'Deep work', count: '1 / 3', kind: 'task' } },
]

const demoEdges: Edge[] = [
  { id: 'e-root-body', source: 'root', target: 'body' },
  { id: 'e-root-mind', source: 'root', target: 'mind' },
  { id: 'e-body-train', source: 'body', target: 'train' },
  { id: 'e-mind-read', source: 'mind', target: 'read' },
  { id: 'e-mind-deep', source: 'mind', target: 'deep' },
]

const features: FeatureItem[] = [
  { icon: Bot, title: 'AI-агент', description: 'Разложит цель на этапы и задачи за секунды. Спроси — получишь план.' },
  { icon: BarChart3, title: 'Аналитика', description: 'Пики активности, тепловые карты, баланс сфер и топ привычек.' },
  { icon: Timer, title: 'Фокус', description: 'Помодоро, Deep Work, кастомные режимы и трекинг сессий.' },
  { icon: Flame, title: 'Привычки', description: 'Стрики, ранги, уровни, ежедневные чекины и геймификация.' },
  { icon: Users, title: 'Live-планирование', description: 'Общий доступ к доскам с друзьями. Редактирование в реальном времени.' },
  { icon: FileImage, title: 'Экспорт в PNG', description: 'Вся доска в высоком разрешении — для презентации или архива.' },
]

const presets = [199, 499, 999] as const
const selectedPreset = ref < number > (499)
const customAmount = ref < string > ('')
const donating = ref < boolean > (false)

const activeAmount = computed < number > (() => {
  const parsed = Number.parseInt(customAmount.value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : selectedPreset.value
})

function selectPreset(value: number): void {
  selectedPreset.value = value
  customAmount.value = ''
}

function iconFor(kind: NodeKind): Component {
  if (kind === 'root') {
    return Target
  }

  if (kind === 'branch') {
    return GitBranch
  }

  return Layers3
}

async function submitDonation(): Promise<void> {
  if (donating.value) {
    return
  }

  donating.value = true

  try {
    await router.push({ path: '/donate', query: { amount: String(activeAmount.value) } })
  } finally {
    donating.value = false
  }
}
</script>

<template>
  <main class="onboarding">
    <header class="onboarding__header">
      <NuxtLink to="/" class="brand">
        <span class="brand__mark">
          <Sparkles :size="16" />
        </span>
        <span class="brand__name">Core of Life</span>
      </NuxtLink>

      <nav class="onboarding__nav" aria-label="Основная навигация">
        <a href="#steps">Как это работает</a>
        <a href="#features">Возможности</a>
        <a href="#donate">Поддержать</a>
      </nav>

      <div class="onboarding__cta">
        <NuxtLink to="/login" class="link-quiet">Войти</NuxtLink>
        <NuxtLink to="/signup" class="btn btn--primary btn--sm">
          Начать
          <ArrowRight :size="16" />
        </NuxtLink>
      </div>
    </header>

    <section class="hero">
      <span class="hero__glow hero__glow--a" aria-hidden="true" />
      <span class="hero__glow hero__glow--b" aria-hidden="true" />
      <div class="hero__grid" aria-hidden="true" />

      <div class="hero__inner">
        <span v-motion class="hero__badge" :initial="{ opacity: 0, y: 14 }"
          :enter="{ opacity: 1, y: 0, transition: { duration: 500 } }">
          <Zap :size="14" />
          Онбординг за 3 минуты
        </span>

        <h1 v-motion class="hero__title" :initial="{ opacity: 0, y: 22 }"
          :enter="{ opacity: 1, y: 0, transition: { duration: 600, delay: 80 } }">
          Них*я не понял?
          <span class="hero__title-accent">Но очень интересно</span>
        </h1>

        <p v-motion class="hero__subtitle" :initial="{ opacity: 0, y: 22 }"
          :enter="{ opacity: 1, y: 0, transition: { duration: 600, delay: 160 } }">
          Три шага — и ты понимаешь, как работает COF Board. Графы, ветки, этапы,
          задачи и фокус. Без туториалов на 40 минут.
        </p>

        <div v-motion class="hero__actions" :initial="{ opacity: 0, y: 22 }"
          :enter="{ opacity: 1, y: 0, transition: { duration: 600, delay: 240 } }">
          <NuxtLink to="/demo" class="btn btn--primary">
            Попробовать демо
            <ArrowRight :size="18" />
          </NuxtLink>
          <NuxtLink to="/signup" class="btn btn--ghost">Начать планировать</NuxtLink>
        </div>

        <ul v-motion class="hero__meta" :initial="{ opacity: 0 }"
          :enter="{ opacity: 1, transition: { duration: 600, delay: 360 } }">
          <li>
            <Check :size="14" /> Без карты
          </li>
          <li>
            <Check :size="14" /> Демо без регистрации
          </li>
          <li>
            <Check :size="14" /> Работает в браузере
          </li>
        </ul>
      </div>
    </section>

    <section class="showcase">
      <header class="section-head section-head--center">
        <span class="section-head__eyebrow">
          <Target :size="14" /> Суть
        </span>
        <h2 class="section-head__title">Дерево целей в реальном времени</h2>
        <p class="section-head__lead">
          Задачи привязываются к этапам. Этапы передают прогресс в ветку. Ветка
          собирает всё в единую картину.
        </p>
      </header>

      <div class="showcase__stage">
        <div class="showcase__laptop">
          <device-mockup device="laptop">
            <div class="showcase__flow">
              <VueFlow :nodes="demoNodes" :edges="demoEdges" :default-viewport="{ x: 0, y: 0, zoom: 0.9 }"
                :min-zoom="0.4" :max-zoom="1.6" :nodes-draggable="false" :nodes-connectable="false"
                :elements-selectable="false" :pan-on-drag="true" :zoom-on-scroll="false" fit-view-on-init>
                <Background :gap="24" :size="1" pattern-color="rgba(255,255,255,0.06)" />

                <template #node-cof="{ data }">
                  <div class="flow-node" :class="`flow-node--${data.kind}`">
                    <Handle type="target" :position="Position.Left" class="flow-node__handle" />
                    <div class="flow-node__head">
                      <component :is="iconFor(data.kind)" :size="14" />
                      <span>{{ data.label }}</span>
                    </div>
                    <div class="flow-node__count">{{ data.count }}</div>
                    <Handle type="source" :position="Position.Right" class="flow-node__handle" />
                  </div>
                </template>
              </VueFlow>
            </div>
          </device-mockup>
        </div>

        <div class="showcase__phone">
          <device-mockup device="phone">
            <div class="phone-widget">
              <div class="phone-widget__head">
                <span>Прогресс</span>
                <strong>78%</strong>
              </div>
              <div class="phone-widget__ring">
                <span class="phone-widget__ring-value">78</span>
              </div>
              <div class="phone-widget__stats">
                <div>
                  <strong>12</strong>
                  <span>дней</span>
                </div>
                <div>
                  <strong>24</strong>
                  <span>серия</span>
                </div>
              </div>
            </div>
          </device-mockup>
        </div>
      </div>
    </section>

    <section id="steps" class="steps">
      <header class="section-head">
        <span class="section-head__eyebrow">
          <GitBranch :size="14" /> Онбординг
        </span>
        <h2 class="section-head__title">Три шага до первой доски</h2>
        <p class="section-head__lead">
          Мы специально сделали вход максимально коротким. Минимум кликов — максимум
          понимания.
        </p>
      </header>

      <div class="steps__list">
        <article v-for="(step, index) in steps" :key="step.number" v-motion class="step"
          :initial="{ opacity: 0, y: 32 }"
          :visible-once="{ opacity: 1, y: 0, transition: { duration: 600, delay: index * 100 } }">
          <div class="step__number" aria-hidden="true">{{ step.number }}</div>
          <div class="step__content">
            <span class="step__label">Шаг</span>
            <h3 class="step__title">{{ step.title }}</h3>
            <p class="step__subtitle">{{ step.subtitle }}</p>
            <ul class="step__bullets">
              <li v-for="bullet in step.bullets" :key="bullet">
                <Check :size="14" />
                <span>{{ bullet }}</span>
              </li>
            </ul>
          </div>
        </article>
      </div>
    </section>

    <section id="features" class="features">
      <header class="section-head">
        <span class="section-head__eyebrow">
          <Sparkles :size="14" /> Возможности
        </span>
        <h2 class="section-head__title">Всё, что нужно — в одном окне</h2>
        <p class="section-head__lead">
          Мы собрали планирование, аналитику, фокус и работу в команде в единое
          пространство.
        </p>
      </header>

      <div class="features__grid">
        <article v-for="(feature, index) in features" :key="feature.title" v-motion class="feature"
          :initial="{ opacity: 0, y: 24 }"
          :visible-once="{ opacity: 1, y: 0, transition: { duration: 500, delay: index * 80 } }">
          <span class="feature__icon">
            <component :is="feature.icon" :size="18" />
          </span>
          <h3 class="feature__title">{{ feature.title }}</h3>
          <p class="feature__description">{{ feature.description }}</p>
        </article>
      </div>

      <div class="features__strip">
        <div class="strip-item">
          <TrendingUp :size="16" />
          <span>Уровни и ранги</span>
        </div>
        <div class="strip-item">
          <Flame :size="16" />
          <span>Стрики привычек</span>
        </div>
        <div class="strip-item">
          <Clock :size="16" />
          <span>Трекинг времени</span>
        </div>
        <div class="strip-item">
          <Share2 :size="16" />
          <span>Общие доски</span>
        </div>
      </div>
    </section>

    <section id="donate" class="donate">
      <div class="donate__inner">
        <div class="donate__copy">
          <span class="section-head__eyebrow">
            <Heart :size="14" /> Поддержать проект
          </span>
          <h2 class="donate__title">Помоги COF стать лучше</h2>
          <p class="donate__lead">
            Проект делается небольшой командой без внешних инвестиций. Любая сумма
            идёт на серверы, разработку и новые фичи. Спасибо.
          </p>
          <ul class="donate__perks">
            <li>
              <Check :size="14" /> Ранний доступ к новым функциям
            </li>
            <li>
              <Check :size="14" /> Бейдж «Поддержал» в профиле
            </li>
            <li>
              <Check :size="14" /> Pro-период в подарок
            </li>
          </ul>
        </div>

        <form class="donate__form" @submit.prevent="submitDonation">
          <div class="donate__presets" role="group" aria-label="Сумма доната">
            <button v-for="preset in presets" :key="preset" type="button" class="preset"
              :class="{ 'is-active': selectedPreset === preset && !customAmount }" @click="selectPreset(preset)">
              {{ preset }} ₽
            </button>
          </div>

          <label class="donate__field">
            <span>Своя сумма, ₽</span>
            <input v-model="customAmount" type="number" min="1" inputmode="numeric" placeholder="Например, 1500" />
          </label>

          <div class="donate__summary">
            <span>Итого</span>
            <strong>{{ activeAmount }} ₽</strong>
          </div>

          <button type="submit" class="btn btn--primary btn--block" :disabled="donating">
            <Heart :size="16" />
            <span>{{ donating ? 'Переходим…' : 'Поддержать' }}</span>
          </button>
          <p class="donate__note">Оплата через Robokassa. Безопасно и без комиссии для тебя.</p>
        </form>
      </div>
    </section>

    <section class="finale">
      <div class="finale__inner">
        <h2 class="finale__title">Готов начать?</h2>
        <p class="finale__lead">
          Создай первую ветку. Разложи на этапы. Поставь фокус. Остальное — за тобой.
        </p>
        <div class="finale__actions">
          <NuxtLink to="/signup" class="btn btn--primary">
            Создать аккаунт
            <ArrowRight :size="18" />
          </NuxtLink>
          <NuxtLink to="/demo" class="btn btn--ghost">Открыть демо</NuxtLink>
        </div>
      </div>
    </section>

    <footer class="onboarding__footer">
      <div class="onboarding__footer-inner">
        <div class="footer__brand">
          <span class="brand__mark">
            <Sparkles :size="14" />
          </span>
          <span>Core of Life</span>
        </div>
        <nav class="footer__nav" aria-label="Подвал">
          <NuxtLink to="/terms">Условия</NuxtLink>
          <NuxtLink to="/privacy">Приватность</NuxtLink>
          <a href="https://cof-board.com" target="_blank" rel="noopener">cof-board.com</a>
        </nav>
        <span class="footer__copy">© {{ new Date().getFullYear() }} COF</span>
      </div>
    </footer>
  </main>
</template>

<style scoped lang="scss">
.onboarding {
  position: relative;
  width: 100%;
  min-height: 100dvh;
  background: var(--color-bg);
  color: var(--color-text-primary);
  overflow-x: clip;
}

.onboarding__header {
  position: sticky;
  top: var(--space-4);
  z-index: var(--z-sticky);
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: var(--space-6);
  max-width: 1280px;
  margin: var(--space-4) auto 0;
  padding: var(--space-3) var(--space-5);
  border-radius: var(--radius-full);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 72%, transparent);
  backdrop-filter: blur(24px) saturate(1.5);
  -webkit-backdrop-filter: blur(24px) saturate(1.5);
  box-shadow: var(--shadow-sm);

  @include mobile {
    grid-template-columns: auto auto;
    top: var(--space-2);
    margin: var(--space-2) var(--space-3) 0;
  }
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-weight: var(--weight-semibold);
  font-size: var(--text-sm);
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
}

.brand__mark {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--border-radius-sm);
  background: linear-gradient(180deg, #f5f5f5, #bdbdbd);
  color: #121212;
}

.onboarding__nav {
  display: flex;
  justify-content: center;
  gap: var(--space-5);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);

  a {
    transition: color var(--transition-standard);

    &:hover,
    &:focus-visible {
      outline: none;
      color: var(--color-text-primary);
    }
  }

  @include mobile {
    display: none;
  }
}

.onboarding__cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
}

.link-quiet {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  transition: color var(--transition-standard);

  &:hover,
  &:focus-visible {
    outline: none;
    color: var(--color-text-primary);
  }

  @include mobile {
    display: none;
  }
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-5);
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.01em;
  cursor: pointer;
  transition:
    transform var(--transition-standard),
    background var(--transition-standard),
    border-color var(--transition-standard),
    box-shadow var(--transition-standard),
    color var(--transition-standard);

  svg {
    transition: transform var(--transition-standard);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.btn--sm {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-4);
  font-size: var(--text-xs);
}

.btn--block {
  width: 100%;
}

.btn--primary {
  border: 1px solid transparent;
  background: linear-gradient(180deg, #f5f5f5 0%, #cfcfcf 100%);
  color: #121212;
  box-shadow: 0 10px 30px -12px rgba(245, 245, 245, 0.5);

  @media (hover: hover) and (pointer: fine) {

    &:hover:not(:disabled),
    &:focus-visible:not(:disabled) {
      outline: none;
      transform: translateY(-2px);
      box-shadow: 0 18px 40px -14px rgba(245, 245, 245, 0.55);
    }

    &:hover svg,
    &:focus-visible svg {
      transform: translateX(3px);
    }
  }
}

.btn--ghost {
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 65%, transparent);
  color: var(--color-text-primary);
  backdrop-filter: blur(16px) saturate(1.4);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);

  @media (hover: hover) and (pointer: fine) {

    &:hover,
    &:focus-visible {
      outline: none;
      border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
      background: color-mix(in srgb, var(--color-surface-2) 78%, transparent);
      transform: translateY(-2px);
    }
  }
}

.hero {
  position: relative;
  display: flex;
  justify-content: center;
  padding: calc(var(--space-16) + var(--space-6)) var(--space-6) var(--space-16);
  overflow: hidden;
  isolation: isolate;

  @include mobile {
    padding: var(--space-12) var(--space-4) var(--space-10);
  }
}

.hero__glow {
  position: absolute;
  width: 640px;
  height: 640px;
  border-radius: 50%;
  filter: blur(140px);
  opacity: 0.45;
  pointer-events: none;
  z-index: -1;
}

.hero__glow--a {
  top: -22%;
  left: -12%;
  background: radial-gradient(circle, rgba(214, 214, 214, 0.35), transparent 70%);
}

.hero__glow--b {
  bottom: -30%;
  right: -14%;
  background: radial-gradient(circle, rgba(201, 176, 106, 0.32), transparent 70%);
}

.hero__grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse at center, #000 25%, transparent 75%);
  -webkit-mask-image: radial-gradient(ellipse at center, #000 25%, transparent 75%);
  pointer-events: none;
  z-index: -1;
}

.hero__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-6);
  max-width: 820px;
  text-align: center;
}

.hero__badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-1) 60%, transparent);
  backdrop-filter: blur(20px) saturate(1.4);
  -webkit-backdrop-filter: blur(20px) saturate(1.4);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);

  svg {
    color: var(--gold);
  }
}

.hero__title {
  margin: 0;
  font-size: var(--heading-hero);
  font-weight: var(--weight-semibold);
  line-height: 1.02;
  letter-spacing: -0.035em;
  color: var(--color-text-primary);
}

.hero__title-accent {
  display: block;
  background: linear-gradient(120deg, #f4f4f4 0%, #b7b7b7 45%, #c9b06a 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero__subtitle {
  margin: 0;
  max-width: 620px;
  color: var(--color-text-secondary);
  font-size: var(--text-lg);
  line-height: var(--leading-relaxed);

  @include mobile {
    font-size: var(--text-md);
  }
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.hero__meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3) var(--space-6);
  margin: var(--space-4) 0 0;
  padding: 0;
  list-style: none;
  color: var(--color-text-muted);
  font-size: var(--text-xs);

  li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);

    svg {
      color: var(--color-success);
    }
  }
}

.section-head {
  display: grid;
  gap: var(--space-3);
  max-width: 720px;
  margin: 0 auto var(--space-10);
  text-align: left;

  &--center {
    text-align: center;
    justify-items: center;
  }
}

.section-head__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  width: max-content;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-full);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 60%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.06em;
  text-transform: uppercase;

  svg {
    color: var(--color-accent);
  }
}

.section-head__title {
  margin: 0;
  font-size: var(--heading-display);
  font-weight: var(--weight-semibold);
  line-height: var(--heading-display-leading);
  letter-spacing: var(--heading-display-tracking);
  color: var(--color-text-primary);
}

.section-head__lead {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
}

.showcase {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-16) var(--space-6);

  @include mobile {
    padding: var(--space-12) var(--space-4);
  }
}

.showcase__stage {
  position: relative;
  display: grid;
  place-items: center;
  padding: var(--space-10) var(--space-6) var(--space-16);
  border-radius: var(--border-radius-lg);
  border: var(--ui-border);
  background:
    radial-gradient(circle at 30% 10%, rgba(201, 176, 106, 0.08), transparent 55%),
    color-mix(in srgb, var(--color-surface-1) 78%, transparent);
  overflow: hidden;

  @include mobile {
    padding: var(--space-6) var(--space-3) var(--space-10);
  }
}

.showcase__laptop {
  width: 100%;
  max-width: 820px;
}

.showcase__phone {
  position: absolute;
  right: 6%;
  bottom: -8%;
  width: 180px;
  z-index: 2;
  animation: float-phone 6s ease-in-out infinite;

  @include mobile {
    right: 4%;
    bottom: -6%;
    width: 130px;
  }
}

.showcase__flow {
  position: relative;
  width: 100%;
  height: 100%;
  background:
    radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.03), transparent 60%),
    #0e0e13;
}

:deep(.vue-flow__edge-path) {
  stroke: color-mix(in srgb, var(--color-accent) 55%, transparent);
  stroke-width: 1.5;
}

:deep(.vue-flow__handle) {
  width: 8px;
  height: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

:deep(.vue-flow__pane) {
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

.flow-node {
  display: grid;
  gap: var(--space-2);
  min-width: 170px;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--border-radius-md);
  border: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-surface-1) 96%, transparent);
  color: var(--color-text-primary);
  box-shadow: var(--shadow-sm);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.flow-node--root {
  border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
}

.flow-node--branch {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--gold) 55%, transparent);
}

.flow-node--task {
  border-color: color-mix(in srgb, var(--color-success) 40%, transparent);
}

.flow-node__head {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.01em;

  svg {
    color: var(--color-accent);
  }
}

.flow-node--branch .flow-node__head svg {
  color: var(--gold);
}

.flow-node--task .flow-node__head svg {
  color: var(--color-success);
}

.flow-node__count {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  letter-spacing: 0.02em;
}

.phone-widget {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  padding: var(--space-8) var(--space-3) var(--space-4);
  background: radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--color-surface-2) 90%, transparent), var(--color-bg) 70%);
}

.phone-widget__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }
}

.phone-widget__ring {
  position: relative;
  display: grid;
  place-items: center;
  align-self: center;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  background: conic-gradient(#eaeaea 0% 78%,
      color-mix(in srgb, var(--color-surface-2) 92%, transparent) 78% 100%);

  &::after {
    content: '';
    position: absolute;
    inset: 9px;
    border-radius: 50%;
    background: var(--color-bg);
  }
}

.phone-widget__ring-value {
  position: relative;
  z-index: 1;
  color: var(--color-text-primary);
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.02em;
}

.phone-widget__stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
  margin-top: auto;

  >div {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: var(--space-2);
    border-radius: var(--border-radius-sm);
    background: color-mix(in srgb, var(--color-surface-1) 80%, transparent);
    border: var(--ui-border);

    strong {
      color: var(--color-text-primary);
      font-size: var(--text-sm);
      font-weight: var(--weight-semibold);
    }

    span {
      color: var(--color-text-muted);
      font-size: var(--text-2xs);
      letter-spacing: 0.04em;
    }
  }
}

@keyframes float-phone {

  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(-12px);
  }
}

.steps {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-16) var(--space-6);

  @include mobile {
    padding: var(--space-12) var(--space-4);
  }
}

.steps__list {
  display: grid;
  gap: var(--space-4);
}

.step {
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: var(--space-8);
  align-items: flex-start;
  padding: var(--space-8);
  border-radius: var(--border-radius-lg);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 82%, transparent);
  transition: border-color var(--transition-standard), transform var(--transition-standard);

  @include mobile {
    grid-template-columns: 1fr;
    gap: var(--space-4);
    padding: var(--space-6);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
      transform: translateY(-2px);
    }
  }
}

.step__number {
  font-size: clamp(4rem, 8vw, 7rem);
  font-weight: var(--weight-bold);
  line-height: 0.85;
  letter-spacing: -0.05em;
  background: linear-gradient(180deg, #f5f5f5 0%, #8a8a8a 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;

  @include mobile {
    font-size: 4rem;
  }
}

.step__content {
  display: grid;
  gap: var(--space-3);
}

.step__label {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.step__title {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.02em;
  color: var(--color-text-primary);
}

.step__subtitle {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
}

.step__bullets {
  display: grid;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);

    svg {
      flex-shrink: 0;
      color: var(--color-success);
    }
  }
}

.features {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-16) var(--space-6);

  @include mobile {
    padding: var(--space-12) var(--space-4);
  }
}

.features__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);

  @include tablet {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @include mobile {
    grid-template-columns: 1fr;
  }
}

.feature {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-6);
  border-radius: var(--border-radius-md);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 82%, transparent);
  transition: border-color var(--transition-standard), transform var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
      transform: translateY(-2px);
    }
  }
}

.feature__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--border-radius-sm);
  background: color-mix(in srgb, var(--color-surface-2) 90%, transparent);
  border: var(--ui-border);
  color: var(--color-accent);
}

.feature__title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
}

.feature__description {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.features__strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-8);

  @include mobile {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.strip-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-full);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 60%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);

  svg {
    color: var(--color-accent);
  }
}

.donate {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-16) var(--space-6);

  @include mobile {
    padding: var(--space-12) var(--space-4);
  }
}

.donate__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-10);
  padding: var(--space-10);
  border-radius: var(--border-radius-lg);
  border: var(--ui-border);
  background:
    radial-gradient(circle at 0% 0%, rgba(201, 176, 106, 0.12), transparent 55%),
    color-mix(in srgb, var(--color-surface-1) 88%, transparent);

  @include mobile {
    grid-template-columns: 1fr;
    gap: var(--space-6);
    padding: var(--space-6);
  }
}

.donate__copy {
  display: grid;
  gap: var(--space-4);
  align-content: start;
}

.donate__title {
  margin: 0;
  font-size: var(--heading-display);
  font-weight: var(--weight-semibold);
  line-height: var(--heading-display-leading);
  letter-spacing: var(--heading-display-tracking);
  color: var(--color-text-primary);
}

.donate__lead {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
}

.donate__perks {
  display: grid;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;

  li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);

    svg {
      color: var(--color-success);
    }
  }
}

.donate__form {
  display: grid;
  gap: var(--space-4);
  align-content: start;
  padding: var(--space-6);
  border-radius: var(--border-radius-md);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-2) 70%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.donate__presets {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
}

.preset {
  padding: var(--space-3);
  border-radius: var(--border-radius-sm);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 70%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  transition: border-color var(--transition-standard), background var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {

    &:hover,
    &:focus-visible {
      outline: none;
      border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
    }
  }

  &.is-active {
    border-color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }
}

.donate__field {
  display: grid;
  gap: var(--space-2);

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  input {
    min-height: var(--control-height-md);
    padding: 0 var(--space-4);
    border-radius: var(--border-radius-sm);
    border: var(--ui-border);
    background: color-mix(in srgb, var(--color-surface-1) 80%, transparent);
    color: var(--color-text-primary);
    font-size: var(--text-md);
    transition: border-color var(--transition-standard);

    &::placeholder {
      color: var(--color-text-muted);
    }

    &:focus {
      border-color: color-mix(in srgb, var(--color-accent) 55%, transparent);
    }
  }
}

.donate__summary {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: var(--space-3) 0;
  border-top: var(--ui-border);
  border-bottom: var(--ui-border);

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-xl);
    font-weight: var(--weight-semibold);
    letter-spacing: -0.02em;
  }
}

.donate__note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-relaxed);
  text-align: center;
}

.finale {
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-16) var(--space-6);

  @include mobile {
    padding: var(--space-12) var(--space-4);
  }
}

.finale__inner {
  display: grid;
  gap: var(--space-4);
  justify-items: center;
  text-align: center;
  padding: var(--space-16) var(--space-8);
  border-radius: var(--border-radius-lg);
  border: var(--ui-border);
  background:
    radial-gradient(circle at 50% 0%, rgba(201, 176, 106, 0.15), transparent 60%),
    color-mix(in srgb, var(--color-surface-1) 86%, transparent);
}

.finale__title {
  margin: 0;
  font-size: var(--heading-display);
  font-weight: var(--weight-semibold);
  line-height: var(--heading-display-leading);
  letter-spacing: var(--heading-display-tracking);
  color: var(--color-text-primary);
}

.finale__lead {
  margin: 0;
  max-width: 520px;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
}

.finale__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.onboarding__footer {
  border-top: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 55%, transparent);
}

.onboarding__footer-inner {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: var(--space-6);
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-6);

  @include mobile {
    grid-template-columns: 1fr;
    justify-items: center;
    text-align: center;
    gap: var(--space-4);
  }
}

.footer__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.footer__nav {
  display: flex;
  justify-content: center;
  gap: var(--space-5);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);

  a {
    transition: color var(--transition-standard);

    &:hover,
    &:focus-visible {
      outline: none;
      color: var(--color-text-primary);
    }
  }
}

.footer__copy {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

html.no-animations .showcase__phone {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {

  .btn,
  .feature,
  .step {
    transition: none;
  }

  .showcase__phone {
    animation: none;
  }
}
</style>
