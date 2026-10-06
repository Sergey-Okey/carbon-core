<template>
  <div class="onboarding" lang="ru">
    <a href="#hero" class="skip-link">Перейти к содержимому</a>

    <!-- ─── Chrome: минимальный, разнесён по углам ─────────────── -->
    <div class="chrome chrome--top">
      <span class="brand">COF</span>
      <AppBadge size="sm" class="brand-badge">beta</AppBadge>
    </div>

    <button type="button" class="chrome chrome--skip" @click="finishOnboarding">
      Пропустить
      <ChevronRight :size="14" aria-hidden="true" />
    </button>

    <div class="chrome chrome--counter" aria-live="polite" aria-atomic="true">
      <span class="counter-current">{{ String(sceneIndex + 1).padStart(2, '0') }}</span>
      <span class="counter-sep" aria-hidden="true">—</span>
      <span class="counter-total">{{ String(sceneNames.length).padStart(2, '0') }}</span>
      <span class="counter-name">{{ sceneNames[sceneIndex] }}</span>
    </div>

    <!-- Вертикальный прогресс по правому краю -->
    <div class="progress-rail" role="progressbar" aria-valuemin="0" aria-valuemax="100"
      :aria-valuenow="Math.round(progressPercent)" aria-label="Прогресс онбординга">
      <MotionDiv class="progress-thumb" :style="{ scaleY: smoothProgress }" />
    </div>

    <main class="scroll-container" ref="scrollContainer">
      <!-- ─── 01 Hero — full-bleed type + ambient board ────────── -->
      <section id="hero" class="scene scene--hero" aria-labelledby="hero-title">
        <div class="hero-board" aria-hidden="true" ref="boardHeroRef">
          <svg viewBox="0 0 1200 700" fill="none" preserveAspectRatio="xMidYMid slice">
            <g class="board-edges">
              <path d="M200 200 C 400 200, 500 350, 600 350" />
              <path d="M200 500 C 400 500, 500 350, 600 350" />
              <path d="M600 350 C 700 350, 800 200, 1000 200" />
              <path d="M600 350 C 700 350, 800 500, 1000 500" />
              <path d="M1000 200 C 1100 200, 1150 280, 1180 350" />
              <path d="M1000 500 C 1100 500, 1150 420, 1180 350" />
            </g>
            <g class="board-nodes">
              <circle cx="200" cy="200" r="6" />
              <circle cx="200" cy="500" r="6" />
              <circle cx="600" cy="350" r="16" class="node--active" />
              <circle cx="1000" cy="200" r="6" />
              <circle cx="1000" cy="500" r="6" />
            </g>
          </svg>
        </div>

        <div class="hero-content">
          <p class="kicker">Введение</p>
          <h1 id="hero-title" class="mega">
            <span class="reveal">
              <MotionSpan class="reveal-inner" :initial="{ y: '110%' }" :animate="{ y: '0%' }"
                :transition="{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.15 }">Сфокусируйтесь</MotionSpan>
            </span>
            <span class="reveal">
              <MotionSpan class="reveal-inner" :initial="{ y: '110%' }" :animate="{ y: '0%' }"
                :transition="{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.28 }">на важном</MotionSpan>
            </span>
          </h1>

          <MotionP class="hero-lede" :initial="{ opacity: 0, y: 20 }" :animate="{ opacity: 1, y: 0 }"
            :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.7 }">
            COF — минималистичная система для тех, кто хочет управлять
            задачами, привычками и видеть прогресс без лишнего шума.
          </MotionP>

          <MotionDiv class="hero-cta" :initial="{ opacity: 0, y: 16 }" :animate="{ opacity: 1, y: 0 }"
            :transition="{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.85 }">
            <button type="button" class="cta" @click="scrollToNextStep">
              Подробнее
              <ChevronRight :size="16" aria-hidden="true" />
            </button>
            <span class="hero-hint">или листайте дальше, чтобы узнать принципы</span>
          </MotionDiv>
        </div>

        <div class="scroll-hint" aria-hidden="true">
          <span>Scroll</span>
          <span class="scroll-hint-line" />
        </div>
      </section>

      <!-- ─── 02 Философия — билборд из трёх ──────────────────── -->
      <section id="philosophy" class="scene scene--philosophy" aria-labelledby="philosophy-title">
        <div class="philosophy-head">
          <p class="kicker">Философия</p>
          <h2 id="philosophy-title" class="scene-title" v-gsap.entrance.fade-up="{ delay: 0.05 }">
            Три — число осознанности
          </h2>
          <MotionP class="scene-lede" :initial="{ opacity: 0, y: 16 }" :whileInView="{ opacity: 1, y: 0 }"
            :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.15 }">
            Длинные списки создают иллюзию занятости. Правило трёх на каждый
            горизонт освобождает внимание и направляет энергию туда, где она
            действительно нужна.
          </MotionP>
        </div>

        <MotionGroup as="ul" class="billboard" :initial="{ opacity: 0 }" :whileInView="{ opacity: 1 }"
          :inViewOptions="{ once: true }" :transition="{ staggerChildren: 0.09, delayChildren: 0.2 }">
          <MotionLi v-for="(rule, i) in rules" :key="i" class="billboard-cell" :variants="{
            hidden: { opacity: 0, y: 40 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] } },
          }">
            <span class="billboard-number">{{ rule.number }}</span>
            <span class="billboard-label">{{ rule.label }}</span>
          </MotionLi>
        </MotionGroup>
      </section>

      <!-- ─── 03 Прогресс — full-bleed граф ──────────────────── -->
      <section id="progress" class="scene scene--progress" aria-labelledby="progress-title">
        <div class="progress-graph" aria-hidden="true" ref="boardStageRef">
          <svg viewBox="0 0 1600 500" fill="none" preserveAspectRatio="xMidYMid meet">
            <g class="board-edges">
              <path d="M100 250 C 300 250, 400 120, 600 120" />
              <path d="M100 250 C 300 250, 400 380, 600 380" />
              <path d="M600 120 C 800 120, 900 250, 1100 250" />
              <path d="M600 380 C 800 380, 900 250, 1100 250" />
              <path d="M1100 250 C 1300 250, 1400 120, 1500 120" />
              <path d="M1100 250 C 1300 250, 1400 380, 1500 380" />
            </g>
            <g class="board-nodes">
              <circle cx="100" cy="250" r="8" />
              <circle cx="600" cy="120" r="8" />
              <circle cx="600" cy="380" r="8" />
              <circle cx="1100" cy="250" r="20" class="node--active" />
              <circle cx="1500" cy="120" r="8" />
              <circle cx="1500" cy="380" r="8" />
            </g>
          </svg>
        </div>

        <div class="progress-copy">
          <p class="kicker">Прогресс</p>
          <h2 id="progress-title" class="scene-title scene-title--xl" v-gsap.entrance.fade-up="{ delay: 0.05 }">
            Видеть путь
          </h2>
          <MotionP class="scene-lede" :initial="{ opacity: 0, y: 16 }" :whileInView="{ opacity: 1, y: 0 }"
            :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.15 }">
            Интерактивная доска позволяет строить маршрут развития: добавляйте
            этапы, связывайте их, отмечайте пройденное. Вы всегда знаете, куда
            движетесь и что уже позади.
          </MotionP>

          <MotionGroup as="ul" class="progress-features" :initial="{ opacity: 0 }" :whileInView="{ opacity: 1 }"
            :inViewOptions="{ once: true }" :transition="{ staggerChildren: 0.1, delayChildren: 0.3 }">
            <MotionLi class="progress-feature" :variants="fadeUpVariant">
              <GitBranch :size="16" aria-hidden="true" /><span>Связывайте этапы</span>
            </MotionLi>
            <MotionLi class="progress-feature" :variants="fadeUpVariant">
              <Target :size="16" aria-hidden="true" /><span>Отмечайте пройденное</span>
            </MotionLi>
            <MotionLi class="progress-feature" :variants="fadeUpVariant">
              <Move :size="16" aria-hidden="true" /><span>Меняйте траекторию</span>
            </MotionLi>
          </MotionGroup>
        </div>
      </section>

      <!-- ─── 04 Инструменты — changelog-style ───────────────── -->
      <section id="tools" class="scene scene--tools" aria-labelledby="tools-title">
        <div class="tools-head">
          <p class="kicker">Инструменты</p>
          <h2 id="tools-title" class="scene-title scene-title--xl" v-gsap.entrance.fade-up="{ delay: 0.05 }">
            Всё, что нужно
          </h2>
        </div>

        <MotionGroup as="ul" class="changelog" :initial="{ opacity: 0 }" :whileInView="{ opacity: 1 }"
          :inViewOptions="{ once: true }" :transition="{ staggerChildren: 0.1, delayChildren: 0.2 }">
          <MotionLi v-for="(tool, i) in tools" :key="i" class="changelog-row" :variants="fadeUpVariant">
            <span class="changelog-index">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="changelog-name">{{ tool.name }}</span>
            <span class="changelog-desc">{{ tool.desc }}</span>
            <span class="changelog-icon" aria-hidden="true">
              <component :is="tool.icon" :size="20" />
            </span>
          </MotionLi>
        </MotionGroup>

        <section class="data-block" aria-labelledby="data-title">
          <p class="kicker">Данные</p>
          <h3 id="data-title" class="data-title" v-gsap.entrance.fade-up="{ delay: 0.05 }">
            Только ваши
          </h3>
          <MotionP class="scene-lede scene-lede--narrow" :initial="{ opacity: 0, y: 16 }"
            :whileInView="{ opacity: 1, y: 0 }" :inViewOptions="{ once: true }"
            :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.1 }">
            Облачный аккаунт синхронизирует данные между устройствами, а
            экспорт, импорт и локальные резервные копии оставляют контроль у вас.
          </MotionP>

          <MotionGroup as="ul" class="data-chips" :initial="{ opacity: 0 }" :whileInView="{ opacity: 1 }"
            :inViewOptions="{ once: true }" :transition="{ staggerChildren: 0.08, delayChildren: 0.2 }">
            <MotionLi class="data-chip" :variants="fadeUpVariant">
              <Shield :size="14" aria-hidden="true" /><span>Синхронизация</span>
            </MotionLi>
            <MotionLi class="data-chip" :variants="fadeUpVariant">
              <Download :size="14" aria-hidden="true" /><span>Экспорт</span>
            </MotionLi>
            <MotionLi class="data-chip" :variants="fadeUpVariant">
              <Upload :size="14" aria-hidden="true" /><span>Импорт</span>
            </MotionLi>
          </MotionGroup>
        </section>
      </section>

      <!-- ─── 05 О проекте — типографика ─────────────────────── -->
      <section id="about" class="scene scene--about" aria-labelledby="about-title">
        <div class="about-grid">
          <div class="about-meta">
            <p class="kicker">О проекте</p>
          </div>
          <div class="about-body">
            <h2 id="about-title" class="scene-title scene-title--xl" v-gsap.entrance.fade-up="{ delay: 0.05 }">
              Независимая разработка
            </h2>
            <MotionP class="about-lede" :initial="{ opacity: 0, y: 20 }" :whileInView="{ opacity: 1, y: 0 }"
              :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.15 }">
              COF создаётся одним разработчиком как персональный инструмент для
              осознанного управления задачами. Проект находится в активной
              бета‑стадии — возможны мелкие недочёты, но каждая деталь
              дорабатывается.
            </MotionP>
            <MotionP class="about-lede" :initial="{ opacity: 0, y: 20 }" :whileInView="{ opacity: 1, y: 0 }"
              :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.25 }">
              Поддержите разработку — любая сумма помогает быстрее выпускать
              новые возможности.
            </MotionP>

            <MotionDiv class="about-donation" :initial="{ opacity: 0, y: 20 }" :whileInView="{ opacity: 1, y: 0 }"
              :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.35 }">
              <button type="button" class="donation-toggle" :class="{ 'is-open': showDonation }"
                :aria-expanded="showDonation" aria-controls="donation-panel" @click="showDonation = !showDonation">
                <Heart :size="16" aria-hidden="true" />
                <span>Поддержать проект</span>
                <ChevronRight :size="14" class="donation-chevron" aria-hidden="true" />
              </button>

              <Transition name="donation">
                <div v-if="showDonation" id="donation-panel" class="donation-panel">
                  <div class="wallet">
                    <span class="tag">TRC-20 (USDT)</span>
                    <code class="wallet-code" @click="copyWallet">{{ walletAddress }}</code>
                    <span class="meta">Нажмите на адрес, чтобы скопировать</span>
                  </div>
                  <div class="cloudtips">
                    <div class="cloudtips-head">
                      <span class="tag">CloudTips</span>
                      <span class="meta">Быстрый перевод</span>
                    </div>
                    <p class="meta">Поддержать разработку банковской картой или через СБП.</p>
                    <a class="cloudtips-link" href="https://pay.cloudtips.ru/p/f36fd8ac" target="_blank"
                      rel="noopener noreferrer">
                      Перейти к переводу
                      <ArrowRight :size="14" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </Transition>
            </MotionDiv>

            <MotionGroup as="ul" class="about-contacts" :initial="{ opacity: 0 }" :whileInView="{ opacity: 1 }"
              :inViewOptions="{ once: true }" :transition="{ staggerChildren: 0.06, delayChildren: 0.45 }">
              <MotionLi class="about-contact" :variants="fadeUpVariant">
                <a href="https://t.me/borisov_1" target="_blank" rel="noopener noreferrer">
                  <Send :size="14" aria-hidden="true" /><span>Telegram</span>
                </a>
              </MotionLi>
              <MotionLi class="about-contact" :variants="fadeUpVariant">
                <a href="https://www.instagram.com/borisov.volkov/" target="_blank" rel="noopener noreferrer">
                  <Instagram :size="14" aria-hidden="true" /><span>Instagram</span>
                </a>
              </MotionLi>
              <MotionLi class="about-contact" :variants="fadeUpVariant">
                <a href="mailto:sergeyborisov_1@vk.ru">
                  <Mail :size="14" aria-hidden="true" /><span>Email</span>
                </a>
              </MotionLi>
            </MotionGroup>
          </div>
        </div>
      </section>

      <!-- ─── 06 Финал — без хрома ───────────────────────────── -->
      <section id="start" class="scene scene--start" aria-labelledby="start-title">
        <div class="start-inner">
          <MotionH2 id="start-title" class="mega mega--final" :initial="{ opacity: 0, y: 40 }"
            :whileInView="{ opacity: 1, y: 0 }" :inViewOptions="{ once: true }"
            :transition="{ duration: 1, ease: [0.16, 1, 0.3, 1] }">Начните сегодня</MotionH2>

          <MotionP class="start-lede" :initial="{ opacity: 0, y: 20 }" :whileInView="{ opacity: 1, y: 0 }"
            :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.2 }">
            Создайте три задачи и почувствуйте, как фокус меняет всё.
          </MotionP>

          <MotionDiv class="start-cta" :initial="{ opacity: 0, scale: 0.96 }" :whileInView="{ opacity: 1, scale: 1 }"
            :inViewOptions="{ once: true }" :transition="{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.35 }">
            <button type="button" class="cta cta--lg" @click="finishOnboarding">
              {{ authStore.isAuthenticated ? 'Открыть COF' : 'Создать аккаунт' }}
              <ArrowRight :size="18" aria-hidden="true" />
            </button>
            <span class="start-hint">
              В любой момент вернитесь к гайду через иконку вопроса в хедере.
            </span>
          </MotionDiv>

          <nav class="start-footer" aria-label="Правовая информация">
            <NuxtLink to="/privacy">Конфиденциальность</NuxtLink>
            <NuxtLink to="/terms">Условия</NuxtLink>
            <NuxtLink to="/support">Поддержка</NuxtLink>
          </nav>
        </div>
      </section>
    </main>

    <ThemeToggleButton class="theme-toggle" />
  </div>
</template>

<script setup lang="ts">
import {
  ArrowRight, Calendar, ChevronRight, Download, GitBranch,
  Heart, Instagram, Mail, Move, Palette, RotateCw, Send,
  Shield, Target, Upload,
} from 'lucide-vue-next'
import { MotionDiv, MotionGroup, MotionH2, MotionLi, MotionP, MotionSpan, useScroll, useSpring } from 'motion-v'

definePageMeta({ layout: false })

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
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Core of Life',
      applicationCategory: 'ProductivityApplication',
      operatingSystem: 'Web',
      description:
        'Приложение для управления задачами, привычками, целями, аналитикой и фокусом.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    }),
  }],
})

const onboardingStore = useOnboardingStore()
const authStore = useAuthStore()
const router = useRouter()

const scrollContainer = ref<HTMLElement | null>(null)
const boardHeroRef = ref<HTMLElement | null>(null)
const boardStageRef = ref<HTMLElement | null>(null)
const sceneIndex = ref(0)
const showDonation = ref(false)
const progressPercent = ref(0)
const walletAddress = 'TXjoHFudFFQT6hXSqb55xz5W2KQUAAbnF8'

const sceneNames = ['Введение', 'Философия', 'Прогресс', 'Инструменты', 'О проекте', 'Старт']

const rules = [
  { number: 3, label: 'задачи на день' },
  { number: 3, label: 'на неделю' },
  { number: 3, label: 'на месяц' },
  { number: 3, label: 'на год' },
]

const tools = [
  { name: 'Привычки', desc: 'Повторяйте без ограничений — закрепляйте ритуалы', icon: RotateCw },
  { name: 'Задачи', desc: 'Три на день, неделю, месяц, год — фокус на главном', icon: Calendar },
  { name: 'Персонализация', desc: 'Тема, акценты, аватар — настройте под себя', icon: Palette },
]

const fadeUpVariant = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
  },
}

/* ─── Прогресс: Motion scroll-linked ─────────────────────── */
const { scrollYProgress } = useScroll({ container: scrollContainer })
const smoothProgress = useSpring(scrollYProgress, {
  stiffness: 100,
  damping: 30,
  restDelta: 0.001,
})

watch(scrollYProgress, (v) => {
  progressPercent.value = v * 100
})

/* ─── GSAP для узлов доски ───────────────────────────────── */
const { gsap } = useGSAP()

function animateBoardNodes(el: HTMLElement | null) {
  if (!el) return
  const nodes = el.querySelectorAll('.board-nodes circle')
  const edges = el.querySelectorAll('.board-edges path')

  gsap.from(nodes, {
    scale: 0,
    opacity: 0,
    transformOrigin: 'center',
    duration: 0.9,
    ease: 'back.out(1.8)',
    stagger: 0.08,
    scrollTrigger: { trigger: el, start: 'top 85%', once: true },
  })

  gsap.from(edges, {
    opacity: 0,
    duration: 1.1,
    ease: 'power2.out',
    stagger: 0.12,
    scrollTrigger: { trigger: el, start: 'top 85%', once: true },
  })

  const active = el.querySelector('.node--active')
  if (active) {
    gsap.to(active, {
      attr: { r: 22 },
      duration: 1.9,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    })
  }
}

let scrollTriggerReady = false
async function ensureScrollTrigger() {
  if (scrollTriggerReady) return
  const { ScrollTrigger } = await import('gsap/ScrollTrigger')
  gsap.registerPlugin(ScrollTrigger)
  scrollTriggerReady = true
}

const { getLenis } = useLenis()

onMounted(async () => {
  await ensureScrollTrigger()
  nextTick(() => {
    animateBoardNodes(boardHeroRef.value)
    animateBoardNodes(boardStageRef.value)
  })
})

onUnmounted(() => {
  gsap.killTweensOf('*')
  getLenis()?.destroy?.()
})

function scrollToNextStep() {
  const next = document.getElementById('philosophy')
  if (!next) return
  const lenis = getLenis()
  if (lenis) lenis.scrollTo(next, { offset: 0, duration: 1.3 })
  else next.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/* ─── Подсветка активной сцены ───────────────────────────── */
let sceneObserver: IntersectionObserver | null = null

onMounted(() => {
  const sections = Array.from(document.querySelectorAll<HTMLElement>('.scene'))
  if (!sections.length) return

  sceneObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const idx = sections.indexOf(entry.target as HTMLElement)
          if (idx >= 0) sceneIndex.value = idx
        }
      }
    },
    { root: scrollContainer.value ?? null, threshold: 0.5 }
  )
  sections.forEach((s) => sceneObserver!.observe(s))
})

onUnmounted(() => sceneObserver?.disconnect())

async function copyWallet() {
  try { await navigator.clipboard.writeText(walletAddress) } catch { /* noop */ }
}

async function finishOnboarding() {
  onboardingStore.markAsSeen()
  await router.push(authStore.isAuthenticated ? '/' : '/register')
}
</script>

<style scoped lang="scss">
/* ─── Base ─────────────────────────────────────────────────── */
.onboarding {
  position: fixed;
  inset: 0;
  background: var(--bg);
  color: var(--text);
  z-index: 9999;
  display: flex;
  flex-direction: column;
  font-family: 'Inter', sans-serif;
  overflow: hidden;
  isolation: isolate;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 200;
  padding: var(--space-2) var(--space-4);
  background: var(--accent);
  color: var(--bg);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
  border-radius: var(--radius-full);
}

.skip-link:focus-visible {
  left: var(--space-5);
  top: var(--space-5);
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.onboarding :where(button, a, [tabindex]):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: var(--radius-full);
}

/* ─── Chrome: разнесённый по углам ───────────────────────── */
.chrome {
  position: fixed;
  z-index: 100;
  font-family: 'Manrope', sans-serif;
  color: var(--dim);
  pointer-events: auto;
}

.chrome--top {
  top: max(var(--space-5), env(safe-area-inset-top, 0px));
  left: max(var(--space-6), env(safe-area-inset-left, 0px));
  display: flex;
  align-items: center;
  gap: var(--space-2);
  pointer-events: none;
}

.brand {
  font-family: 'Space Grotesk', sans-serif;
  font-size: var(--text-md);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--accent);
}

.brand-badge {
  text-transform: uppercase;
  letter-spacing: 1px;
}

.chrome--skip {
  top: max(var(--space-5), env(safe-area-inset-top, 0px));
  right: max(var(--space-6), env(safe-area-inset-right, 0px));
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  background: none;
  border: none;
  padding: var(--space-2) 0;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--dim);
  cursor: pointer;
  transition: color 180ms ease;
}

.chrome--skip svg {
  transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.chrome--skip:hover {
  color: var(--accent);
}

.chrome--skip:hover svg {
  transform: translateX(2px);
}

.chrome--counter {
  bottom: max(var(--space-6), env(safe-area-inset-bottom, 0px));
  left: max(var(--space-6), env(safe-area-inset-left, 0px));
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--dim);
  pointer-events: none;
}

.counter-current {
  color: var(--accent);
  font-variant-numeric: tabular-nums;
  font-size: var(--text-sm);
}

.counter-sep,
.counter-total {
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}

.counter-name {
  margin-left: var(--space-3);
  padding-left: var(--space-3);
  border-left: 1px solid var(--ui-border-color);
  color: var(--dim);
  opacity: 0.85;
}

/* ─── Прогресс — вертикальный справа ─────────────────────── */
.progress-rail {
  position: fixed;
  top: 25vh;
  bottom: 25vh;
  right: max(var(--space-6), env(safe-area-inset-right, 0px));
  width: 1px;
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  z-index: 100;
  pointer-events: none;
}

.progress-thumb {
  position: absolute;
  inset: 0;
  background: var(--accent);
  transform-origin: top center;
  transform: scaleY(0);
}

/* ─── Скролл-контейнер ───────────────────────────────────── */
.scroll-container {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  position: relative;
  z-index: 1;
}

.scene {
  position: relative;
  min-height: 100dvh;
  padding: var(--space-12) var(--space-8);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

/* ─── Типографика ────────────────────────────────────────── */
.kicker {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--dim);
  margin: 0 0 var(--space-6);
}

.mega {
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(3rem, 13vw, 11rem);
  font-weight: 600;
  line-height: 0.94;
  letter-spacing: -0.055em;
  color: var(--text);
  margin: 0 0 var(--space-8);
  text-wrap: balance;
}

.mega .reveal {
  display: block;
  overflow: hidden;
  padding-block: 0.05em;
}

.mega .reveal-inner {
  display: inline-block;
}

.mega--final {
  font-size: clamp(3rem, 12vw, 10rem);
  text-align: center;
  margin: 0 0 var(--space-6);
}

.scene-title {
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(2.25rem, 5.5vw, 4.5rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.04em;
  color: var(--text);
  margin: 0 0 var(--space-6);
  text-wrap: balance;
}

.scene-title--xl {
  font-size: clamp(2.5rem, 6.5vw, 5.5rem);
}

.scene-lede {
  font-family: 'Inter', sans-serif;
  font-size: clamp(1rem, 1.35vw, 1.2rem);
  line-height: 1.7;
  color: var(--color-text-secondary, var(--dim));
  max-width: 62ch;
  margin: 0 0 var(--space-8);
  text-wrap: pretty;
}

.scene-lede--narrow {
  max-width: 50ch;
}

/* ─── 01 Hero ─────────────────────────────────────────────── */
.scene--hero {
  padding-top: var(--space-16);
  justify-content: flex-end;
  padding-bottom: clamp(var(--space-12), 12vh, var(--space-16));
  overflow: hidden;
}

.hero-board {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.55;
  pointer-events: none;
}

.hero-board svg {
  width: 100%;
  height: 100%;
  display: block;
}

.hero-content {
  position: relative;
  z-index: 1;
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
}

.hero-lede {
  font-family: 'Inter', sans-serif;
  font-size: clamp(1.05rem, 1.5vw, 1.35rem);
  line-height: 1.55;
  color: var(--color-text-secondary, var(--dim));
  max-width: 52ch;
  margin: 0 0 var(--space-8);
  text-wrap: pretty;
}

.hero-cta {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  flex-wrap: wrap;
}

.hero-hint {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  color: var(--dim);
  letter-spacing: 0.02em;
  max-width: 34ch;
  text-wrap: pretty;
}

.scroll-hint {
  position: absolute;
  bottom: max(var(--space-6), env(safe-area-inset-bottom, 0px));
  right: max(var(--space-6), env(safe-area-inset-right, 0px));
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-family: 'Manrope', sans-serif;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--dim);
  z-index: 2;
  pointer-events: none;
}

.scroll-hint-line {
  display: block;
  width: 48px;
  height: 1px;
  background: var(--dim);
  opacity: 0.5;
}

/* ─── 02 Философия — билборд ─────────────────────────────── */
.scene--philosophy {
  padding-inline: var(--space-6);
  padding-top: var(--space-16);
  padding-bottom: var(--space-16);
}

.philosophy-head {
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-12);
  align-items: end;
  margin-bottom: clamp(var(--space-12), 10vh, var(--space-16));
}

.philosophy-head .scene-title {
  margin: 0;
}

.philosophy-head .scene-lede {
  margin: 0;
  align-self: end;
  padding-bottom: 0.5rem;
}

.billboard {
  list-style: none;
  padding: 0;
  margin: 0 auto;
  width: 100%;
  max-width: 1400px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--ui-border-color);
}

.billboard-cell {
  padding: var(--space-10) var(--space-5) var(--space-8);
  border-right: 1px solid var(--ui-border-color);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  align-items: flex-start;
}

.billboard-cell:last-child {
  border-right: none;
}

.billboard-number {
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(6rem, 15vw, 14rem);
  font-weight: 500;
  line-height: 0.82;
  letter-spacing: -0.06em;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
  display: block;
}

.billboard-label {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--dim);
  text-wrap: balance;
}

/* ─── 03 Прогресс — full-bleed ───────────────────────────── */
.scene--progress {
  padding: 0;
  justify-content: flex-end;
  overflow: hidden;
}

.progress-graph {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--space-4);
}

.progress-graph svg {
  width: 100%;
  height: auto;
  max-height: 60vh;
  display: block;
}

.progress-copy {
  position: relative;
  z-index: 1;
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
  padding: 0 clamp(var(--space-8), 6vw, var(--space-16)) clamp(var(--space-12), 8vh, var(--space-16));
}

.progress-features {
  list-style: none;
  padding: 0;
  margin: var(--space-8) 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8);
  border-top: 1px solid var(--ui-border-color);
  padding-top: var(--space-6);
}

.progress-feature {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--accent);
}

/* ─── 04 Инструменты — changelog ────────────────────────── */
.scene--tools {
  padding: var(--space-16) clamp(var(--space-6), 5vw, var(--space-12));
}

.tools-head {
  max-width: 1400px;
  width: 100%;
  margin: 0 auto var(--space-12);
}

.tools-head .scene-title {
  margin: 0;
}

.changelog {
  list-style: none;
  padding: 0;
  margin: 0 auto;
  width: 100%;
  max-width: 1400px;
  border-top: 1px solid var(--ui-border-color);
}

.changelog-row {
  display: grid;
  grid-template-columns: 60px minmax(0, 260px) minmax(0, 1fr) 40px;
  align-items: center;
  gap: var(--space-6);
  padding: var(--space-8) var(--space-2);
  border-bottom: 1px solid var(--ui-border-color);
  transition: padding 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.changelog-row:hover {
  padding-left: var(--space-4);
  padding-right: 0;
}

.changelog-index {
  font-family: 'JetBrains Mono', monospace;
  font-size: var(--text-sm);
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}

.changelog-name {
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(1.5rem, 2.5vw, 2.25rem);
  font-weight: 600;
  letter-spacing: -0.03em;
  color: var(--text);
}

.changelog-desc {
  font-family: 'Inter', sans-serif;
  font-size: var(--text-sm);
  line-height: 1.6;
  color: var(--color-text-secondary, var(--dim));
  text-wrap: pretty;
}

.changelog-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--accent);
  justify-self: end;
}

/* Data block внутри tools */
.data-block {
  max-width: 1400px;
  margin: clamp(var(--space-12), 12vh, var(--space-16)) auto 0;
  padding-top: var(--space-12);
  border-top: 1px solid var(--ui-border-color);
}

.data-title {
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(1.75rem, 3.5vw, 3rem);
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1.05;
  color: var(--text);
  margin: 0 0 var(--space-5);
}

.data-chips {
  list-style: none;
  padding: 0;
  margin: var(--space-8) 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.data-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-5);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--dim);
}

.data-chip svg {
  color: var(--accent);
}

/* ─── 05 О проекте ──────────────────────────────────────── */
.scene--about {
  padding: var(--space-16) clamp(var(--space-6), 5vw, var(--space-12));
}

.about-grid {
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 220px) minmax(0, 1fr);
  gap: var(--space-12);
  align-items: start;
}

.about-meta {
  position: sticky;
  top: var(--space-12);
}

.about-body {
  max-width: 720px;
}

.about-lede {
  font-family: 'Inter', sans-serif;
  font-size: clamp(1.05rem, 1.5vw, 1.3rem);
  line-height: 1.65;
  color: var(--color-text-secondary, var(--dim));
  margin: 0 0 var(--space-6);
  text-wrap: pretty;
}

.about-donation {
  margin: var(--space-10) 0 0;
}

.donation-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-6);
  background: transparent;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--accent);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: border-color 200ms ease, background 200ms ease;
}

.donation-toggle .donation-chevron {
  transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
  opacity: 0.7;
}

.donation-toggle.is-open .donation-chevron {
  transform: rotate(90deg);
}

.donation-toggle:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.donation-panel {
  margin-top: var(--space-5);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-4);
}

.wallet,
.cloudtips {
  padding: var(--space-5);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--surface) 40%, transparent);
}

.wallet {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  align-items: flex-start;
}

.tag {
  display: inline-block;
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--dim);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.wallet-code {
  font-family: 'JetBrains Mono', monospace;
  font-size: var(--text-sm);
  color: var(--accent);
  word-break: break-all;
  user-select: all;
  cursor: copy;
  line-height: 1.5;
}

.meta {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  color: var(--dim);
  line-height: 1.6;
  margin: 0;
}

.cloudtips {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.cloudtips-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.cloudtips-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  background: var(--accent);
  color: var(--bg);
  border-radius: var(--radius-full);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-decoration: none;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
}

.cloudtips-link:hover {
  transform: translateY(-1px);
  opacity: 0.92;
}

.donation-enter-active,
.donation-leave-active {
  transition: opacity 320ms cubic-bezier(0.22, 1, 0.36, 1), transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.donation-enter-from,
.donation-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.about-contacts {
  list-style: none;
  padding: 0;
  margin: var(--space-10) 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.about-contact a {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-5);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--dim);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-decoration: none;
  transition: color 200ms ease, border-color 200ms ease;
}

.about-contact a:hover {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}

/* ─── 06 Финал ──────────────────────────────────────────── */
.scene--start {
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: var(--space-16) var(--space-6);
}

.start-inner {
  max-width: 900px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.start-lede {
  font-family: 'Inter', sans-serif;
  font-size: clamp(1.05rem, 1.5vw, 1.3rem);
  line-height: 1.55;
  color: var(--color-text-secondary, var(--dim));
  max-width: 42ch;
  margin: 0 0 var(--space-10);
  text-wrap: pretty;
}

.start-cta {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-5);
}

.start-hint {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  color: var(--dim);
  max-width: 40ch;
  text-wrap: pretty;
}

.start-footer {
  margin-top: clamp(var(--space-12), 12vh, var(--space-16));
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-6);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--dim);
}

.start-footer a {
  color: inherit;
  text-decoration: none;
  transition: color 180ms ease;
}

.start-footer a:hover {
  color: var(--accent);
}

/* ─── CTA ───────────────────────────────────────────────── */
.cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-8);
  background: var(--accent);
  color: var(--bg);
  border: none;
  border-radius: var(--radius-full);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-md);
  font-weight: 600;
  letter-spacing: -0.005em;
  cursor: pointer;
  transition: background 220ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.cta:hover {
  background: color-mix(in srgb, var(--accent) 90%, var(--bg));
  transform: translateY(-1px);
}

.cta:active {
  transform: translateY(0);
}

.cta svg {
  transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.cta:hover svg {
  transform: translateX(3px);
}

.cta--lg {
  padding: var(--space-5) var(--space-10);
  font-size: var(--text-lg);
}

/* ─── Board SVG (общий) ─────────────────────────────────── */
.board-edges {
  stroke: var(--accent);
  stroke-width: 1.25;
  opacity: 0.22;
  stroke-dasharray: 3 6;
  stroke-linecap: round;
}

.board-nodes circle {
  fill: var(--accent);
  opacity: 0.4;
}

.board-nodes .node--active {
  opacity: 1;
  filter: drop-shadow(0 0 16px color-mix(in srgb, var(--accent) 60%, transparent));
}

/* ─── Theme toggle ──────────────────────────────────────── */
.theme-toggle {
  position: fixed;
  right: max(var(--space-6), env(safe-area-inset-right, 0px));
  bottom: max(var(--space-6), env(safe-area-inset-bottom, 0px));
  z-index: 150;
}

/* ─── Responsive ────────────────────────────────────────── */
@media (max-width: 1024px) {
  .philosophy-head {
    grid-template-columns: 1fr;
    gap: var(--space-6);
    align-items: start;
  }

  .billboard {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .billboard-cell:nth-child(2) {
    border-right: none;
  }

  .billboard-cell:nth-child(-n+2) {
    border-bottom: 1px solid var(--ui-border-color);
  }

  .changelog-row {
    grid-template-columns: 40px minmax(0, 1fr) auto;
    gap: var(--space-4);
    row-gap: var(--space-2);
  }

  .changelog-name {
    grid-column: 2;
  }

  .changelog-desc {
    grid-column: 2 / -1;
  }

  .changelog-icon {
    grid-row: 1;
    grid-column: 3;
  }

  .about-grid {
    grid-template-columns: 1fr;
    gap: var(--space-6);
  }

  .about-meta {
    position: static;
  }
}

@media (max-width: 768px) {
  .chrome--counter {
    bottom: max(var(--space-5), env(safe-area-inset-bottom, 0px));
    left: max(var(--space-5), env(safe-area-inset-left, 0px));
  }

  .counter-name {
    display: none;
  }

  .progress-rail {
    top: 30vh;
    bottom: 30vh;
    right: max(var(--space-4), env(safe-area-inset-right, 0px));
  }

  .scene {
    padding-inline: var(--space-5);
  }

  .hero-board {
    opacity: 0.3;
  }

  .scroll-hint {
    display: none;
  }

  .mega {
    font-size: clamp(2.5rem, 15vw, 6rem);
    letter-spacing: -0.04em;
  }

  .scene-title,
  .scene-title--xl {
    font-size: clamp(1.85rem, 9vw, 3rem);
  }

  .billboard {
    grid-template-columns: 1fr;
  }

  .billboard-cell {
    padding: var(--space-6) 0;
    border-right: none;
    border-bottom: 1px solid var(--ui-border-color);
  }

  .billboard-cell:last-child {
    border-bottom: none;
  }

  .billboard-number {
    font-size: clamp(5rem, 30vw, 9rem);
  }

  .progress-copy {
    padding-inline: var(--space-5);
  }

  .progress-features {
    gap: var(--space-4);
  }

  .donation-panel {
    grid-template-columns: 1fr;
  }

  .wallet-code {
    font-size: var(--text-xs);
  }

  .about-contacts {
    gap: var(--space-2);
  }

  .about-contact a {
    padding: var(--space-2) var(--space-4);
  }
}

/* ─── Reduced motion ────────────────────────────────────── */
@media (prefers-reduced-motion: reduce) {

  .progress-thumb,
  .cta,
  .cta svg,
  .chrome--skip svg,
  .cloudtips-link,
  .donation-toggle .donation-chevron,
  .changelog-row,
  .donation-enter-active,
  .donation-leave-active {
    transition-duration: 0.01ms !important;
  }
}
</style>
