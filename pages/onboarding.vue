<script setup lang="ts">
import {
  Activity,
  ArrowRight,
  Archive,
  CalendarDays,
  ChevronDown,
  Circle,
  Clock,
  Coffee,
  Crown,
  Flame,
  Info,
  Menu as MenuIcon,
  Plus,
  RotateCcw,
  Tags,
  Target,
  Timer,
  X,
  Zap,
} from 'lucide-vue-next'
import {
  PhFlag,
  PhRocketLaunch,
  PhTarget,
  PhTrendUp,
} from '@phosphor-icons/vue'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { seedDemoWorkspaceIfNeeded } from '~/utils/demoSeed'
import CollabMotionBoard from '~/components/base/CollabMotionBoard.vue'

definePageMeta({
  layout: false,
})

useSeoMeta({
  title: 'COF Board — цели и задачи на доске',
  description:
    'Опишите цель одной фразой — COF Board разложит её на этапы и задачи. Доска, привычки, фокус и аналитика. Демо без регистрации.',
  ogTitle: 'COF Board — от цели до плана',
  ogDescription:
    'Собирайте цель, этапы и задачи на доске. Привычки, фокус-сессии и аналитика. Демо без регистрации.',
  ogType: 'website',
  ogUrl: 'https://cof-board.com/onboarding',
  twitterCard: 'summary_large_image',
  robots: 'index, follow',
})

useHead({
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'COF Board',
        applicationCategory: 'ProductivityApplication',
        operatingSystem: 'Web',
        description:
          'Планировщик: собирает цель, этапы и задачи на одной доске. Привычки, фокус-сессии и аналитика.',
      }),
    },
  ],
})

const onboardingStore = useOnboardingStore()
const accessStore = useAccessStore()
const { $lenis } = useNuxtApp()

const prefersReduced =
  import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const lenisOptions = {
  smoothWheel: !prefersReduced,
  wheelMultiplier: 1.15,
  touchMultiplier: 1.25,
  duration: 0.7,
}

const rootRef = ref<HTMLElement | null>(null)
const flowRailRef = ref<HTMLElement | null>(null)
const scrolled = ref(false)
const menuOpen = ref(false)
const year = new Date().getFullYear()

let matchMediaController: ReturnType<
  ReturnType<typeof useGSAP>['matchMedia']
> | null = null
let glowHandle: HeroGlowHandle | null = null
const dayGlowHandles: HeroGlowHandle[] = []

let registerTailReveals: (() => void) | null = null

const LENIS_ID = 'onboarding-lenis'

function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
}

function closeMenu(): void {
  menuOpen.value = false
}

const menuCloseRef = ref<HTMLElement | null>(null)

watch(menuOpen, async (open) => {
  if (!open) return
  await nextTick()
  menuCloseRef.value?.focus()
})

function closeMenuAndRestoreFocus(): void {
  closeMenu()
  nextTick(() => document.querySelector<HTMLElement>('.nav__burger')?.focus())
}

function scrollToSection(id: string): void {
  closeMenu()
  const target = document.getElementById(id)
  if (!target) return

  const nav = document.querySelector<HTMLElement>('.nav')
  const offset = -((nav?.getBoundingClientRect().height ?? 0) + 16)
  const pin = ScrollTrigger.getAll().find(
    (st) => st.pin && st.trigger && (st.trigger === target || st.trigger.contains(target)),
  )
  const top = pin
    ? pin.start + offset
    : target.getBoundingClientRect().top + window.scrollY + offset

  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })

  if (prefersReduced) {
    window.scrollTo({ top, behavior: 'auto' })
    return
  }

  const lenis = $lenis.getLenis(LENIS_ID)
  if (lenis) {
    lenis.scrollTo(top, { duration: 0.8 })
    return
  }
  window.scrollTo({ top, behavior: 'smooth' })
}

function onLenisScroll(state: { scroll: number }): void {
  ScrollTrigger.update()
  scrolled.value = state.scroll > 12
}

let scrollAnchor: number | null = null
let scrollAnchorTimer: number | null = null

function holdScrollAnchor(): void {
  if (scrollAnchor === null) scrollAnchor = window.scrollY
  if (scrollAnchorTimer !== null) window.clearTimeout(scrollAnchorTimer)
  scrollAnchorTimer = window.setTimeout(() => {
    scrollAnchor = null
    scrollAnchorTimer = null
  }, 600)
}

function releaseScrollAnchor(): void {
  if (scrollAnchorTimer !== null) window.clearTimeout(scrollAnchorTimer)
  scrollAnchorTimer = null
  scrollAnchor = null
}

function restoreScrollAfterRefresh(): void {
  if (scrollAnchor === null) return

  const y = scrollAnchor
  if (Math.abs(window.scrollY - y) > 2) {
    const lenis = $lenis.getLenis(LENIS_ID)
    if (lenis) {
      lenis.resize()
      lenis.scrollTo(y, { immediate: true })
    } else {
      window.scrollTo(0, y)
    }
  }

  if (scrollAnchorTimer !== null) window.clearTimeout(scrollAnchorTimer)
  scrollAnchorTimer = window.setTimeout(() => {
    scrollAnchor = null
    scrollAnchorTimer = null
  }, 600)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menuOpen.value) {
    closeMenu()
    document.querySelector<HTMLElement>('.nav__burger')?.focus()
  }
}

const flowStages = [
  {
    id: 'cof-analytics',
    title: 'Аналитика',
    icon: PhTrendUp,
    done: 1,
    total: 2,
    description: 'Метрики, чтобы видеть сдвиг',
  },
  {
    id: 'cof-beta',
    title: 'Бета-круг',
    icon: PhRocketLaunch,
    done: 1,
    total: 3,
    description: 'Закрытый круг пользователей',
  },
  {
    id: 'cof-release',
    title: 'Релиз 1.0',
    icon: PhFlag,
    done: 0,
    total: 2,
    description: 'Публичный запуск продукта',
  },
]

const flowGoal = {
  id: 'cof-beta-branch',
  title: 'Запустить публичную бету',
  done: flowStages.reduce((sum, stage) => sum + stage.done, 0),
  total: flowStages.reduce((sum, stage) => sum + stage.total, 0),
  description:
    'На доске виден весь путь: цель, этапы и задачи.',
}

const flowPinned = ref<Record<string, boolean>>({})

function toggleFlowNode(id: string): void {
  flowPinned.value = { ...flowPinned.value, [id]: !flowPinned.value[id] }
}

function flowArc(
  from: { x: number; y: number },
  to: { x: number; y: number },
  vertical: boolean,
): string {
  if (vertical) {
    const mid = from.y + (to.y - from.y) / 2
    return `M ${from.x},${from.y} C ${from.x},${mid} ${to.x},${mid} ${to.x},${to.y}`
  }
  const mid = from.x + (to.x - from.x) / 2
  return `M ${from.x},${from.y} C ${mid},${from.y} ${mid},${to.y} ${to.x},${to.y}`
}

function layoutFlowWire(): void {
  const rail = flowRailRef.value
  const svg = rail?.querySelector<SVGSVGElement>('.flow__svg')
  if (!rail || !svg) return

  const width = rail.clientWidth
  const height = rail.clientHeight
  if (!width || !height) return

  const center = (el: HTMLElement) => {
    let x = 0
    let y = 0
    let node: HTMLElement | null = el
    while (node && node !== rail) {
      const parent = node.offsetParent as HTMLElement | null
      x += node.offsetLeft + (parent?.clientLeft ?? 0)
      y += node.offsetTop + (parent?.clientTop ?? 0)
      node = parent
    }
    return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2 }
  }

  const goalOut = rail.querySelector<HTMLElement>(
    '[data-flow-card="goal"] [data-flow-anchor="out"]',
  )
  const stages = [...rail.querySelectorAll<HTMLElement>('[data-flow-card="stage"]')]
  if (!goalOut || !stages.length) return

  const stacked = getComputedStyle(rail).flexDirection === 'column'
  const hops = stages.map((stage, index) => ({
    from:
      stacked && index > 0
        ? stages[index - 1].querySelector<HTMLElement>('[data-flow-anchor="out"]')
        : goalOut,
    to: stage.querySelector<HTMLElement>('[data-flow-anchor="in"]'),
  }))

  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.querySelectorAll<SVGPathElement>('[data-flow-path]').forEach((path) => {
    const hop = hops[Number(path.dataset.flowPath)]
    if (!hop?.from || !hop.to) return
    path.setAttribute('d', flowArc(center(hop.from), center(hop.to), stacked))
  })
}

const ruleTags = {
  focus: { name: 'Фокус', color: 'var(--accent)' },
  health: { name: 'Здоровье', color: 'var(--success)' },
  work: { name: 'Работа', color: 'var(--warning)' },
  learn: { name: 'Учёба', color: 'var(--gold)' },
  money: { name: 'Деньги', color: 'var(--bronze)' },
}

const ruleHorizons = [
  {
    title: 'Сегодня',
    badge: 'Д',
    live: true,
    rule: 'До 3 активных задач на день. Завершите одну, чтобы добавить новую.',
    tasks: [
      { id: 'demo-day-open-1', title: 'Спланировать спринт', tags: [ruleTags.work, ruleTags.focus] },
      { id: 'demo-day-open-2', title: 'Дописать виджет аналитики', tags: [ruleTags.work] },
      { id: 'demo-day-open-3', title: 'Созвон по API', tags: [ruleTags.work] },
    ],
  },
  {
    title: 'Неделя',
    badge: 'Н',
    live: false,
    rule: 'До 3 активных задач на неделю. Держите фокус на главном.',
    tasks: [
      { id: 'demo-week-open-1', title: 'Глубокая работа 5 блоков', tags: [ruleTags.focus, ruleTags.work] },
      { id: 'demo-week-open-2', title: 'Силовые 3 тренировки', tags: [ruleTags.health] },
      { id: 'demo-week-open-3', title: 'Закрыть бюджет недели', tags: [ruleTags.money] },
    ],
  },
  {
    title: 'Месяц',
    badge: 'М',
    live: false,
    rule: 'До 3 активных задач на месяц. Планируйте только ключевые цели.',
    tasks: [
      { id: 'demo-month-open-1', title: 'Улучшить сон до 7.5ч', tags: [ruleTags.health] },
      { id: 'demo-month-open-2', title: 'Собрать подушку 1 месяц', tags: [ruleTags.money] },
      { id: 'demo-month-open-3', title: 'Прочитать 2 книги', tags: [ruleTags.learn] },
    ],
  },
  {
    title: 'Год',
    badge: 'Г',
    live: false,
    rule: 'До 3 активных задач на год. Оставьте стратегические приоритеты.',
    tasks: [
      { id: 'demo-year-1', title: 'Запустить публичную бету', tags: [ruleTags.work] },
      { id: 'demo-year-2', title: 'Прочитать 24 книги', tags: [ruleTags.learn] },
      { id: 'demo-year-3', title: 'Выйти на пиковую форму', tags: [ruleTags.health] },
    ],
  },
]

const ruleDots = [
  { letter: 'Д', label: 'Переместить на день' },
  { letter: 'Н', label: 'Переместить на неделю' },
  { letter: 'М', label: 'Переместить на месяц' },
  { letter: 'Г', label: 'Переместить на год' },
]

const ruleArchivedCard = {
  id: 'demo-day-open-3',
  title: 'Созвон по API',
  badge: 'Д',
  chipLabel: 'Архив · День',
  tags: [ruleTags.work],
}

const ruleDayCount = ref(2)
const ruleArchivedCount = ref(1)

const ruleScrubbing = ref(false)

function syncRuleScene(progress: number): void {
  const count =
    progress < 0.14 ? 0 : progress < 0.21 ? 1 : progress < 0.28 ? 2 : progress < 0.56 ? 3 : 2
  if (ruleDayCount.value !== count) ruleDayCount.value = count

  const archived = progress >= 0.58 ? 1 : 0
  if (ruleArchivedCount.value !== archived) ruleArchivedCount.value = archived
}

function isSlotCardInArchive(horizon: { live: boolean }, index: number): boolean {
  return horizon.live && index === 2 && ruleArchivedCount.value > 0
}


const showcaseActivity = [
  2, 5, 7, 6, 8, 3, 1,
  4, 6, 9, 7, 8, 2, 0,
  5, 8, 10, 9, 11, 4, 2,
  3, 7, 8, 6, 9, 5, 1,
  6, 8,
]

function showcaseLevel(count: number): number {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count <= 3) return 2
  if (count <= 6) return 3
  return 4
}

const showcaseHeat = showcaseActivity.map(showcaseLevel)
const showcaseActiveDays = showcaseActivity.filter((count) => count > 0).length

const showcaseRangeOptions = [7, 14, 30]
const showcaseRangeDays = 14
const showcaseDays = showcaseActivity.slice(-showcaseRangeDays)
const showcaseDaysMax = Math.max(...showcaseDays)
const showcaseBars = showcaseDays.map((count) =>
  Math.max(count > 0 ? 4 : 0, (count / showcaseDaysMax) * 100)
)
const showcaseAverage = (
  showcaseDays.reduce((sum, count) => sum + count, 0) / showcaseDays.length
)
  .toFixed(1)
  .replace('.', ',')
const showcaseTrend = (() => {
  const mid = Math.floor(showcaseDays.length / 2)
  const avg = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length
  const first = avg(showcaseDays.slice(0, mid))
  const second = avg(showcaseDays.slice(mid))
  const pct = Math.round(((second - first) / first) * 100)
  if (pct > 3) return { dir: 'up', label: `Рост на ${pct}%` }
  if (pct < -3) return { dir: 'down', label: `Снижение на ${Math.abs(pct)}%` }
  return { dir: 'flat', label: 'Стабильный темп' }
})()
const showcaseYTicks = (() => {
  const steps = showcaseDaysMax <= 4 ? showcaseDaysMax : 4
  return Array.from({ length: steps + 1 }, (_, index) => ({
    value: Math.round((showcaseDaysMax * (steps - index)) / steps),
    pct: ((steps - index) / steps) * 100,
  }))
})()
const showcaseXTicks = (() => {
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  return [0, Math.floor(showcaseDays.length / 2), showcaseDays.length - 1].map((index) => {
    const date = new Date(today)
    date.setDate(date.getDate() - (showcaseDays.length - 1 - index))
    return {
      label: date.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }),
      left: `${((index + 0.5) / showcaseDays.length) * 100}%`,
    }
  })
})()

const showcaseHours = (() => {
  const labels = [7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22]
  const counts = labels.map(() => 0)
  showcaseActivity.forEach((count, day) => {
    for (let i = 0; i < count; i += 1) {
      counts[(day + i * 3) % labels.length] += 1
    }
  })
  const max = Math.max(...counts)
  return labels
    .map((hour, index) => ({
      label: `${String(hour).padStart(2, '0')}:00`,
      value: counts[index],
      percent: Math.round((counts[index] / max) * 100),
    }))
    .filter((hour) => hour.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)
})()

const showcaseHabitTotal = 9
const showcaseHabitToday = 5
const showcaseHabitProgress = Math.round((showcaseHabitToday / showcaseHabitTotal) * 100)
const showcaseHabitTicks = Array.from({ length: 24 }, (_, index) => index + 1)
const showcaseHabitActive = Math.round((showcaseHabitProgress / 100) * 24)
const showcaseStreak = (() => {
  let current = 0
  for (let i = showcaseActivity.length - 1; i >= 0; i -= 1) {
    if (showcaseActivity[i] <= 0) break
    current += 1
  }
  let longest = 0
  let run = 0
  showcaseActivity.forEach((count) => {
    run = count > 0 ? run + 1 : 0
    longest = Math.max(longest, run)
  })
  return { current, longest }
})()

const showcaseTagColors: Record<string, string> = {
  work: 'var(--warning)',
  health: 'var(--success)',
  focus: 'var(--accent)',
  learn: 'var(--gold)',
  money: 'var(--bronze)',
}
const showcaseTags = (() => {
  const rows = [
    { name: 'Работа', key: 'work', total: 26 },
    { name: 'Здоровье', key: 'health', total: 16 },
    { name: 'Фокус', key: 'focus', total: 13 },
    { name: 'Учёба', key: 'learn', total: 9 },
    { name: 'Деньги', key: 'money', total: 7 },
  ]
  const taggedTotal = rows.reduce((sum, row) => sum + row.total, 0)
  const max = Math.max(...rows.map((row) => row.total))
  return rows.map((row) => ({
    ...row,
    color: showcaseTagColors[row.key],
    share: Math.round((row.total / taggedTotal) * 100),
    bar: Math.max(8, Math.round((row.total / max) * 100)),
  }))
})()

const showcasePresets = [
  { key: 'focus', label: 'Фокус', minutes: 25, icon: Target, color: 'var(--accent)' },
  { key: 'short', label: 'Пауза', minutes: 5, icon: Coffee, color: 'var(--warning)' },
  { key: 'long', label: 'Отдых', minutes: 15, icon: Timer, color: 'var(--success)' },
]

const showcaseFocusLeft = 18 * 60 + 40
const showcaseFocusProgress = 1 - showcaseFocusLeft / (25 * 60)
const showcaseFocusLabel = `${String(Math.floor(showcaseFocusLeft / 60)).padStart(2, '0')}:${String(
  showcaseFocusLeft % 60
).padStart(2, '0')}`
const showcaseRingTicks = Array.from({ length: 56 }, (_, index) => ({
  index,
  angle: index * (360 / 56),
  active: index < Math.round(showcaseFocusProgress * 56),
}))

const showcaseCalls = [
  {
    key: 'widgets',
    text: 'виджеты',
    side: 'left',
    top: '14%',
    tilt: '-4deg',
    at: 0.3,
    lead: 'M2 34C16 30 30 20 34 12c2-6-6-8-7-1-1 9 15 15 33 10 10-3 18-7 26-11M78 3l10 6-9 6',
  },
  {
    key: 'analytics',
    text: 'аналитика',
    side: 'right',
    top: '50%',
    tilt: '3deg',
    at: 0.93,
    lead: 'M2 12c18 8 38 16 56 14 12-2 20-8 28-14M77 6l10 5-9 7',
  },
  {
    key: 'personal',
    text: 'ваш ритм',
    side: 'left',
    top: '74%',
    tilt: '-2deg',
    at: 0.56,
    lead: 'M2 30c14 4 26-2 32-12 3-5-4-8-6-2-3 9 10 18 28 16 10-1 18-5 26-10M73 15l10 6-9 8',
  },
]
const showcaseTableCalls = showcaseCalls.filter((call) => call.side !== 'phone')

async function goToAuth(): Promise<void> {
  onboardingStore.markAsSeen()
  await nextTick()
  await navigateTo('/auth')
}

async function goToRegister(): Promise<void> {
  onboardingStore.markAsSeen()
  await nextTick()
  await navigateTo('/register')
}

async function startDemo(): Promise<void> {
  onboardingStore.markAsSeen()
  await nextTick()
  accessStore.startDemo()
  void seedDemoWorkspaceIfNeeded().finally(() => {
    window.location.assign('/')
  })
}

onMounted(() => {
  document.documentElement.classList.add('is-onboarding')
  window.addEventListener('keydown', onKeydown)

  const root = rootRef.value
  if (!root) return

  const glowCanvas = root.querySelector<HTMLCanvasElement>('.hero__canvas')
  if (glowCanvas) {
    void mountHeroGlow(glowCanvas, { reduceMotion: prefersReduced }).then((handle) => {
      glowHandle = handle
    })
  }

  root
    .querySelectorAll<HTMLCanvasElement>('.section-glow--canvas canvas')
    .forEach((canvas) => {
      void mountDayGlow(canvas, { reduceMotion: prefersReduced }).then((handle) => {
        if (handle) dayGlowHandles.push(handle)
      })
    })

  layoutFlowWire()
  if (prefersReduced) {
    window.requestAnimationFrame(layoutFlowWire)
    return
  }

  const gsap = useGSAP()
  gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, MotionPathPlugin)
  matchMediaController = gsap.matchMedia()

  ScrollTrigger.addEventListener('refreshInit', holdScrollAnchor)
  ScrollTrigger.addEventListener('refresh', restoreScrollAfterRefresh)
  window.addEventListener('resize', holdScrollAnchor, { capture: true, passive: true })
  window.addEventListener('wheel', releaseScrollAnchor, { passive: true })
  window.addEventListener('touchstart', releaseScrollAnchor, { passive: true })
  window.addEventListener('pointerdown', releaseScrollAnchor, { passive: true })

  const showcase = root.querySelector<HTMLElement>('.showcase')
  const flow = root.querySelector<HTMLElement>('.flow')
  const flowWires = flow ? [...flow.querySelectorAll<SVGPathElement>('[data-flow-wire]')] : []
  const flowHeads = flow ? [...flow.querySelectorAll<SVGCircleElement>('[data-flow-head]')] : []
  const rule = root.querySelector<HTMLElement>('.rule')

  const FIT_FLOOR = 0.8

  function consentReserve(): number {
    const panel = document.querySelector<HTMLElement>('.consent__panel')
    if (!panel) return 0
    const rect = panel.getBoundingClientRect()
    if (rect.height <= 0 || rect.top >= window.innerHeight) return 0
    const bottomInset = Number.parseFloat(getComputedStyle(panel).bottom) || 0
    return Math.max(0, Math.ceil(Math.max(rect.height, panel.offsetHeight) + bottomInset))
  }

  function fitScene(inner: HTMLElement | null, section: HTMLElement | null): number {
    if (!inner || !section) return 1
    section.style.setProperty('--scene-bottom-reserve', `${consentReserve()}px`)
    inner.style.removeProperty('--scene-fit')
    const natural = inner.offsetHeight
    if (!natural) return 1
    const cs = getComputedStyle(section)
    const padStart = Number.parseFloat(cs.paddingBlockStart) || 0
    const padEnd = Number.parseFloat(cs.paddingBlockEnd) || 0
    const needed = (window.innerHeight - padStart - padEnd) / natural
    const fit = Math.min(1, Math.max(FIT_FLOOR, needed))
    inner.style.setProperty('--scene-fit', String(fit))
    const rect = inner.getBoundingClientRect()
    const over = rect.bottom - (window.innerHeight - padEnd)
    if (over > 1 && rect.height > 0) {
      inner.style.setProperty(
        '--scene-fit',
        String(Math.max(FIT_FLOOR, (fit * Math.max(0, rect.height - 2 * over)) / rect.height)),
      )
    }
    return needed
  }

  function evalCompactTier(
    inner: HTMLElement | null,
    section: HTMLElement | null,
    badgePass: boolean,
  ): number {
    if (!inner || !section) return 1
    inner.classList.remove('is-fit-compact', 'is-fit-compact-2')
    let needed = fitScene(inner, section)
    if (needed < FIT_FLOOR) {
      inner.classList.add('is-fit-compact')
      needed = fitScene(inner, section)
    }
    if (badgePass && needed < FIT_FLOOR) {
      inner.classList.add('is-fit-compact-2')
      needed = fitScene(inner, section)
    }
    return needed
  }

  function evalShowcaseTier(inner: HTMLElement | null, section: HTMLElement | null): number {
    if (!inner || !section) return 1
    inner.classList.remove('is-fit-axis-sparse', 'is-fit-axis-bare')
    let needed = fitScene(inner, section)
    if (needed < 0.9) {
      inner.classList.add('is-fit-axis-sparse')
      needed = fitScene(inner, section)
      if (needed < FIT_FLOOR) {
        inner.classList.add('is-fit-axis-bare')
        needed = fitScene(inner, section)
      }
    }
    return needed
  }

  function releaseScene(inner: HTMLElement | null, section?: HTMLElement | null): void {
    if (inner) {
      inner.style.removeProperty('--scene-fit')
      inner.classList.remove(
        'is-fit-compact',
        'is-fit-compact-2',
        'is-fit-axis-sparse',
        'is-fit-axis-bare',
      )
    }
    section?.style.removeProperty('--scene-bottom-reserve')
  }

  function createPinnableScene(config: {
    section: HTMLElement
    getInner: () => HTMLElement | null
    evalTier: (inner: HTMLElement | null, section: HTMLElement | null) => number
    mountPin: (onSceneRefresh: () => void) => () => void
    staticFallback: () => () => void
  }): () => void {
    let cleanup: (() => void) | null = null
    let mode: 'none' | 'pin' | 'static' = 'none'
    let queued = false

    const schedule = (): void => {
      if (queued) return
      queued = true
      window.setTimeout(() => apply(true), 0)
    }

    function apply(structural: boolean): void {
      queued = false
      const inner = config.getInner()
      const needed = config.evalTier(inner, config.section)
      const wantPin = needed >= FIT_FLOOR
      if (mode !== 'none' && wantPin === (mode === 'pin')) {
        if (!wantPin) releaseScene(inner, config.section)
        return
      }
      if (!structural) {
        schedule()
        return
      }
      cleanup?.()
      cleanup = null
      if (wantPin) {
        mode = 'pin'
        cleanup = config.mountPin(() => apply(false))
      } else {
        mode = 'static'
        releaseScene(inner, config.section)
        cleanup = config.staticFallback()
      }
    }

    const onResize = (): void => apply(true)

    apply(true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      cleanup?.()
      cleanup = null
      mode = 'none'
      releaseScene(config.getInner(), config.section)
    }
  }

  function registerFlowPinned(): (() => void) | undefined {
    if (!flow || !flowWires.length) return
    return createPinnableScene({
      section: flow,
      getInner: () => flow.querySelector<HTMLElement>('.flow__inner'),
      evalTier: (inner, section) => evalCompactTier(inner, section, false),
      mountPin: (onSceneRefresh) => {
        const ctx = gsap.context(() => mountFlowPin(onSceneRefresh))
        return () => ctx.revert()
      },
      staticFallback: () => {
        const ctx = gsap.context(() => registerFlowFallback())
        return () => ctx.revert()
      },
    })
  }

  function mountFlowPin(onSceneRefresh: () => void): void {
    if (!flow) return
    layoutFlowWire()

    gsap.from('[data-flow-title]', {
      opacity: 0,
      y: 24,
      duration: 0.5,
      ease: 'power2.out',
      scrollTrigger: { trigger: flow, start: 'top 72%', once: true },
    })

    const tl = gsap
      .timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: flow,
          start: 'top top',
          end: '+=90%',
          pin: true,
          scrub: 0.7,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onRefresh: () => {
            layoutFlowWire()
            onSceneRefresh()
          },
        },
      })
      .from('[data-flow-card="goal"] [data-flow-anchor="out"]', { opacity: 0, scale: 0, duration: 0.04, ease: 'back.out(2)' }, 0.14)

    const step = 0.19
    const start = 0.2
    const draw = 0.15

    flowWires.forEach((wire, index) => {
      const at = start + index * step
      tl.fromTo(wire, { drawSVG: '0%' }, { drawSVG: '100%', duration: draw, ease: 'power1.inOut' }, at)

      const head = flowHeads[index]
      if (head) {
        const path = { path: wire, align: wire, alignOrigin: [0.5, 0.5] as [number, number] }
        tl
          .fromTo(
            head,
            { opacity: 1, motionPath: { ...path, start: 0, end: 0 } },
            { opacity: 1, motionPath: { ...path, start: 0, end: 1 }, duration: draw, ease: 'power1.inOut' },
            at,
          )
          .to(head, { opacity: 0, scale: 0.3, duration: 0.03 }, at + draw)
      }

      const stage = `[data-flow-card="stage"][data-flow-stage="${index}"]`
      tl
        .from(`${stage} [data-flow-anchor="in"]`, { opacity: 0, scale: 0, duration: 0.04, ease: 'back.out(2)' }, at + draw - 0.02)
        .from(stage, { opacity: 0, x: 80, duration: 0.16, ease: 'power3.out' }, at + draw - 0.01)
    })

    const last = start + (flowWires.length - 1) * step
    tl.from('[data-flow-note]', { opacity: 0, y: 16, duration: 0.12 }, last + draw + 0.14)
  }

  function registerFlowFallback(): void {
    if (!flow) return
    const inner = flow.querySelector<HTMLElement>('.flow__inner')
    releaseScene(inner, flow)
    layoutFlowWire()

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: flow, start: 'top 88%', once: true },
    })

    tl.from('[data-flow-title]', { opacity: 0, y: 24, duration: 0.5, ease: 'power2.out' }, 0)
    tl.from('[data-flow-card="goal"] [data-flow-anchor="out"]', {
      opacity: 0,
      scale: 0,
      duration: 0.3,
      ease: 'back.out(2)',
    }, 0.35)

    const start = 0.7
    const step = 0.72
    const draw = 0.55

    flowWires.forEach((wire, index) => {
      const at = start + index * step
      tl.fromTo(wire, { drawSVG: '0%' }, { drawSVG: '100%', duration: draw, ease: 'power1.inOut' }, at)

      const head = flowHeads[index]
      if (head) {
        const path = { path: wire, align: wire, alignOrigin: [0.5, 0.5] as [number, number] }
        tl
          .fromTo(
            head,
            { opacity: 1, motionPath: { ...path, start: 0, end: 0 } },
            { opacity: 1, motionPath: { ...path, start: 0, end: 1 }, duration: draw, ease: 'power1.inOut' },
            at,
          )
          .to(head, { opacity: 0, scale: 0.3, duration: 0.12 }, at + draw)
      }

      const stage = `[data-flow-card="stage"][data-flow-stage="${index}"]`
      tl
        .from(`${stage} [data-flow-anchor="in"]`, { opacity: 0, scale: 0, duration: 0.3, ease: 'back.out(2)' }, at + draw - 0.06)
        .from(stage, { opacity: 0, x: 80, duration: 0.45, ease: 'power3.out' }, at + draw - 0.01)
    })

    const last = start + (flowWires.length - 1) * step
    tl.from('[data-flow-note]', { opacity: 0, y: 16, duration: 0.35 }, last + draw + 0.14)
  }

  function registerRulePinned(): (() => void) | undefined {
    if (!rule) return
    return createPinnableScene({
      section: rule,
      getInner: () => rule.querySelector<HTMLElement>('.rule__inner'),
      evalTier: (inner, section) => evalCompactTier(inner, section, true),
      mountPin: (onSceneRefresh) => {
        const ctx = gsap.context(() => mountRulePin(onSceneRefresh))
        return () => ctx.revert()
      },
      staticFallback: () => {
        let finalize: (() => void) | undefined
        const ctx = gsap.context(() => {
          finalize = registerRuleFallback()
        })
        let done = false
        return () => {
          if (!done) {
            done = true
            finalize?.()
          }
          ctx.revert()
        }
      },
    })
  }

  function mountRulePin(onSceneRefresh: () => void): void {
    if (!rule) return

    ruleDayCount.value = 0
    ruleArchivedCount.value = 0
    ruleScrubbing.value = true

    gsap.from('[data-rule-title]', {
      opacity: 0,
      y: 24,
      duration: 0.5,
      ease: 'power2.out',
      scrollTrigger: { trigger: rule, start: 'top 72%', once: true },
    })

    gsap
      .timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: rule,
          start: 'top top',
          end: '+=120%',
          pin: true,
          scrub: 0.7,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => syncRuleScene(self.progress),
          onRefresh: (self) => {
            syncRuleScene(self.progress)
            onSceneRefresh()
          },
        },
      })
      .from(
        '[data-rule-slot] .rule-card',
        { opacity: 0, y: -18, scale: 0.96, duration: 0.1, ease: 'power3.out', stagger: 0.07 },
        0.04,
      )
      .fromTo('[data-rule-halo]', { opacity: 0, scale: 0.4 }, { opacity: 0.9, scale: 1, duration: 0.05, ease: 'back.out(2)' }, 0.44)
      .to('[data-rule-halo]', { opacity: 0, scale: 1.8, duration: 0.09, ease: 'power2.out' }, 0.49)
      .to('[data-rule-slot="3"] .rule-card', { opacity: 0, y: 24, scale: 0.9, duration: 0.12, ease: 'power2.in' }, 0.5)
      .fromTo(
        '[data-rule-shelf-card]',
        { opacity: 0, y: -30, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: 0.14, ease: 'power3.out' },
        0.58,
      )
      .from('[data-rule-dot]', { opacity: 0, y: 8, duration: 0.05, stagger: 0.03, ease: 'power2.out' }, 0.68)
      .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1.22, duration: 0.05, ease: 'power2.out' }, 0.72)
      .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1, duration: 0.07, ease: 'power2.inOut' }, 0.77)
      .from('[data-rule-note]', { opacity: 0, y: 16, duration: 0.1 }, 0.9)
  }

  function registerRuleFallback(): (() => void) | undefined {
    if (!rule) return
    releaseScene(rule.querySelector<HTMLElement>('.rule__inner'), rule)
    ruleDayCount.value = 0
    ruleArchivedCount.value = 0
    ruleScrubbing.value = true

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      onUpdate() {
        syncRuleScene(this.progress())
      },
      onComplete() {
        ruleScrubbing.value = false
      },
      timeScale: 1 / 3,
      scrollTrigger: { trigger: rule, start: 'top 88%', once: true },
    })

    tl.from('[data-rule-title]', { opacity: 0, y: 24, duration: 0.16, ease: 'power2.out' }, 0)
      .from(
        '[data-rule-slot] .rule-card',
        { opacity: 0, y: -18, scale: 0.96, duration: 0.1, ease: 'power3.out', stagger: 0.07 },
        0.04,
      )
      .fromTo('[data-rule-halo]', { opacity: 0, scale: 0.4 }, { opacity: 0.9, scale: 1, duration: 0.05, ease: 'back.out(2)' }, 0.44)
      .to('[data-rule-halo]', { opacity: 0, scale: 1.8, duration: 0.09, ease: 'power2.out' }, 0.49)
      .to('[data-rule-slot="3"] .rule-card', { opacity: 0, y: 24, scale: 0.9, duration: 0.12, ease: 'power2.in' }, 0.5)
      .fromTo(
        '[data-rule-shelf-card]',
        { opacity: 0, y: -30, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: 0.14, ease: 'power3.out' },
        0.58,
      )
      .from('[data-rule-dot]', { opacity: 0, y: 8, duration: 0.05, stagger: 0.03, ease: 'power2.out' }, 0.68)
      .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1.22, duration: 0.05, ease: 'power2.out' }, 0.72)
      .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1, duration: 0.07, ease: 'power2.inOut' }, 0.77)
      .from('[data-rule-note]', { opacity: 0, y: 16, duration: 0.1 }, 0.9)

    return () => {
      ruleDayCount.value = 2
      ruleArchivedCount.value = 1
      ruleScrubbing.value = false
    }
  }

  function registerShowcaseCompact(): void {
    releaseScene(root?.querySelector<HTMLElement>('.showcase__inner') ?? null, showcase)
    gsap.utils.toArray<HTMLElement>('[data-showcase-card]', root).forEach((card, index) => {
      gsap.from(card, {
        opacity: 0,
        y: 48,
        rotation: index % 2 === 0 ? -6 : 6,
        scale: 0.92,
        duration: 0.6,
        ease: 'power3.out',
        scrollTrigger: { trigger: card, start: 'top 90%', once: true },
      })
    })

    gsap.utils.toArray<HTMLElement>('[data-showcase-legend]', root).forEach((legend) => {
      gsap.from(Array.from(legend.children), {
        opacity: 0,
        y: 16,
        duration: 0.45,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: { trigger: legend, start: 'top 92%', once: true },
      })
    })
  }

  matchMediaController.add('(prefers-reduced-motion: no-preference)', () => {
    const intro = gsap.timeline({ defaults: { ease: 'power3.out' } })

    intro
      .from('.hero__line-inner', {
        yPercent: 115,
        duration: 0.72,
        stagger: 0.07,
      })
      .from(
        '[data-hero]',
        { opacity: 0, y: 18, duration: 0.5, stagger: 0.05 },
        '-=0.4'
      )
      .from(
        '.stage',
        {
          opacity: 0,
          y: 26,
          duration: 0.62,
          ease: 'power2.out',
        },
        '-=0.35'
      )

    const hero = root.querySelector<HTMLElement>('.hero')
    const stage = root.querySelector<HTMLElement>('.hero__stage')
    const heroInner = root.querySelector<HTMLElement>('.hero__inner')
    const backdrop = root.querySelector<HTMLElement>('.hero__backdrop')

    if (hero && stage && heroInner && backdrop) {
      const heroRunway = (): number => Math.max(1, hero.offsetHeight)

      const shotScale = (): number => {
        const base = stage.offsetWidth
        if (!base) return 1
        return Math.min(1.62, Math.max(1, (window.innerWidth - 48) / base))
      }

      gsap
        .timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: hero,
            start: 'top top',
            end: () => `+=${heroRunway()}`,
            scrub: 0.35,
            invalidateOnRefresh: true,
            onUpdate: (self) => glowHandle?.setProgress(self.progress),
          },
        })
        .fromTo(
          stage,
          { scale: shotScale, transformOrigin: '50% 0%' },
          { scale: 1, duration: 1, ease: 'power2.out' },
          0
        )
        .to(backdrop, { y: heroRunway, duration: 1 }, 0)
        .to(heroInner, { y: -36, duration: 1, ease: 'power1.in' }, 0)
        .to(backdrop, { opacity: 0.55, duration: 0.7 }, 0.3)
    }


    registerTailReveals = () => {
      gsap.from(root.querySelector('[data-collab-reveal]'), {
        opacity: 0,
        y: 28,
        duration: 0.55,
        ease: 'power3.out',
        scrollTrigger: { trigger: '[data-collab-reveal]', start: 'top 88%', once: true },
      })

      gsap.utils.toArray<HTMLElement>('[data-handoff-reveal]', root).forEach((block, _index, all) => {
        const isLast = block === all[all.length - 1]
        gsap.from(block, {
          opacity: 0,
          y: 28,
          duration: 0.55,
          ease: 'power3.out',
          scrollTrigger: { trigger: block, start: isLast ? 'top bottom' : 'top 88%', once: true },
        })
      })

    }
  })

  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (max-width: 767px) and (min-height: 520px)',
    registerFlowPinned,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 1100px) and (min-height: 520px)',
    registerFlowPinned,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 1101px) and (min-height: 520px)',
    registerFlowPinned,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (max-width: 767px) and (max-height: 519px)',
    registerFlowFallback,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 1100px) and (max-height: 519px)',
    registerFlowFallback,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 1101px) and (max-height: 519px)',
    registerFlowFallback,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (max-width: 767px) and (min-height: 520px)',
    registerRulePinned,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 1100px) and (min-height: 520px)',
    registerRulePinned,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 1101px) and (min-height: 520px)',
    registerRulePinned,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (max-width: 767px) and (max-height: 519px)',
    registerRuleFallback,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 1100px) and (max-height: 519px)',
    registerRuleFallback,
  )
  matchMediaController.add(
    '(prefers-reduced-motion: no-preference) and (min-width: 1101px) and (max-height: 519px)',
    registerRuleFallback,
  )

  matchMediaController.add('(min-width: 1101px) and (min-height: 520px)', () => {
    if (!showcase) return
    return createPinnableScene({
      section: showcase,
      getInner: () => showcase.querySelector<HTMLElement>('.showcase__inner'),
      evalTier: evalShowcaseTier,
      mountPin: (onSceneRefresh) => {
        const ctx = gsap.context(() => mountShowcasePin(onSceneRefresh))
        return () => ctx.revert()
      },
      staticFallback: () => {
        const ctx = gsap.context(() => registerShowcaseCompact())
        return () => ctx.revert()
      },
    })
  })

  function mountShowcasePin(onSceneRefresh: () => void): void {
    if (!showcase) return
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: showcase,
        start: 'top top',
        end: '+=180%',
        pin: true,
        scrub: 0.7,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onRefresh: () => onSceneRefresh(),
      },
    })
    tl.from(
      '[data-showcase-card="activity"]',
      { opacity: 0, x: -120, y: -260, rotation: -10, scale: 0.86, duration: 0.13, ease: 'power3.out' },
      0.03,
    )
      .from(
        '[data-showcase-card="session"]',
        { opacity: 0, x: -360, y: -120, rotation: 14, scale: 0.86, duration: 0.13, ease: 'power3.out' },
        0.16,
      )
      .from(
        '[data-showcase-card="heat"]',
        { opacity: 0, x: 400, y: -160, rotation: -12, scale: 0.86, duration: 0.13, ease: 'power3.out' },
        0.29,
      )
      .from(
        '[data-showcase-card="habits"]',
        { opacity: 0, x: -340, y: 300, rotation: 10, scale: 0.86, duration: 0.13, ease: 'power3.out' },
        0.42,
      )
      .from(
        '[data-showcase-card="modes"]',
        { opacity: 0, x: -220, y: 340, rotation: -14, scale: 0.86, duration: 0.13, ease: 'power3.out' },
        0.55,
      )
      .from(
        '[data-showcase-card="hours"]',
        { opacity: 0, x: 360, y: 260, rotation: 12, scale: 0.86, duration: 0.13, ease: 'power3.out' },
        0.67,
      )
      .from(
        '[data-showcase-card="tags"]',
        { opacity: 0, x: 300, y: 340, rotation: -8, scale: 0.86, duration: 0.13, ease: 'power3.out' },
        0.79,
      )

    showcaseTableCalls.forEach((call) => {
      const node = `[data-showcase-call="${call.key}"]`
      tl.from(node, { opacity: 0, y: 18, duration: 0.05, ease: 'power2.out' }, call.at)
      tl.from(
        `${node} path`,
        { strokeDashoffset: 1, duration: 0.07, ease: 'power1.inOut' },
        call.at + 0.01,
      )
    })

    tl.from('.schip', { opacity: 0, y: 14, duration: 0.05, stagger: 0.16, ease: 'power2.out' }, 0.3)
  }

  matchMediaController.add('(max-width: 1100px)', registerShowcaseCompact)
  matchMediaController.add('(min-width: 1101px) and (max-height: 519px)', registerShowcaseCompact)

  registerTailReveals?.()

  const refresh = (): void => {
    layoutFlowWire()
    ScrollTrigger.refresh()
  }
  window.addEventListener('resize', layoutFlowWire)
  window.requestAnimationFrame(refresh)
  if (document.fonts) document.fonts.ready.then(refresh).catch(() => {})

  Promise.all(
    gsap.utils.toArray<HTMLImageElement>('img', root).map((image) =>
      image.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            image.addEventListener('load', () => resolve(), { once: true })
            image.addEventListener('error', () => resolve(), { once: true })
          })
    )
  ).then(refresh)
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('is-onboarding')
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', layoutFlowWire)
  glowHandle?.dispose()
  glowHandle = null
  dayGlowHandles.forEach((handle) => handle.dispose())
  dayGlowHandles.length = 0
  ScrollTrigger.removeEventListener('refreshInit', holdScrollAnchor)
  ScrollTrigger.removeEventListener('refresh', restoreScrollAfterRefresh)
  window.removeEventListener('resize', holdScrollAnchor, { capture: true })
  window.removeEventListener('wheel', releaseScrollAnchor)
  window.removeEventListener('touchstart', releaseScrollAnchor)
  window.removeEventListener('pointerdown', releaseScrollAnchor)
  releaseScrollAnchor()
  matchMediaController?.revert()
  registerTailReveals = null
  $lenis.destroyLenis(LENIS_ID)
})
</script>

<template>
  <Lenis id="onboarding-lenis" :options="lenisOptions" :on-scroll="onLenisScroll">
    <div ref="rootRef" class="landing" data-no-drag-scroll>
      <a class="skip-link" href="#main">Перейти к содержимому</a>

      <header class="nav" :class="{ 'is-scrolled': scrolled }">
        <div class="nav__inner shell">
          <a class="nav__brand" href="#top" @click.prevent="scrollToSection('top')">
            <img src="/favicon.svg" alt="" width="26" height="26" />
            <span>COF Board</span>
          </a>

          <div class="nav__actions">
            <AppButton variant="secondary" class="nav__login" type="button" @click="goToAuth">
              Войти
            </AppButton>
            <AppButton variant="primary" class="nav__demo" type="button" @click="startDemo">
              Попробовать
            </AppButton>
            <ThemeToggleButton class="nav__theme" />
            <button
              class="nav__burger"
              type="button"
              :aria-expanded="menuOpen"
              aria-controls="landing-menu"
              :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'"
              @click="toggleMenu"
            >
              <X v-if="menuOpen" :size="20" aria-hidden="true" />
              <MenuIcon v-else :size="20" aria-hidden="true" />
            </button>
          </div>
        </div>

        <Teleport to="body">
          <Transition name="menu">
            <div
              v-if="menuOpen"
              id="landing-menu"
              class="nav__panel"
              role="dialog"
              aria-modal="true"
              aria-label="Меню"
            >
              <button
                ref="menuCloseRef"
                class="nav__panel-close"
                type="button"
                aria-label="Закрыть меню"
                @click="closeMenuAndRestoreFocus"
              >
                <X :size="20" aria-hidden="true" />
              </button>
              <div class="nav__panel-actions">
                <AppButton variant="secondary" type="button" @click="goToAuth">
                  Войти
                </AppButton>
                <AppButton variant="primary" type="button" @click="startDemo">
                  Попробовать демо
                </AppButton>
              </div>
            </div>
          </Transition>
        </Teleport>
      </header>

      <main id="main" class="landing__main" tabindex="-1">
        <section id="top" class="hero" aria-labelledby="hero-title">
          <div class="hero__backdrop" aria-hidden="true">
            <canvas class="hero__canvas"></canvas>
          </div>

          <div class="shell hero__inner">
            <h1 id="hero-title" class="hero__title">
              <span class="hero__line">
                <span class="hero__line-inner">От цели</span>
              </span>
              <span class="hero__line">
                <span class="hero__line-inner">до плана на доске</span>
              </span>
            </h1>

            <p class="hero__lead" data-hero>
              Опишите цель одной фразой — агент разложит её на этапы и задачи.
              Планируйте в браузере на компьютере, отмечайте с телефона.
            </p>

            <div class="hero__actions" data-hero>
              <AppButton
                variant="primary"
                class="hero__cta"
                type="button"
                @click="startDemo"
              >
                Попробовать демо
                <ArrowRight :size="16" aria-hidden="true" />
              </AppButton>
              <AppButton
                variant="secondary"
                class="hero__cta hero__cta--quiet"
                type="button"
                @click="goToRegister"
              >
                Создать аккаунт
              </AppButton>
            </div>
          </div>

          <div class="shell hero__stage">
            <div class="stage">
              <div class="hero-shot">
                <picture>
                  <img
                    src="/images/onboarding/board-preview-1440.jpg"
                    alt="Доска COF Board: цель, ветки, этапы и задачи"
                    width="1440"
                    height="900"
                    fetchpriority="high"
                    decoding="async"
                  />
                </picture>
              </div>
            </div>
          </div>
        </section>

        <section id="flow" class="flow" aria-labelledby="flow-title">
          <div class="shell flow__inner">
            <h2 id="flow-title" class="flow__title section-title" data-flow-title>
              Этапы и задачи внутри цели
            </h2>


            <div ref="flowRailRef" class="flow__rail">
              <svg class="flow__svg" aria-hidden="true" focusable="false">
                <template v-for="(stage, index) in flowStages" :key="stage.id">
                  <path class="flow__track" :data-flow-path="index" />
                  <path class="flow__wire" :data-flow-path="index" :data-flow-wire="index" />
                  <circle class="flow__head" :data-flow-head="index" r="5" cx="0" cy="0" />
                </template>
              </svg>

              <article
                class="fnode fnode--branch"
                :class="{ 'is-expanded': flowPinned[flowGoal.id] }"
                data-flow-card="goal"
              >
                <div class="fnode__main">
                  <div class="fnode__head">
                    <span class="fnode__icon" aria-hidden="true">
                      <PhTarget :size="18" />
                    </span>
                    <span class="fnode__marker" aria-hidden="true"></span>
                  </div>
                  <div class="fnode__title-row">
                    <h3 class="fnode__title">{{ flowGoal.title }}</h3>
                    <button
                      type="button"
                      class="fnode__chev"
                      :aria-expanded="Boolean(flowPinned[flowGoal.id])"
                      aria-label="Подробности цели"
                      @click="toggleFlowNode(flowGoal.id)"
                    >
                      <ChevronDown :size="16" aria-hidden="true" />
                    </button>
                  </div>
                  <div class="fnode__foot">
                    <span class="fnode__dashes" aria-hidden="true">
                      <i
                        v-for="n in flowGoal.total"
                        :key="n"
                        :class="{ 'is-filled': n <= flowGoal.done }"
                      ></i>
                    </span>
                    <span class="fnode__count">{{ flowGoal.total }} задач</span>
                  </div>
                </div>

                <div class="fnode__details">
                  <section class="fnode__detail">
                    <h4 class="fnode__detail-label">Описание</h4>
                    <p class="fnode__detail-text">{{ flowGoal.description }}</p>
                  </section>
                </div>

                <span
                  class="fnode__handle fnode__handle--out"
                  data-flow-anchor="out"
                  aria-hidden="true"
                ></span>
              </article>

              <div class="flow__stages">
                <article
                  v-for="(stage, index) in flowStages"
                  :key="stage.id"
                  class="fnode fnode--milestone"
                  :class="{ 'is-expanded': flowPinned[stage.id] }"
                  :data-flow-stage="index"
                  data-flow-card="stage"
                >
                  <div class="fnode__main">
                    <div class="fnode__head">
                      <span class="fnode__icon" aria-hidden="true">
                        <component :is="stage.icon" :size="18" />
                      </span>
                      <span class="fnode__marker" aria-hidden="true"></span>
                    </div>
                    <div class="fnode__title-row">
                      <h3 class="fnode__title">{{ stage.title }}</h3>
                      <button
                        type="button"
                        class="fnode__chev"
                        :aria-expanded="Boolean(flowPinned[stage.id])"
                        aria-label="Подробности этапа"
                        @click="toggleFlowNode(stage.id)"
                      >
                        <ChevronDown :size="16" aria-hidden="true" />
                      </button>
                    </div>
                    <div class="fnode__foot">
                      <span class="fnode__dashes" aria-hidden="true">
                        <i
                          v-for="n in stage.total"
                          :key="n"
                          :class="{ 'is-filled': n <= stage.done }"
                        ></i>
                      </span>
                      <span class="fnode__count">{{ stage.done }} / {{ stage.total }} задач</span>
                    </div>
                  </div>

                  <div class="fnode__details">
                    <section class="fnode__detail">
                      <h4 class="fnode__detail-label">Описание</h4>
                      <p class="fnode__detail-text">{{ stage.description }}</p>
                    </section>
                  </div>

                  <span
                    class="fnode__handle fnode__handle--in"
                    data-flow-anchor="in"
                    aria-hidden="true"
                  ></span>
                  <span
                    class="fnode__handle fnode__handle--out"
                    data-flow-anchor="out"
                    aria-hidden="true"
                  ></span>
                </article>
              </div>
            </div>

            <p class="flow__note" data-flow-note>
              Поставьте цель, разбейте на этапы, привяжите задачи — или попросите агента.
            </p>
          </div>
        </section>

        <section id="rule" class="rule" aria-labelledby="rule-title">
          <div class="shell rule__inner">
            <h2 id="rule-title" class="rule__title section-title" data-rule-title>Три слота и архив</h2>

            <div class="rule__board">
              <div class="rule__grid">
                <div
                  v-for="horizon in ruleHorizons"
                  :key="horizon.title"
                  class="rule-col"
                  :class="{ 'rule-col--live': horizon.live, 'rule-col--quiet': !horizon.live }"
                  :aria-hidden="horizon.live ? undefined : 'true'"
                >
                  <div class="rule-col__head">
                    <div class="rule-col__title-row">
                      <h3 class="rule-col__title">{{ horizon.title }}</h3>
                      <span class="rule-col__info" aria-hidden="true">
                        <Info :size="12" />
                      </span>
                    </div>
                    <p class="rule-col__hint">
                      {{
                        horizon.live
                          ? `${ruleDayCount} из 3 активных`
                          : `${horizon.tasks.length} из 3 активных`
                      }}
                    </p>
                    <span
                      class="rule-col__add"
                      :class="{ 'is-limited': horizon.live ? ruleDayCount >= 3 : true }"
                    >
                      <Plus :size="16" aria-hidden="true" />
                    </span>

                    <span
                      v-if="horizon.live"
                      class="rule-col__tip"
                      :class="{ 'is-open': ruleScrubbing && ruleDayCount >= 3 && ruleArchivedCount === 0 }"
                      aria-hidden="true"
                    >
                      <span class="rule-col__tip-title">Лимит задач</span>
                      <span>{{ horizon.rule }}</span>
                    </span>
                  </div>

                  <div class="rule-col__slots">
                    <div
                      v-for="(task, index) in horizon.tasks"
                      :key="task.id"
                      class="rule-slot"
                      :data-rule-slot="horizon.live ? index + 1 : undefined"
                    >
                      <span class="rule-slot__ghost" aria-hidden="true">
                        <Plus :size="14" />
                      </span>

                      <article
                        class="rule-card"
                        :class="{ 'is-archived-out': isSlotCardInArchive(horizon, index) }"
                        :aria-hidden="isSlotCardInArchive(horizon, index) ? 'true' : undefined"
                      >
                        <div class="rule-card__head">
                          <h4 class="rule-card__title">{{ task.title }}</h4>
                          <span class="rule-card__badge" aria-hidden="true">{{ horizon.badge }}</span>
                        </div>

                        <div class="rule-card__tags" aria-hidden="true">
                          <span
                            v-for="tag in task.tags"
                            :key="tag.name"
                            class="rule-tag"
                            :style="{ '--tag-color': tag.color }"
                          >
                            <span class="rule-tag__dot"></span>
                            <span class="rule-tag__name">{{ tag.name }}</span>
                          </span>
                        </div>

                        <div class="rule-card__actions" aria-hidden="true">
                          <span class="rule-btn">
                            <Circle :size="16" />
                          </span>
                          <span class="rule-btn rule-btn--archive">
                            <Archive :size="14" />
                            <span
                              v-if="horizon.live && index === 2"
                              class="rule-halo"
                              data-rule-halo
                            ></span>
                          </span>
                        </div>
                      </article>
                    </div>
                  </div>
                </div>
              </div>

              <div class="rule-shelf">
                <div class="rule-shelf__head">
                  <h3 class="rule-col__title">Архив</h3>
                  <p class="rule-col__hint">{{ ruleArchivedCount }} в архиве</p>
                </div>

                <div class="rule-shelf__body">
                  <p v-if="ruleArchivedCount === 0" class="rule-shelf__empty" data-rule-shelf-empty>
                    В архиве пока нет задач.
                  </p>

                  <article class="rule-card rule-card--archived" data-rule-shelf-card>
                    <div class="rule-card__head">
                      <h4 class="rule-card__title">{{ ruleArchivedCard.title }}</h4>
                      <span class="rule-card__badge is-archive">
                        <span aria-hidden="true">{{ ruleArchivedCard.badge }}</span>
                        <span class="sr-only">{{ ruleArchivedCard.chipLabel }}</span>
                      </span>
                    </div>

                    <div class="rule-card__tags" aria-hidden="true">
                      <span
                        v-for="tag in ruleArchivedCard.tags"
                        :key="tag.name"
                        class="rule-tag"
                        :style="{ '--tag-color': tag.color }"
                      >
                        <span class="rule-tag__dot"></span>
                        <span class="rule-tag__name">{{ tag.name }}</span>
                      </span>
                    </div>

                    <div class="rule-card__actions" aria-hidden="true">
                      <span class="rule-dots">
                        <span
                          v-for="dot in ruleDots"
                          :key="dot.letter"
                          class="rule-dot"
                          :class="{ 'is-current': dot.letter === ruleArchivedCard.badge }"
                          data-rule-dot
                        >{{ dot.letter }}</span>
                      </span>
                      <span class="rule-btn rule-btn--restore">
                        <RotateCcw :size="14" />
                      </span>
                    </div>
                  </article>
                </div>
              </div>
            </div>

            <p class="rule__note" data-rule-note>
              Главное — на виду, остальное — в архив. Вернуть задачу можно
              одним нажатием, когда освободится место.
            </p>
          </div>
        </section>

        <section id="showcase" class="showcase" aria-labelledby="showcase-title">
          <div class="shell showcase__inner">
            <div class="showcase__intro">
              <h2 id="showcase-title" class="showcase__title section-title">Аналитика прогресса</h2>
            </div>

            <div class="showcase__table">
              <article class="showcase-card showcase-card--session" data-showcase-card="session">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Target :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Сессия</h3>
                      <p>25&nbsp;мин</p>
                    </div>
                  </div>
                </header>

                <div class="sc-timer">
                  <svg
                    viewBox="0 0 220 220"
                    class="sc-timer__ring"
                    role="img"
                    aria-label="Таймер фокуса"
                  >
                    <line
                      v-for="tick in showcaseRingTicks"
                      :key="tick.index"
                      x1="110"
                      y1="15"
                      x2="110"
                      y2="29"
                      :class="{ active: tick.active }"
                      :transform="`rotate(${tick.angle} 110 110)`"
                    />
                  </svg>
                  <div class="sc-timer__center">
                    <Target :size="20" aria-hidden="true" />
                    <strong>{{ showcaseFocusLabel }}</strong>
                    <span>идёт сессия</span>
                  </div>
                </div>
              </article>

              <article class="showcase-card showcase-card--activity" data-showcase-card="activity">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Activity :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Выполнения</h3>
                      <p>Сколько закрыто по дням периода</p>
                    </div>
                  </div>
                  <span class="scard__aside" :class="showcaseTrend.dir">{{ showcaseTrend.label }}</span>
                </header>

                <div class="sc-chart">
                  <div class="sc-chart__period" role="group" aria-label="Период">
                    <span
                      v-for="option in showcaseRangeOptions"
                      :key="option"
                      :class="{ active: option === showcaseRangeDays }"
                    >
                      {{ option }}д
                    </span>
                  </div>

                  <div class="sc-chart__frame">
                    <div class="sc-chart__plot">
                      <div class="sc-chart__grid" aria-hidden="true">
                        <span
                          v-for="(tick, index) in showcaseYTicks"
                          :key="`g-${index}`"
                          :style="{ bottom: `${tick.pct}%` }"
                        />
                      </div>
                      <div class="sc-chart__bars" role="img" aria-label="Столбчатый график выполнений за 14 дней">
                        <span v-for="(height, index) in showcaseBars" :key="index" class="sc-bar">
                          <span class="sc-bar__track">
                            <span class="sc-bar__fill" :style="{ '--h': `${height}%` }" />
                          </span>
                        </span>
                      </div>
                      <div class="sc-chart__y" aria-hidden="true">
                        <span
                          v-for="(tick, index) in showcaseYTicks"
                          :key="`y-${index}`"
                          :style="{ bottom: `${tick.pct}%` }"
                        >
                          {{ tick.value }}
                        </span>
                      </div>
                    </div>

                    <div class="sc-chart__x" aria-hidden="true">
                      <span v-for="tick in showcaseXTicks" :key="tick.label" :style="{ left: tick.left }">
                        {{ tick.label }}
                      </span>
                    </div>
                  </div>
                </div>
              </article>

              <article class="showcase-card showcase-card--heat" data-showcase-card="heat">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><CalendarDays :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Тепловая карта</h3>
                      <p>Плотность активности за 30 дней</p>
                    </div>
                  </div>
                </header>

                <div class="sc-heat" role="img" aria-label="Тепловая карта активности за 30 дней">
                  <span
                    v-for="(level, index) in showcaseHeat"
                    :key="index"
                    :class="['sc-heat__cell', `level-${level}`]"
                  />
                </div>

                <div class="sc-heat__foot">
                  <span class="sc-heat__hint"><strong>{{ showcaseActiveDays }}</strong>&nbsp;активных&nbsp;дней из&nbsp;30</span>
                  <span class="sc-heat__scale" aria-hidden="true">
                    <span
                      v-for="level in 5"
                      :key="level"
                      :class="['sc-heat__cell', `level-${level - 1}`]"
                    />
                  </span>
                </div>
              </article>

              <article class="showcase-card showcase-card--habits" data-showcase-card="habits">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Flame :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Привычки</h3>
                      <p>{{ showcaseHabitToday }}&nbsp;из&nbsp;{{ showcaseHabitTotal }} сегодня</p>
                    </div>
                  </div>
                </header>

                <div class="sc-hero__value">
                  <strong>{{ showcaseHabitToday }}</strong>
                  <span>закрыто</span>
                </div>

                <div class="sc-hero__ticks" role="img" :aria-label="`Прогресс ${showcaseHabitProgress}%`">
                  <span
                    v-for="tick in showcaseHabitTicks"
                    :key="tick"
                    :class="['sc-hero__tick', { on: tick <= showcaseHabitActive }]"
                  />
                </div>

                <p class="sc-hero__detail">
                  {{ showcaseHabitTotal - showcaseHabitToday }} ещё ждут
                </p>

                <div class="sc-hero__metrics">
                  <span class="sc-metric"><Zap :size="12" aria-hidden="true" /><strong>{{ showcaseAverage }}</strong> /день</span>
                  <span class="sc-metric"><Flame :size="12" aria-hidden="true" /><strong>{{ showcaseStreak.current }}</strong> стрик</span>
                  <span class="sc-metric"><Crown :size="12" aria-hidden="true" /><strong>{{ showcaseStreak.longest }}</strong> рекорд</span>
                </div>
              </article>

              <article class="showcase-card showcase-card--modes" data-showcase-card="modes">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Timer :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Режимы</h3>
                      <p>Пресеты и свой таймер</p>
                    </div>
                  </div>
                </header>

                <ul class="sc-modes">
                  <li
                    v-for="(preset, index) in showcasePresets"
                    :key="preset.key"
                    class="sc-mode"
                    :class="{ active: index === 0 }"
                    :style="{ '--mode-color': preset.color }"
                  >
                    <span class="sc-mode__index" aria-hidden="true"><component :is="preset.icon" :size="14" /></span>
                    <span class="sc-mode__copy">
                      <span class="sc-mode__label">{{ preset.label }}</span>
                      <em>мин</em>
                    </span>
                    <span class="sc-mode__value">{{ preset.minutes }}</span>
                  </li>
                </ul>
              </article>

              <article class="showcase-card showcase-card--hours" data-showcase-card="hours">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Clock :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Часы пик</h3>
                      <p>В какое время больше всего закрытий</p>
                    </div>
                  </div>
                </header>

                <div class="sc-hours" role="img" aria-label="Столбчатая диаграмма активности по часам">
                  <span v-for="hour in showcaseHours" :key="hour.label" class="sc-hour">
                    <span class="sc-hour__track">
                      <span class="sc-hour__fill" :style="{ height: `${hour.percent}%` }" />
                    </span>
                    <span class="sc-hour__label">{{ hour.label }}</span>
                  </span>
                </div>

                <p class="sc-hours__hint">
                  Пик активности: <strong>{{ showcaseHours[0]?.label }}</strong>
                </p>
              </article>

              <article class="showcase-card showcase-card--tags" data-showcase-card="tags">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Tags :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Теги</h3>
                      <p>Какие теги встречаются чаще</p>
                    </div>
                  </div>
                </header>

                <ul class="sc-tags">
                  <li v-for="tag in showcaseTags" :key="tag.key" class="sc-tag" :style="{ '--bar-color': tag.color }">
                    <span class="sc-tag__head">
                      <span class="sc-tag__swatch" :style="{ background: tag.color }" />
                      <strong class="sc-tag__name">{{ tag.name }}</strong>
                      <span class="sc-tag__count">{{ tag.total }}</span>
                      <span class="sc-tag__share">{{ tag.share }}%</span>
                    </span>
                    <span class="sc-tag__track">
                      <span class="sc-tag__fill" :style="{ width: `${tag.bar}%` }" />
                    </span>
                  </li>
                </ul>

                <p class="sc-tags__summary">
                  Преобладает <strong>{{ showcaseTags[0]?.name }}</strong> ·
                  {{ showcaseTags[0]?.share }}% · всего тегов: {{ showcaseTags.length }}
                </p>
              </article>

              <ul class="showcase__calls" data-showcase-legend aria-label="Что на столе">
                <li
                  v-for="call in showcaseTableCalls"
                  :key="call.key"
                  class="scall"
                  :class="`scall--${call.side}`"
                  :data-showcase-call="call.key"
                  :style="{ '--call-top': call.top, '--call-tilt': call.tilt }"
                >
                  <svg class="scall__arrow" viewBox="0 0 92 40" aria-hidden="true">
                    <path :d="call.lead" pathLength="1" />
                  </svg>
                  <span class="scall__text">{{ call.text }}</span>
                </li>
              </ul>
            </div>

            <ul class="schips" data-showcase-legend aria-label="Что на панели">
              <li
                v-for="call in showcaseCalls"
                :key="call.key"
                class="schip"
                :style="{ '--chip-tilt': call.tilt }"
              >
                {{ call.text }}
              </li>
            </ul>
          </div>
        </section>

        <section id="collab" class="collab" aria-labelledby="collab-title">
          <div class="shell collab__inner">
            <h2 id="collab-title" class="collab__title section-title" data-collab-reveal>Делайте вместе</h2>
            <CollabMotionBoard class="collab__board" />
          </div>
        </section>

        <section id="handoff" class="handoff" aria-labelledby="handoff-title" data-handoff>
          <span class="section-glow section-glow--canvas" aria-hidden="true">
            <canvas class="handoff__canvas"></canvas>
          </span>

          <div class="shell handoff__inner">
            <div class="handoff__head" data-handoff-reveal>
              <h2 id="handoff-title" class="handoff__title section-title">Планируйте по-крупному</h2>
            </div>

            <div class="handoff__frames">
              <figure class="handoff__frame handoff__frame--desk" data-handoff-reveal>
                <div class="device device--macbook">
                  <div class="device__hole">
                    <img
                      class="device__shot"
                      src="/images/onboarding/v2/board-map.jpg"
                      alt="Доска целей в браузере: цель, этапы и связанные задачи на одном холсте"
                      width="1200"
                      height="760"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <img
                    class="device__frame"
                    src="/images/onboarding/devices/macbook.png"
                    alt=""
                    aria-hidden="true"
                    width="1653"
                    height="949"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              </figure>

              <figure class="handoff__frame handoff__frame--phone" data-handoff-reveal>
                <div class="device device--iphone">
                  <div class="device__hole">
                    <img
                      class="device__shot"
                      src="/images/onboarding/tasks-preview-390.jpg"
                      alt="Задачи в мобильной версии: прогресс дня, список задач и навигация к фокусу, агенту и аналитике"
                      width="390"
                      height="844"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <img
                    class="device__frame"
                    src="/images/onboarding/devices/iphone.png"
                    alt=""
                    aria-hidden="true"
                    width="735"
                    height="1523"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              </figure>
            </div>

            <p class="handoff__note" data-handoff-reveal>
              Нативные приложения под iOS и Android пока в разработке.
            </p>
          </div>
        </section>

      </main>

      <footer class="footer">
        <div class="shell footer__inner">
          <nav class="footer__nav" aria-label="Ссылки в подвале">
            <NuxtLink to="/support">Поддержка</NuxtLink>
            <NuxtLink to="/terms">Условия</NuxtLink>
            <NuxtLink to="/privacy">Конфиденциальность</NuxtLink>
          </nav>

          <p class="footer__copy">© {{ year }} COF&nbsp;Board — проект Core&nbsp;of&nbsp;Life</p>
        </div>
      </footer>

      <AnalyticsConsent placement="landing" />
    </div>
  </Lenis>
</template>

<style scoped lang="scss">
.landing {
  --content-max: 1200px;

  --section-pad-block: clamp(var(--space-10), 8vw, var(--space-16));
  --section-gap: var(--space-5);

  position: relative;
  min-block-size: 100vh;
  padding-block-start: var(--space-14);
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: var(--font-sans);

  @media (min-width: 768px) {
    padding-block-start: var(--space-16);
  }

  img {
    -webkit-user-drag: none;
  }
}

.shell {
  inline-size: min(
    calc(100% - 2 * clamp(var(--space-4), 4vw, var(--space-8))),
    var(--content-max)
  );
  margin-inline: auto;
}

.section-title {
  margin: 0;
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: normal;
  line-height: var(--heading-display-leading);
  text-align: center;
  justify-self: stretch;
}

.section-glow {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: min(720px, 100%);
  z-index: -1;
  pointer-events: none;
}

.skip-link {
  position: fixed;
  inset-block-start: calc(-1 * var(--space-16));
  inset-inline-start: var(--space-3);
  z-index: var(--z-tooltip);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-full);
  background: var(--color-surface-3);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  transition: inset-block-start var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    inset-block-start: var(--space-3);
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.nav {
  position: fixed;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: var(--z-sticky);
  border-block-end: 1px solid transparent;
  --nav-glass-filter: var(--glass-filter);
  background: color-mix(in srgb, var(--color-bg) 22%, transparent);
  -webkit-backdrop-filter: var(--nav-glass-filter);
  backdrop-filter: var(--nav-glass-filter);
  transition:
    background var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard);

  &.is-scrolled {
    border-block-end-color: var(--ui-border-color);
    background: color-mix(in srgb, var(--color-bg) 85%, transparent);
    box-shadow: var(--shadow-sm);
  }
}

html:not(.light-theme) .nav {
  --nav-glass-filter: var(--glass-filter) brightness(0.72);

  &.is-scrolled {
    background: color-mix(in srgb, var(--color-bg) 85%, transparent);
  }
}

.nav__inner {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-block-size: var(--space-16);
}

.nav__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-block-size: var(--touch-target);
  border-radius: var(--radius-full);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.02em;
  text-decoration: none;

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  img {
    display: block;
    border-radius: var(--radius-sm);
  }
}

.nav__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-inline-start: auto;
}

.nav__login {
  color: var(--color-text-secondary);
}

.nav__actions .nav__login,
.nav__actions .nav__demo {
  inline-size: auto;
  min-block-size: var(--touch-target);
  padding-inline: var(--space-4);
}

.nav__theme.nav__theme {
  width: var(--touch-target);
  height: var(--touch-target);
  border-radius: var(--radius-full);
  box-shadow: none;
}

.nav__burger {
  display: none;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.nav__panel {
  @include glass;
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  inline-size: 100%;
  padding-block: calc(env(safe-area-inset-top, 0px) + var(--space-6))
    calc(env(safe-area-inset-bottom, 0px) + var(--space-6));
  padding-inline: max(var(--space-4), env(safe-area-inset-left, 0px))
    max(var(--space-4), env(safe-area-inset-right, 0px));
  border: none;
  border-radius: 0;
  background-color: var(--glass-surface-strong);
}

.nav__panel-close {
  position: absolute;
  inset-block-start: calc(env(safe-area-inset-top, 0px) + var(--space-3));
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.nav__panel-actions {
  display: grid;
  gap: var(--space-3);
  inline-size: 100%;
  max-inline-size: 420px;
  margin-inline: auto;
}

.menu-enter-active,
.menu-leave-active {
  transition: opacity var(--duration-fast) var(--ease-standard);
}

.menu-enter-from,
.menu-leave-to {
  opacity: 0;
}

.menu-enter-active .nav__panel-actions,
.menu-leave-active .nav__panel-actions {
  transition: transform var(--duration-fast) var(--ease-standard);
}

.menu-enter-from .nav__panel-actions,
.menu-leave-to .nav__panel-actions {
  transform: translateY(var(--space-2));
}

.hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding-block: clamp(calc(var(--space-16) * 1.1), 9vw, calc(var(--space-16) * 1.8)) clamp(var(--space-8), 6vw, var(--space-14));
}

.hero__backdrop {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: 0;
  block-size: 100svh;
  overflow: hidden;
  pointer-events: none;

  mask-image: linear-gradient(
    to bottom,
    black 55%,
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to bottom,
    black 55%,
    transparent 100%
  );
}

.hero__canvas {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  opacity: 0;
  transition: opacity var(--duration-slow) var(--ease-standard);

  &.is-ready {
    opacity: 1;
  }
}

.hero__inner {
  position: relative;
  z-index: 1;
  text-align: center;
}

.hero__title {
  margin: 0 auto;
  max-inline-size: 940px;
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--heading-hero);
  font-weight: var(--weight-bold);
  letter-spacing: normal;
  line-height: 1.05;
  text-transform: uppercase;
}

.hero__line {
  display: block;
  overflow: hidden;
  margin-block-end: -0.08em;
  padding-block-end: 0.08em;
}

.hero__line-inner {
  display: block;
  will-change: transform;
}

.hero__lead {
  max-inline-size: 660px;
  margin: var(--space-6) auto 0;
  color: var(--color-text-secondary);
  font-size: clamp(var(--text-md), 1.25vw, var(--text-lg));
  line-height: var(--leading-relaxed);
  text-wrap: balance;
}

html:not(.light-theme) .hero__lead {
  color: var(--color-text-primary);
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
  margin-block-start: var(--space-8);
}

.hero__cta {
  block-size: var(--space-11);
  padding-inline: var(--space-6);
}

.hero__actions .hero__cta--quiet {
  background: var(--color-surface-1);
}

@media (hover: hover) and (pointer: fine) {
  .hero__actions .hero__cta--quiet:hover:not(:disabled):not([data-disabled]) {
    background: var(--color-surface-2);
  }
}

.hero__stage {
  position: relative;
  z-index: 2;
  max-inline-size: 880px;
  margin-block-start: clamp(var(--space-10), 13vh, calc(var(--space-16) * 1.8));
  margin-inline: auto;
}

.stage {
  position: relative;
}

.hero-shot {
  @include nest-shell(var(--radius-lg), var(--space-2));

  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-text-primary) 13%, transparent);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-md);

  picture {
    display: block;
  }

  img {
    @include nest-item;

    display: block;
    inline-size: 100%;
    block-size: auto;
  }
}

.landing__main > .hero:last-child {
  padding-block-end: var(--space-6);
}

.landing__main > .hero:last-child .hero__stage {
  margin-block-end: 0;
}

.footer {
  border-block-start: var(--ui-border);
}

.flow {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  min-block-size: 100svh;
  padding-block-start: var(--section-pad-block);
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.flow__inner {
  display: grid;
  justify-items: center;
  gap: var(--section-gap);
  zoom: var(--scene-fit, 1);
}

.flow__inner.is-fit-compact .fnode__detail-label {
  display: none;
}


.flow__rail {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  inline-size: 100%;
  max-inline-size: 1000px;
  margin-inline: auto;
  padding-block: var(--space-6);
}

.flow__stages {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: calc(var(--space-16) + var(--space-2));
}

.flow__rail::before {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--space-8));
  z-index: 0;
  background-image: radial-gradient(var(--ui-border-color) 1.5px, transparent 1.5px);
  background-size: 20px 20px;
  mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 76%);
  -webkit-mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 76%);
  pointer-events: none;
}

.flow__svg {
  position: absolute;
  inset: 0;
  z-index: 1;
  inline-size: 100%;
  block-size: 100%;
  overflow: visible;
  pointer-events: none;
}

.flow__track {
  fill: none;
  stroke: var(--color-border);
  stroke-width: 1.35;
  stroke-dasharray: 4 7;
  stroke-linecap: round;
}

.flow__wire {
  fill: none;
  stroke: var(--dim);
  stroke-width: 1.35;
  stroke-linecap: round;
}

.flow__head {
  opacity: 0;
  fill: var(--color-accent);
  filter: drop-shadow(0 0 var(--space-2) color-mix(in srgb, var(--color-accent) 55%, transparent));
}

.fnode {
  --node-pad: var(--space-3);
  --node-border: 1px;
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-block-size: var(--space-16);
  border: var(--ui-border);
  border-width: var(--node-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  transition: border-color var(--transition-standard);
}

.fnode--branch {
  --node-marker-color: var(--accent);
  --node-handle-color: var(--accent);
  --node-border: 2px;
  inline-size: 240px;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--node-marker-color) 78%, var(--text));
}

.fnode--milestone {
  --node-marker-color: var(--success);
  --node-handle-color: var(--success);
  inline-size: 220px;
}

.fnode__main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  height: 100%;
  padding: var(--node-pad);
}

.fnode__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: var(--space-5);
}

.fnode__icon {
  display: inline-flex;
  align-items: center;
  color: var(--node-marker-color);
  line-height: 0;
}

.fnode__marker {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--node-marker-color);
  opacity: 0.85;
}

.fnode--branch .fnode__marker {
  border-radius: 0;
  opacity: 1;
}

.fnode__title-row {
  display: flex;
  align-items: center;
  gap: calc(var(--space-3) / var(--scene-fit, 1));
  min-width: 0;
}

.fnode--branch .fnode__title-row {
  align-items: flex-start;
}

.fnode__title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: var(--leading-tight);
}

.fnode--branch .fnode__title {
  word-break: break-word;
}

.fnode--milestone .fnode__title {
  @include text-ellipsis;
}

.fnode__chev {
  position: relative;
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-5);
  block-size: var(--space-5);
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--dim);
  cursor: pointer;

  &::before {
    position: absolute;
    inset: calc((var(--space-5) - (var(--touch-target) + var(--space-1) * (1 - var(--scene-fit, 1))) / var(--scene-fit, 1)) / 2);
    content: "";
  }

  svg {
    transition: transform var(--transition-standard);
  }
}

.fnode__foot {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  align-items: stretch;
  min-width: 0;
  margin-block-start: auto;
}

.fnode__dashes {
  display: flex;
  gap: var(--space-1);
  inline-size: 100%;
}

.fnode__dashes i {
  flex: 1;
  block-size: 3px;
  border-radius: var(--radius-sm);
  background: var(--ui-border-color);

  &.is-filled {
    background: var(--accent);
  }
}

.fnode__count {
  @include text-ellipsis;
  min-width: 0;
  color: var(--dim);
  font-size: var(--text-xs);
}

.fnode__details {
  @include surface-panel;
  position: absolute;
  inset-inline-start: 0;
  inset-block-start: calc(100% + var(--space-2));
  z-index: 80;
  box-sizing: border-box;
  inline-size: 100%;
  max-block-size: 260px;
  padding: var(--node-pad);
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: var(--border-radius-md);
  opacity: 0;
  visibility: hidden;
  transform: translateY(-6px);
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard),
    visibility var(--transition-standard);
}

.fnode__detail-label {
  margin: 0 0 var(--space-2);
  color: var(--dim);
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: var(--leading-tight);
  text-transform: uppercase;
}

.fnode__detail-text {
  margin: 0;
  color: var(--text);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.fnode:hover,
.fnode:focus-within,
.fnode.is-expanded {
  z-index: 5;

  .fnode__details {
    opacity: 1;
    visibility: visible;
    transform: translateY(0);
  }

  .fnode__chev svg {
    transform: rotate(180deg);
  }
}

.fnode__handle {
  position: absolute;
  inset-block-start: calc(50% - (var(--space-2) / 2));
  z-index: 3;
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--node-handle-color);
  opacity: 0.45;
  pointer-events: none;
}

.fnode__handle--out {
  inset-inline-end: calc(-1 * (var(--node-border) + var(--space-2) / 2));
}

.fnode__handle--in {
  inset-inline-start: calc(-1 * (var(--node-border) + var(--space-2) / 2));
}

.flow__note {
  @include text-clamp(3);
  margin: 0;
  max-inline-size: 52ch;
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  line-height: var(--leading-normal);
  text-align: center;
  text-wrap: balance;
}

.rule {
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block-start: var(--section-pad-block);
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.rule__inner {
  --rule-board-width: 1040px;
  display: grid;
  justify-items: center;
  gap: var(--section-gap);
  zoom: var(--scene-fit, 1);
}

.rule__inner.is-fit-compact {
  .rule-col__hint,
  .rule-tag {
    display: none;
  }
}

.rule__inner.is-fit-compact-2 .rule-card__badge {
  display: none;
}


.rule__board {
  position: relative;
  display: grid;
  gap: var(--space-5);
  inline-size: 100%;
  max-inline-size: var(--rule-board-width);
  padding-block: var(--space-4);
}

.rule__board::before {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--space-6));
  z-index: 0;
  background-image: radial-gradient(var(--ui-border-color) 1.5px, transparent 1.5px);
  background-size: 20px 20px;
  mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 78%);
  -webkit-mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 78%);
  pointer-events: none;
}

.rule__grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-5);
}

.rule-col {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.rule-col--quiet {
  opacity: 0.62;
  pointer-events: none;
}

.rule-col__head {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-1) var(--space-2);
  align-items: center;
  min-width: 0;
}

.rule-col__title-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.rule-col__title {
  @include text-ellipsis;
  min-width: 0;
  margin: 0;
  color: var(--text);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.rule-col__info {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-4);
  block-size: var(--space-4);
  border-radius: var(--radius-full);
  color: var(--dim);
  line-height: 0;
}

.rule-col__hint {
  @include text-ellipsis;
  grid-column: 1 / -1;
  min-width: 0;
  margin: 0;
  color: var(--dim);
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

.rule-col__add {
  grid-column: 2;
  grid-row: 1 / -1;
  justify-self: end;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-8);
  block-size: var(--space-8);
  border: var(--ui-border);
  border-style: dashed;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-primary);
  line-height: 0;
  transition:
    color var(--transition-standard),
    border-color var(--transition-standard);

  &.is-limited {
    border-color: var(--ui-border-color);
    color: var(--color-text-muted);
  }
}

.rule-col__tip {
  @include glass;
  position: absolute;
  inset-block-start: calc(100% + var(--space-2));
  inset-inline-start: 0;
  z-index: 6;
  display: grid;
  gap: var(--space-1);
  inline-size: min(260px, 100%);
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  opacity: 0;
  visibility: hidden;
  transform: translateY(-6px);
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard),
    visibility var(--transition-standard);

  &.is-open {
    opacity: 1;
    visibility: visible;
    transform: translateY(0);
  }
}

.rule-col__tip-title {
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
}

.rule-col__slots {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.rule-slot {
  @include nest-shell(var(--radius-lg), var(--space-1));
  position: relative;
  display: grid;
  min-block-size: var(--space-16);
  border: var(--ui-border);
  border-style: dashed;
}

.rule-slot__ghost {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ui-border-color);
  line-height: 0;
}

.rule-card {
  --card-pad: var(--space-3);
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  box-sizing: border-box;
  min-block-size: var(--space-14);
  padding: var(--card-pad);
  border: var(--ui-border);
  border-radius: var(--radius-nested);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
}

.rule-card__head {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}

.rule-card__title {
  @include text-ellipsis;
  min-width: 0;
  margin: 0;
  color: var(--text);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.rule-card__badge {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-5);
  block-size: var(--space-5);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 14%, transparent);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  line-height: 1;
  text-transform: uppercase;

  &.is-archive {
    background: color-mix(in srgb, var(--color-text-muted) 22%, transparent);
  }
}

// Текст для скринридера: чип остаётся одной буквой, но читается смыслом
.sr-only {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.rule-card__tags {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  overflow: hidden;
}

.rule-tag {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  padding: 0 var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--tag-color) 12%, transparent);
  color: var(--tag-color);
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

.rule-tag__dot {
  flex: 0 0 auto;
  inline-size: var(--space-1);
  block-size: var(--space-1);
  margin-inline-end: var(--space-1);
  border-radius: var(--radius-full);
  background: currentColor;
}

.rule-tag__name {
  @include text-ellipsis;
  min-width: 0;
}

.rule-card__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  margin-block-start: auto;
}

.rule-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  border-radius: var(--radius-full);
  color: var(--dim);
  line-height: 0;
}

.rule-halo {
  position: absolute;
  inset: calc(-1 * var(--space-1));
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-full);
  opacity: 0;
}

.rule-shelf {
  position: relative;
  z-index: 1;
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.rule-shelf__head {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  min-width: 0;
}

.rule-shelf__body {
  @include nest-shell(var(--radius-lg), var(--space-1));
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-1);
  align-items: center;
  min-block-size: var(--space-16);
  border: var(--ui-border);
  border-style: dashed;

  > * {
    grid-area: 1 / 1;
  }
}

.rule-shelf__empty {
  grid-area: 1 / 1 / 2 / -1;
  justify-self: center;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  text-align: center;
}

.rule-card--archived {
  opacity: 1;
}

.rule-card.is-archived-out {
  opacity: 0;
  pointer-events: none;
}

.rule-dots {
  @include nest-shell(var(--radius-full), var(--space-1));
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
}

.rule-dot {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 14%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  line-height: 1;

  &.is-current {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
  }
}

.rule__note {
  @include text-clamp(5);
  margin: 0;
  inline-size: 100%;
  max-inline-size: var(--rule-board-width);
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  line-height: var(--leading-normal);
  text-align: center;
}

.showcase {
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block-start: var(--section-pad-block);
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.showcase__inner {
  display: grid;
  gap: var(--section-gap);
  zoom: var(--scene-fit, 1);
}

.showcase__inner.is-fit-axis-sparse .sc-chart__x span:nth-child(even),
.showcase__inner.is-fit-axis-sparse .sc-chart__y span:nth-child(even) {
  visibility: hidden;
}

.showcase__inner.is-fit-axis-bare .sc-chart__y span {
  visibility: hidden;
}

.showcase__inner.is-fit-axis-bare .sc-chart__x {
  display: none;
}

.showcase__intro {
  display: grid;
  gap: var(--space-3);
}

.showcase__table {
  position: relative;
  inline-size: 100%;
  max-inline-size: 1040px;
  margin-inline: auto;
  min-block-size: clamp(460px, 62svh, 560px);
}

.showcase__table::before {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--space-6));
  z-index: 0;
  background-image: radial-gradient(var(--ui-border-color) 1.5px, transparent 1.5px);
  background-size: 20px 20px;
  mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 78%);
  -webkit-mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, black, transparent 78%);
  pointer-events: none;
}

.showcase-card {
  @include surface-panel;
  position: absolute;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  box-sizing: border-box;
  min-inline-size: 0;
  padding: var(--space-4);
  overflow: hidden;
  border-radius: var(--radius-lg);
}

.scard__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: 0 0 auto;
  gap: var(--space-2);
  min-inline-size: 0;
  padding-block-end: var(--space-3);
  border-bottom: 1px solid color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.scard__label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
}

.scard__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  inline-size: var(--space-8);
  block-size: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  color: var(--color-text-primary);
}

.scard__copy {
  min-inline-size: 0;

  h3 {
    @include heading-3;
    @include text-ellipsis;
    color: var(--color-text-primary);
  }

  p {
    @include text-ellipsis;
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-tight);
  }
}

.scard__aside {
  flex: 0 0 auto;
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;

  &.up {
    color: var(--accent);
  }

  &.down {
    color: var(--color-error);
  }

  &.flat {
    color: var(--color-text-secondary);
  }
}

.showcase-card--session {
  inset-block-start: 0;
  inset-inline-start: 0;
  inline-size: min(212px, 42%);
  z-index: 3;
  transform: rotate(-2deg);
}

.showcase-card--activity {
  inset-block-start: 3%;
  inset-inline-start: 19%;
  inline-size: min(360px, 52%);
  z-index: 2;
  transform: rotate(1.2deg);
}

.showcase-card--heat {
  inset-block-start: 0;
  inset-inline-start: 54%;
  inline-size: min(300px, 46%);
  z-index: 4;
  transform: rotate(-1.4deg);
}

.showcase-card--habits {
  inset-block-start: 52%;
  inset-inline-start: 1%;
  inline-size: min(244px, 44%);
  z-index: 5;
  transform: rotate(1.8deg);
}

.showcase-card--modes {
  inset-block-start: 55%;
  inset-inline-start: 25%;
  inline-size: min(224px, 40%);
  z-index: 6;
  transform: rotate(-1.2deg);
}

.showcase-card--hours {
  inset-block-start: 56%;
  inset-inline-start: 46%;
  inline-size: min(300px, 48%);
  z-index: 7;
  transform: rotate(1.5deg);
}

.showcase-card--tags {
  inset-block-start: 31%;
  inset-inline-start: 76%;
  inline-size: min(250px, 38%);
  z-index: 8;
  transform: rotate(1.6deg);
}

.sc-timer {
  position: relative;
  inline-size: 100%;
  max-inline-size: 220px;
  aspect-ratio: 1;
  margin-inline: auto;
  margin-block: auto;
}

.sc-timer__ring {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  transform: rotate(-90deg);
  overflow: visible;
}

.sc-timer__ring line {
  stroke: color-mix(in srgb, var(--color-accent) 18%, transparent);
  stroke-dasharray: 14;
  stroke-dashoffset: 14;
  stroke-linecap: round;
  stroke-width: 2.8;
  opacity: 0.7;

  &.active {
    stroke: var(--color-accent);
    opacity: 1;
  }
}

.sc-timer__center {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: var(--space-1);
  color: var(--color-text-primary);

  svg {
    color: var(--color-accent);
  }

  strong {
    font-family: 'Space Grotesk', var(--font-sans);
    font-size: clamp(1.5rem, 2.4vw, 2rem);
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-bold);
    letter-spacing: -0.055em;
    line-height: var(--leading-none);
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-2xs);
    line-height: var(--leading-tight);
  }
}

.sc-modes {
  @include nest-shell(var(--radius-md), var(--space-1));
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: var(--space-1);
  list-style: none;
  border: var(--ui-border);
}

.sc-mode {
  @include nest-item;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  min-inline-size: 0;
  padding: var(--space-2) var(--space-3);
  color: var(--color-text-secondary);

  &.active {
    background: var(--mode-color, var(--color-accent));
    color: var(--color-bg);

    .sc-mode__copy em,
    .sc-mode__value {
      color: inherit;
    }
  }
}

.sc-mode__index {
  display: grid;
  place-items: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  color: var(--mode-color, var(--color-accent));
}

.sc-mode__copy {
  display: grid;
  gap: 0;
  min-inline-size: 0;
}

.sc-mode__label {
  @include text-ellipsis;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.sc-mode__copy em {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-style: normal;
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
}

.sc-mode__value {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-semibold);
}

.sc-chart {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-block-size: 0;
}

.sc-chart__period {
  --nest-radius: var(--radius-full);
  --nest-pad: 3px;
  display: inline-flex;
  gap: var(--space-1);
  align-self: flex-end;
  padding: var(--nest-pad);
  border-radius: var(--nest-radius);
  background: color-mix(in srgb, var(--color-bg) 65%, transparent);

  span {
    @include nest-item;
    min-block-size: var(--space-7);
    padding: 0 var(--space-3);
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    line-height: var(--space-7);

    &.active {
      background: var(--accent);
      color: var(--color-text-inverse);
    }
  }
}

.sc-chart__frame {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-block-size: 0;
}

.sc-chart__plot {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--space-9);
  block-size: 120px;
}

.sc-chart__grid {
  position: absolute;
  inset: 0 var(--space-9) 0 0;
  pointer-events: none;

  span {
    position: absolute;
    right: 0;
    left: 0;
    border-top: 1px solid color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    transform: translateY(50%);
  }
}

.sc-chart__bars {
  position: relative;
  z-index: 1;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: var(--space-1);
  align-items: end;
  block-size: 100%;
  min-block-size: 0;
  padding-inline: var(--space-1);
}

.sc-bar {
  display: flex;
  align-items: end;
  justify-content: center;
  block-size: 100%;
  min-inline-size: 0;
}

.sc-bar__track {
  display: flex;
  align-items: end;
  inline-size: 100%;
  block-size: 100%;
  min-block-size: 0;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  overflow: hidden;
}

.sc-bar__fill {
  display: block;
  inline-size: 100%;
  block-size: var(--h, 0%);
  min-block-size: 0;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: color-mix(in srgb, var(--accent) 55%, transparent);
}

.sc-chart__y {
  position: relative;
  block-size: 100%;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  font-variant-numeric: tabular-nums;

  span {
    position: absolute;
    right: 0;
    transform: translateY(50%);
  }
}

.sc-chart__x {
  position: relative;
  block-size: 1.1em;
  margin-inline-end: var(--space-9);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.04em;
  text-transform: uppercase;

  span {
    position: absolute;
    inset-block-start: 0;
    transform: translateX(-50%);
    white-space: nowrap;
  }
}

.sc-heat {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-auto-flow: row;
  gap: var(--space-1);
  align-content: center;
}

.sc-heat__cell {
  inline-size: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 7%, transparent);

  &.level-1 {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  &.level-2 {
    background: color-mix(in srgb, var(--accent) 48%, transparent);
  }

  &.level-3 {
    background: color-mix(in srgb, var(--accent) 74%, var(--color-text-primary) 8%);
  }

  &.level-4 {
    background: var(--accent);
  }
}

.sc-heat__foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.sc-heat__hint {
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;

  strong {
    color: var(--color-text-primary);
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
  }
}

.sc-heat__scale {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-1);

  .sc-heat__cell {
    flex: 0 0 auto;
    inline-size: 10px;
  }
}

.sc-hero__value {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);

  strong {
    color: var(--color-text-primary);
    font-size: clamp(2rem, 4vw, 2.75rem);
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-bold);
    letter-spacing: -0.04em;
    line-height: 1;
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
}

.sc-hero__ticks {
  display: flex;
  align-items: stretch;
  gap: var(--space-1);
  block-size: 22px;
}

.sc-hero__tick {
  flex: 1 1 0;
  min-inline-size: 2px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);

  &.on {
    background: var(--accent);
  }
}

.sc-hero__detail {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.sc-hero__metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  margin-block-start: auto;
}

.sc-metric {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
  }
}

.sc-hours {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: var(--space-1);
  align-items: end;
  block-size: 96px;
}

.sc-hour {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: var(--space-1);
  justify-items: center;
  block-size: 100%;
  min-inline-size: 0;
}

.sc-hour__track {
  display: flex;
  align-items: end;
  inline-size: 100%;
  block-size: 100%;
  min-block-size: 0;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  overflow: hidden;
}

.sc-hour__fill {
  display: block;
  inline-size: 100%;
  min-block-size: var(--space-1);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: color-mix(in srgb, var(--accent) 55%, transparent);
}

.sc-hour__label {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.sc-hours__hint {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
  }
}

.sc-tags {
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sc-tag {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
}

.sc-tag__head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: var(--space-2);
  align-items: center;
  min-inline-size: 0;
}

.sc-tag__swatch {
  flex: 0 0 auto;
  inline-size: 8px;
  block-size: 8px;
  border-radius: 50%;
}

.sc-tag__name {
  @include text-ellipsis;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.sc-tag__count {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.sc-tag__share {
  min-inline-size: 2.5em;
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-bold);
  text-align: right;
  white-space: nowrap;
}

.sc-tag__track {
  block-size: 14px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  overflow: hidden;
}

.sc-tag__fill {
  display: block;
  block-size: 100%;
  border-radius: inherit;
  background: color-mix(in srgb, var(--bar-color, var(--accent)) 70%, transparent);
}

.sc-tags__summary {
  flex: 0 0 auto;
  margin: 0;
  margin-block-start: auto;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);

  strong {
    font-weight: var(--weight-semibold);
  }
}

.showcase__calls {
  position: absolute;
  inset: 0;
  z-index: 9;
  display: none;
  margin: 0;
  padding: 0;
  list-style: none;
  pointer-events: none;
}

.scall {
  position: absolute;
  inset-block-start: var(--call-top);
  display: flex;
  align-items: center;
  gap: var(--space-1);
  rotate: var(--call-tilt);
  color: var(--color-text-secondary);
  font-family: 'Caveat Variable', cursive;
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: var(--leading-none);
  white-space: nowrap;
}

.scall--left {
  inset-inline-end: calc(100% + var(--space-1));
  flex-direction: row-reverse;
}

.scall--right {
  inset-inline-start: calc(100% + var(--space-1));

  .scall__arrow {
    transform: scaleX(-1);
  }
}

.scall__arrow {
  flex: 0 0 auto;
  inline-size: clamp(44px, 3vw, 60px);
  aspect-ratio: 92 / 40;
  overflow: visible;

  path {
    fill: none;
    stroke: var(--color-text-secondary);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1;
    vector-effect: non-scaling-stroke;
  }
}

.schips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.schip {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--ui-border-color);
  border-radius: var(--radius-full);
  rotate: var(--chip-tilt);
  color: var(--color-text-secondary);
  font-family: 'Caveat Variable', cursive;
  font-size: var(--text-2xl);
  font-weight: 600;
  line-height: var(--leading-none);
  white-space: nowrap;
}

@media (min-width: 1440px) {
  .showcase__calls {
    display: block;
  }

  .schips {
    display: none;
  }
}

@media (max-width: 1100px) {
  .showcase {
    align-content: start;
    min-block-size: auto;
    --section-pad-block: clamp(var(--space-12), 12vw, var(--space-16));
  }

  .showcase__table {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-5);
    align-items: start;
    min-block-size: 0;
  }

  .showcase-card {
    position: static;
    inset: auto;
    inline-size: auto;
  }

  .showcase-card--activity,
  .showcase-card--habits,
  .showcase-card--hours {
    margin-block-start: var(--space-8);
  }
}

@media (max-width: 767px) {
  .showcase__table {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }

  .showcase-card--activity,
  .showcase-card--habits,
  .showcase-card--hours {
    margin-block-start: 0;
  }

  .showcase-card--session {
    transform: rotate(-1.2deg);
  }

  .showcase-card--activity {
    transform: rotate(1deg);
  }

  .showcase-card--heat {
    transform: rotate(-1deg);
  }

  .showcase-card--habits {
    transform: rotate(1.2deg);
  }

  .showcase-card--modes {
    transform: rotate(-1deg);
  }

  .showcase-card--hours {
    transform: rotate(1deg);
  }

  .showcase-card--tags {
    transform: rotate(-1.2deg);
  }

  .sc-hero__tick:nth-child(2n) {
    display: none;
  }
}

.footer__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);
  min-block-size: var(--space-16);
  padding-block: var(--space-2);
}

.footer__nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);

  a {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-decoration: none;
    transition: color var(--transition-standard);

    &:hover {
      color: var(--color-text-primary);
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
  }
}

.footer__copy {
  margin: 0 0 0 auto;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

@media (max-width: 1023px) {
  .hero__stage {
    max-inline-size: 840px;
  }
}

@media (max-width: 1100px) {
  .rule {
    place-content: start center;
    padding-block: calc(var(--section-pad-block) + var(--space-4)) var(--space-8);
  }

  .rule__inner {
    gap: calc(var(--section-gap) - var(--space-1));
  }

  .rule__board,
  .rule__grid {
    gap: var(--space-4);
  }

  .rule__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .rule-col--live {
    grid-column: 1 / -1;
  }

  .rule-col__tip {
    inset-inline: 0;
    inline-size: auto;
  }

  .rule-col--quiet {
    .rule-slot {
      min-block-size: var(--space-8);
    }

    .rule-card {
      --card-pad: var(--space-1);
      gap: 0;
      min-block-size: 0;
    }

    .rule-card__head,
    .rule-card__tags,
    .rule-card__actions {
      display: none;
    }
  }
}

@media (max-width: 767px) {
  .nav__inner {
    min-block-size: var(--space-14);
    gap: var(--space-2);
  }

  .nav__login,
  .nav__demo {
    display: none;
  }

  .nav__burger {
    display: inline-flex;
  }

  .hero__cta {
    block-size: var(--control-height-lg);
  }

  .nav__panel-actions > .app-button {
    min-block-size: var(--control-height-lg);
  }

  .hero {
    padding-block-start: clamp(var(--space-12), 18vw, var(--space-16));
  }

  .hero__stage {
    max-inline-size: 360px;
    margin-block-start: clamp(var(--space-10), 9vh, var(--space-14));
  }

  .footer__inner {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
    padding-block: var(--space-4);
    min-block-size: var(--space-14);
  }

  .footer__copy {
    margin-inline-start: 0;
  }

  .flow {
    place-content: start center;
    padding-block: calc(var(--section-pad-block) + var(--space-2)) var(--space-8);
  }

  .flow__rail {
    flex-direction: column;
    gap: var(--space-12);
    padding-block: 0;
  }

  .flow__stages {
    inline-size: 100%;
    align-items: center;
    gap: var(--space-12);
  }

  .flow__stages > .fnode:nth-child(1) {
    margin-inline-start: var(--space-5);
  }

  .flow__stages > .fnode:nth-child(2) {
    margin-inline-start: calc(-1 * var(--space-5));
  }

  .flow__stages > .fnode:nth-child(3) {
    margin-inline-start: var(--space-5);
  }

  .fnode--branch,
  .fnode--milestone {
    inline-size: min(280px, 100%);
  }

  .fnode__handle {
    inset-block-start: auto;
  }

  .fnode__details {
    box-shadow: var(--shadow-lg);
  }

  .fnode__handle--out {
    inset-inline-start: calc(50% - (var(--space-2) / 2));
    inset-inline-end: auto;
    inset-block-end: calc(-1 * (var(--node-border) + var(--space-2) / 2));
  }

  .fnode__handle--in {
    inset-inline-start: calc(50% - (var(--space-2) / 2));
    inset-block-start: calc(-1 * (var(--node-border) + var(--space-2) / 2));
  }

  .rule {
    min-block-size: calc(100svh - var(--space-1));
    padding-block: calc(var(--section-pad-block) + var(--space-6)) var(--space-6);
  }

  .rule__board {
    padding-block: 0;
  }

  .rule__inner {
    gap: calc(var(--section-gap) - var(--space-3));
  }

  .rule__note {
    font-size: var(--text-sm);
  }

  .rule-col--live {
    .rule-slot {
      min-block-size: var(--space-11);
    }

    .rule-card {
      --card-pad: var(--space-2);
      gap: var(--space-1);
      min-block-size: var(--space-11);
    }

    .rule-card__tags {
      display: none;
    }
  }

  .rule-shelf__body {
    grid-template-columns: 1fr;
    min-block-size: var(--space-11);
  }

  .rule-card--archived {
    --card-pad: var(--space-2);
    gap: var(--space-1);
    min-block-size: var(--space-11);
  }

  .rule-col__add {
    inline-size: var(--space-7);
    block-size: var(--space-7);
  }
}

@media (max-width: 479px) {
  .hero__stage {
    max-inline-size: 340px;
  }

  .hero__line {
    margin-block-end: -0.05em;
    padding-block-end: 0.05em;
  }

  .hero__line-inner {
    text-wrap: balance;
  }

  .hero__actions {
    flex-direction: column;
    align-items: stretch;
    max-inline-size: 300px;
    margin-inline: auto;
  }

  .hero__cta {
    inline-size: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero__line-inner {
    transform: none;
    transition: none;
  }

  .hero__canvas {
    transition: none;
  }

  .handoff__canvas {
    transition: none;
  }

  .flow__head {
    display: none;
  }

  .skip-link {
    transition: none;
  }
}

.collab {
  position: relative;
  isolation: isolate;
  display: grid;
  gap: var(--section-gap);
  padding-block: var(--section-pad-block);
  align-content: center;
}

.collab__inner {
  display: grid;
  gap: var(--space-8);
  align-content: center;
}

.handoff {
  --day-phone-w: 240px;

  position: relative;
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block: var(--section-pad-block);
  isolation: isolate;
  overflow: hidden;
}


.handoff__canvas {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  opacity: 0;
  transition: opacity var(--duration-slow) var(--ease-standard);

  &.is-ready {
    opacity: 1;
  }
}

.handoff__inner {
  display: grid;
  gap: var(--section-gap);
}

.handoff__head {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  inline-size: 100%;
}

.handoff__frames {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, var(--day-phone-w));
  align-items: end;
  gap: clamp(var(--space-8), 6vw, var(--space-16));
  inline-size: 100%;
  max-inline-size: 1120px;
  margin-inline: auto;
  margin-block-start: var(--space-6);
}

.handoff__frame {
  min-inline-size: 0;
  margin: 0;
  display: grid;
  justify-items: center;
  inline-size: 100%;
  justify-self: center;
  gap: var(--space-5);
}

.handoff__frame--desk {
  max-inline-size: 780px;
}

.handoff__frame--phone {
  position: relative;
  max-inline-size: var(--day-phone-w);
}

.handoff__note {
  margin: var(--space-6) auto 0;
  color: var(--dim);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-align: center;
  text-wrap: balance;
}

.device {
  position: relative;
  inline-size: 100%;
  min-inline-size: 0;
  filter: drop-shadow(0 var(--space-3) var(--space-8) color-mix(in srgb, black 55%, transparent));
}

.light-theme .device {
  filter: drop-shadow(0 var(--space-3) var(--space-10) color-mix(in srgb, black 20%, transparent));
}

.device__frame {
  position: relative;
  z-index: 1;
  display: block;
  inline-size: 100%;
  block-size: auto;
}

.device__hole {
  position: absolute;
  z-index: 0;
  overflow: hidden;
  inset-block-start: var(--hole-t);
  inset-inline-start: var(--hole-l);
  inline-size: var(--hole-w);
  block-size: var(--hole-h);
  border-radius: var(--hole-r-h, 0%) / var(--hole-r-v, 0%);
  background: color-mix(in srgb, white 7%, black);
}

.device__shot {
  position: absolute;
  inset-block-start: var(--shot-t, 0%);
  inset-inline-start: 0;
  inline-size: 100%;
  block-size: calc(100% - var(--shot-t, 0%));
  object-fit: contain;
}

.device--macbook {
  --hole-l: 11.2825%;
  --hole-t: 6.4839%;
  --hole-w: 77.435%;
  --hole-h: 84.3437%;

  .device__shot {
    object-fit: cover;
  }
}

.device--iphone {
  --hole-l: 3.7815%;
  --hole-t: 1.5546%;
  --hole-w: 92.437%;
  --hole-h: 96.9246%;

  --hole-r-h: 14%;
  --hole-r-v: 6.44%;

  --shot-t: 5.27%;
}

@media (max-width: 1100px) {
  .handoff {
    --day-phone-w: 300px;

    align-content: start;
    min-block-size: auto;
    padding-block: clamp(var(--space-12), 12vw, var(--space-16));
  }

  .handoff__frames {
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: var(--space-10);
  }

  .handoff__frame--desk {
    max-inline-size: 620px;
  }
}

</style>
