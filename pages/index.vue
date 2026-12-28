<script setup lang="ts">
import Activity from 'lucide-vue-next/dist/esm/icons/activity.js'
import ArrowRight from 'lucide-vue-next/dist/esm/icons/arrow-right.js'
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import Circle from 'lucide-vue-next/dist/esm/icons/circle.js'
import Clock from 'lucide-vue-next/dist/esm/icons/clock.js'
import Coffee from 'lucide-vue-next/dist/esm/icons/coffee.js'
import Crown from 'lucide-vue-next/dist/esm/icons/crown.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import Info from 'lucide-vue-next/dist/esm/icons/info.js'
import MenuIcon from 'lucide-vue-next/dist/esm/icons/menu.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
import Tags from 'lucide-vue-next/dist/esm/icons/tags.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import Timer from 'lucide-vue-next/dist/esm/icons/timer.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import Zap from 'lucide-vue-next/dist/esm/icons/zap.js'
import {
  PhCheck,
  PhCopy,
  PhFlag,
  PhHeart,
  PhRocketLaunch,
  PhTarget,
  PhTrendUp,
  PhAndroidLogo,
  PhAppleLogo,
  PhWindowsLogo,
} from '~/icons/phosphor'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

import { trackFunnel } from '~/utils/onboardingFunnel'
import { seedDemoWorkspaceIfNeeded } from '~/utils/demoSeed'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { landingShowcaseTicks } from '~/utils/landingShowcaseDates'
import CollabMotionBoard from '~/components/base/CollabMotionBoard.vue'
import LandingTimiIntro from '~/components/base/LandingTimiIntro.vue'

definePageMeta({
  layout: false,
})

useSeoMeta({
  title: 'COF Board — цели и задачи на доске',
  description:
    'Собирайте цели, этапы и задачи на одной доске. Привычки, календарь и аналитика. Демо без регистрации.',
  ogTitle: 'COF Board — от цели до плана',
  ogDescription:
    'Собирайте цель, этапы и задачи на доске. Привычки, календарь и аналитика. Демо без регистрации.',
  ogType: 'website',
  ogUrl: 'https://cof-board.com/',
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
          'Планировщик: собирает цель, этапы и задачи на одной доске. Привычки, календарь и аналитика.',
      }),
    },
  ],
})

const onboardingStore = useOnboardingStore()
const originRoute = useRoute()
const originRecording = computed(() => import.meta.dev && originRoute.query.motion === 'origin')
const originAuth = useAuthStore()
const settingsStore = useSettingsStore()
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
// The prerender payload and hydration must use the exact same calendar day.
const showcaseDate = useState('landing-showcase-date', () => getLocalDateKey(new Date()))
const year = computed(() => Number(showcaseDate.value.slice(0, 4)))

let matchMediaController: ReturnType<
  ReturnType<typeof useGSAP>['matchMedia']
> | null = null
let glowHandle: Awaited<ReturnType<typeof mountHeroGlow>> | null = null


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
  if (event.key === 'Escape' && donateOpen.value && usdtOpen.value) {
    usdtOpen.value = false
    usdtToggleRef.value?.focus()
    return
  }

  if (event.key === 'Escape' && donateOpen.value) {
    closeDonate()
    return
  }

  if (event.key === 'Tab' && donateOpen.value) {
    trapDonateFocus(event)
    return
  }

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
    tasks: ['Выбрать ключевые метрики', 'Настроить отчёт'],
  },
  {
    id: 'cof-beta',
    title: 'Бета-круг',
    icon: PhRocketLaunch,
    done: 1,
    tasks: ['Собрать список участников', 'Разослать приглашения', 'Собрать обратную связь'],
  },
  {
    id: 'cof-release',
    title: 'Релиз 1.0',
    icon: PhFlag,
    done: 0,
    tasks: ['Подготовить анонс', 'Открыть регистрацию'],
  },
]

const flowGoal = {
  id: 'cof-beta-branch',
  title: 'Запустить публичную бету',
  done: flowStages.reduce((sum, stage) => sum + stage.done, 0),
  total: flowStages.reduce((sum, stage) => sum + stage.tasks.length, 0),
  description:
    'На доске виден весь путь: цель, этапы и задачи.',
}

const flowPinned = ref<Record<string, boolean>>({})

function toggleFlowNode(id: string): void {
  flowPinned.value = { ...flowPinned.value, [id]: !flowPinned.value[id] }
  if (id === flowGoal.id) return
  nextTick(() => {
    layoutFlowWire()
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) ScrollTrigger.refresh()
  })
}

function offsetBox(
  root: HTMLElement,
  el: HTMLElement,
): { x: number; y: number; w: number; h: number } {
  let x = 0
  let y = 0
  let node: HTMLElement | null = el
  while (node && node !== root) {
    const parent = node.offsetParent as HTMLElement | null
    x += node.offsetLeft + (parent?.clientLeft ?? 0)
    y += node.offsetTop + (parent?.clientTop ?? 0)
    node = parent
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

function offsetCenter(root: HTMLElement, el: HTMLElement): { x: number; y: number } {
  const box = offsetBox(root, el)
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 }
}

function flowArcSegment(
  from: { x: number; y: number },
  to: { x: number; y: number },
  vertical: boolean,
): string {
  if (vertical) {
    const mid = from.y + (to.y - from.y) / 2
    return `C ${from.x},${mid} ${to.x},${mid} ${to.x},${to.y}`
  }
  const mid = from.x + (to.x - from.x) / 2
  return `C ${mid},${from.y} ${mid},${to.y} ${to.x},${to.y}`
}

function flowArc(
  from: { x: number; y: number },
  to: { x: number; y: number },
  vertical: boolean,
): string {
  return `M ${from.x},${from.y} ${flowArcSegment(from, to, vertical)}`
}

function layoutFlowWire(): void {
  const rail = flowRailRef.value
  const svg = rail?.querySelector<SVGSVGElement>('.flow__svg')
  if (!rail || !svg) return

  const width = rail.clientWidth
  const height = rail.clientHeight
  if (!width || !height) return

  const center = (el: HTMLElement) => offsetCenter(rail, el)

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

const showcaseExpanded = ref(false)
function toggleShowcase() {
  showcaseExpanded.value = !showcaseExpanded.value
  nextTick(() => ScrollTrigger.refresh())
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
const showcaseXTicks = computed(() => landingShowcaseTicks(showcaseDate.value, showcaseDays.length))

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

const donateUrl = 'https://pay.cloudtips.ru/p/f36fd8ac'
const usdtTrc20Address = 'TXjoHFudFFQT6hXSqb55xz5W2KQUAAbnF8'
const USDT_COPIED_TEXT = 'Адрес скопирован'
const COPY_FEEDBACK_MS = 2800

const donateApps = [
  { id: 'ios', icon: PhAppleLogo, label: 'iOS' },
  { id: 'android', icon: PhAndroidLogo, label: 'Android' },
  { id: 'windows', icon: PhWindowsLogo, label: 'Windows' },
]

const { trigger: triggerFeedback } = useFeedback()
const { success: notifySuccess, error: notifyError } = useNotification()

const canCopyAddress = ref(false)
const addressCopied = ref(false)
let copiedTimer: number | undefined

async function copyUsdtAddress(): Promise<void> {
  const clipboard = navigator.clipboard
  if (!clipboard?.writeText) return

  try {
    await clipboard.writeText(usdtTrc20Address)
    addressCopied.value = true
    notifySuccess('Адрес скопирован — отправляйте только в сети TRC-20', {
      title: 'USDT (TRC-20)',
    })
    void triggerFeedback('success')
  } catch {
    addressCopied.value = false
    notifyError('Не удалось скопировать — выделите адрес вручную')
    void triggerFeedback('error')
  }

  window.clearTimeout(copiedTimer)
  copiedTimer = window.setTimeout(() => {
    addressCopied.value = false
  }, COPY_FEEDBACK_MS)
}

const usdtOpen = ref(false)
const usdtRef = ref<HTMLElement | null>(null)
const usdtToggleRef = ref<HTMLButtonElement | null>(null)

function onUsdtOutside(event: Event): void {
  const target = event.target
  if (!(target instanceof Node)) return
  if (usdtRef.value?.contains(target)) return
  usdtOpen.value = false
}

watch(usdtOpen, (open) => {
  document.removeEventListener('pointerdown', onUsdtOutside, true)
  if (open) document.addEventListener('pointerdown', onUsdtOutside, true)
})

const donateOpen = ref(false)
const donatePanelRef = ref<HTMLElement | null>(null)
let donateOpener: HTMLElement | null = null

function lockPageScroll(locked: boolean): void {
  const lenis = $lenis.getLenis(LENIS_ID)
  if (locked) {
    lenis?.stop()
    document.documentElement.classList.add('is-donate-open')
    return
  }
  lenis?.start()
  document.documentElement.classList.remove('is-donate-open')
}

function openDonate(event?: MouseEvent): void {
  const trigger = event?.currentTarget
  donateOpener = trigger instanceof HTMLElement ? trigger : null
  closeMenu()
  usdtOpen.value = false
  donateOpen.value = true
  lockPageScroll(true)
}

function closeDonate(): void {
  if (!donateOpen.value) return
  usdtOpen.value = false
  donateOpen.value = false
  lockPageScroll(false)
  if (donateOpener?.isConnected) donateOpener.focus()
}

watch(donateOpen, async (open) => {
  if (!open) return
  await nextTick()
  donatePanelRef.value?.focus()
})

const DONATE_FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function trapDonateFocus(event: KeyboardEvent): void {
  const panel = donatePanelRef.value
  if (!panel) return

  const items = Array.from(panel.querySelectorAll<HTMLElement>(DONATE_FOCUSABLE)).filter(
    (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  )
  const first = items[0]
  const last = items[items.length - 1]
  if (!first || !last) return

  const active = document.activeElement
  if (event.shiftKey && (active === first || active === panel)) {
    event.preventDefault()
    last.focus()
    return
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

async function openAuth(mode: 'login' | 'register'): Promise<void> {
  closeMenu()
  onboardingStore.markAsSeen()
  await nextTick()
  await navigateTo({ path: '/auth', query: { mode, form: 'open' } })
}

async function startDemo(): Promise<void> {
  onboardingStore.markAsSeen()
  await nextTick()
  if (originRecording.value) {
    if (originAuth.isAuthenticated) {
      await navigateTo('/app')
      return
    }
    accessStore.startDemo()
    window.location.assign('/app?motion=origin')
    return
  }
  accessStore.startDemo()
  const target = new URLSearchParams(window.location.search).get('motion') === 'flow'
    ? '/app?motion=flow'
    : '/app'
  void seedDemoWorkspaceIfNeeded().finally(() => {
    window.location.assign(target)
  })
}

onMounted(() => {
  // Refresh only after hydration, including visits to yesterday's prerender.
  showcaseDate.value = getLocalDateKey(new Date())
  document.documentElement.classList.add('is-onboarding')

  settingsStore.hydratePersistedSettings()
  settingsStore.applyRuntimeSettings()

  window.addEventListener('keydown', onKeydown)
  canCopyAddress.value = Boolean(navigator.clipboard?.writeText)

  trackFunnel('landing_view')

  const root = rootRef.value
  if (!root) return

  const glowCanvas = root.querySelector<HTMLCanvasElement>('.hero__canvas')
  if (glowCanvas) {
    void mountHeroGlow(glowCanvas, { reduceMotion: prefersReduced }).then(handle => {
      if (glowCanvas.isConnected) glowHandle = handle
      else handle?.dispose()
    })
  }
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
          end: '+=42%',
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
          end: '+=50%',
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
        y: 28,
        rotation: index % 2 === 0 ? -6 : 6,
        scale: 0.96,
        duration: 0.68,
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
        duration: 0.56,
        stagger: 0.07,
      })
      .from(
        '[data-hero]',
        { opacity: 0, y: 12, duration: 0.34, stagger: 0.05 },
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

  })

  const registerTailReveals = () => {
    gsap.from(root.querySelector('[data-collab-reveal]'), {
      opacity: 0,
      y: 28,
      duration: 0.55,
      ease: 'power3.out',
      scrollTrigger: { trigger: '[data-collab-reveal]', start: 'top 88%', once: true },
    })

    const section = root.querySelector<HTMLElement>('[data-cross-device]')
    const title = section?.querySelector<HTMLElement>('[data-cross-device-reveal]')
    const laptop = section?.querySelector<HTMLElement>('[data-cross-device-laptop]')
    const lid = section?.querySelector<HTMLElement>('[data-cross-device-lid]')
    const phone = section?.querySelector<HTMLElement>('[data-cross-device-phone]')
    const screen = lid?.querySelector<HTMLElement>('.device-mockup__screen')
    if (!section || !title || !laptop || !lid || !phone || !screen || !settingsStore.animationsEnabled) return

    const media = gsap.matchMedia()
    const seen = { title: false, laptop: false, phone: false }
    media.add({ compact: '(max-width: 767px)', wide: '(min-width: 768px)' }, (context) => {
      const compact = !!context.conditions?.compact
      const reveal = gsap.timeline({
        defaults: { ease: 'power3.out' },
        scrollTrigger: { trigger: section, start: 'top 80%', once: true },
      })

      if (!seen.title) {
        gsap.set(title, { opacity: 0, y: compact ? 10 : 16 })
        reveal.to(title, { opacity: 1, y: 0, duration: 0.42, clearProps: 'opacity,transform',
          onStart: () => { seen.title = true } }, 0)
      }

      if (!seen.laptop) {
        gsap.set(laptop, { opacity: 0, y: compact ? 14 : 26 })
        gsap.set(lid, { rotateX: compact ? -20 : -38 })
        gsap.set(screen, { opacity: 0.2 })
        reveal
          .to(laptop, { opacity: 1, y: 0, duration: 0.68, clearProps: 'opacity,transform',
            onStart: () => { seen.laptop = true } }, 0.13)
          .to(lid, { rotateX: 0, duration: 0.98, clearProps: 'transform' }, 0.19)
          .to(screen, { opacity: 1, duration: 0.42, clearProps: 'opacity' }, 0.47)
      }

      if (!seen.phone) {
        gsap.set(phone, { opacity: 0, x: compact ? 0 : 20, y: compact ? 16 : 29,
          rotation: compact ? 0 : 4, scale: compact ? 0.98 : 0.95, transformOrigin: '50% 100%' })
        const phoneReveal = {
          opacity: 1, x: 0, y: 0, rotation: 0, scale: 1, duration: compact ? 0.56 : 0.82,
          clearProps: 'opacity,transform,transformOrigin',
          onStart: () => { seen.phone = true },
        }
        if (compact) {
          gsap.to(phone, { ...phoneReveal, ease: 'power3.out',
            scrollTrigger: { trigger: phone.parentElement ?? section, start: 'top 90%', once: true } })
        } else {
          reveal.to(phone, phoneReveal, 0.69)
        }
      }
    })
    return () => media.revert()
  }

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
        end: '+=60%',
        pin: true,
        scrub: 0.5,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onRefresh: () => onSceneRefresh(),
      },
    })
    tl.from(
      '[data-showcase-card="activity"]',
      { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
      0.05,
    )
      .from(
        '[data-showcase-card="session"]',
        { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
        0.2,
      )
      .from(
        '[data-showcase-card="heat"]',
        { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
        0.35,
      )
      .from(
        '[data-showcase-card="habits"]',
        { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
        0.5,
      )
      .from(
        '[data-showcase-card="modes"]',
        { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
        0.65,
      )
      .from(
        '[data-showcase-card="hours"]',
        { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
        0.8,
      )
      .from(
        '[data-showcase-card="tags"]',
        { opacity: 0, y: 26, scale: 0.97, duration: 0.12, ease: 'power2.out' },
        0.92,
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

  matchMediaController.add('(prefers-reduced-motion: no-preference)', registerTailReveals)

  const refresh = (): void => {
    if (!root.isConnected) return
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
  window.clearTimeout(copiedTimer)
  document.removeEventListener('pointerdown', onUsdtOutside, true)
  window.removeEventListener('keydown', onKeydown)
  glowHandle?.dispose()
  glowHandle = null
  window.removeEventListener('resize', layoutFlowWire)
  ScrollTrigger.removeEventListener('refreshInit', holdScrollAnchor)
  ScrollTrigger.removeEventListener('refresh', restoreScrollAfterRefresh)
  window.removeEventListener('resize', holdScrollAnchor, { capture: true })
  window.removeEventListener('wheel', releaseScrollAnchor)
  window.removeEventListener('touchstart', releaseScrollAnchor)
  window.removeEventListener('pointerdown', releaseScrollAnchor)
  releaseScrollAnchor()
  matchMediaController?.revert()
  $lenis.destroyLenis(LENIS_ID)
})
</script>

<template>
  <Lenis id="onboarding-lenis" :options="lenisOptions" :on-scroll="onLenisScroll">
    <div ref="rootRef" class="landing ui-brand-accent" data-no-drag-scroll>
      <a class="skip-link" href="#main">Перейти к содержимому</a>

      <header class="nav" :class="{ 'is-scrolled': scrolled }">
        <div class="nav__inner shell">
          <a class="nav__brand" href="#top" aria-label="COF Board" @click.prevent="scrollToSection('top')">
            <HeaderBrand />
          </a>

          <div class="nav__actions">
            <AppButton class="nav__login" variant="ghost" type="button" @click="openAuth('login')">
              Войти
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
                <AppButton variant="ghost" href="/subscription">Тарифы</AppButton>
                <AppButton
                  class="nav__panel-auth"
                  variant="secondary"
                  type="button"
                  @click="openAuth('register')"
                >
                  Создать аккаунт
                </AppButton>
                <AppButton variant="primary" type="button" @click="startDemo">
                  {{ originRecording ? 'Открыть пустую доску' : 'Попробовать демо' }}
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
                <span class="hero__line-inner">От цели </span>
              </span>
              <span class="hero__line">
                <span class="hero__line-inner">до плана на доске</span>
              </span>
            </h1>

            <p class="hero__lead" data-hero>
              Опишите цель. Тими предложит этапы и задачи.
              Планируйте на компьютере и отмечайте выполненное с телефона.
            </p>

            <div class="hero__actions" data-hero>
              <AppButton
                variant="primary"
                class="hero__cta"
                type="button"
                @click="startDemo"
              >
                {{ originRecording ? 'Открыть пустую доску' : 'Попробовать демо' }}
                <ArrowRight :size="16" aria-hidden="true" />
              </AppButton>
              <AppButton
                variant="secondary"
                class="hero__cta hero__cta--quiet"
                type="button"
                @click="openAuth('register')"
              >
                Создать аккаунт
              </AppButton>
            </div>
          </div>

          <div class="shell hero__stage">
            <div class="stage">
              <div class="hero-shot">
                <picture>
                  <source
                    type="image/jpeg"
                    sizes="(max-width: 767px) 92vw, 94vw"
                    srcset="
                      /images/onboarding/board-preview-720w.jpg   720w,
                      /images/onboarding/board-preview-1440w.jpg 1440w,
                      /images/onboarding/board-preview-1440.jpg  2880w
                    "
                  />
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
              Этапы и задачи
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
                      aria-controls="flow-goal-description"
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

                <div id="flow-goal-description" class="fnode__details">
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
                          v-for="n in stage.tasks.length"
                          :key="n"
                          :class="{ 'is-filled': n <= stage.done }"
                        ></i>
                      </span>
                      <span class="fnode__count">{{ stage.done }} / {{ stage.tasks.length }}</span>
                    </div>

                    <ul v-if="flowPinned[stage.id]" class="fnode__tasks" aria-label="Задачи этапа">
                      <li v-for="(task, taskIndex) in stage.tasks" :key="task" class="fnode__task"
                        :class="{ 'is-done': taskIndex < stage.done }" :title="task">
                        {{ task }}
                      </li>
                    </ul>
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

            <p class="flow__note" data-flow-note aria-hidden="true">
              Добавьте этапы и задачи сами или попросите Тими предложить план.
            </p>
          </div>
        </section>

        <section id="rule" class="rule" aria-labelledby="rule-title">
          <div class="shell rule__inner">
            <h2 id="rule-title" class="rule__title section-title" data-rule-title>Выбирайте главное — действуйте последовательно</h2>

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
                  <p class="rule-col__hint">Задач в архиве: {{ ruleArchivedCount }}</p>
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
              <h2 id="showcase-title" class="showcase__title section-title">Прогресс по дням</h2>
            </div>

            <div id="showcase-widgets" class="showcase__table" :class="{ 'is-expanded': showcaseExpanded }">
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
                    aria-label="Таймер фокус-сессии"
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
                      {{ option }} дн.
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
                  Ещё {{ showcaseHabitTotal - showcaseHabitToday }} не закрыто
                </p>

                <div class="sc-hero__metrics">
                  <span class="sc-metric"><Zap :size="12" aria-hidden="true" /><strong>{{ showcaseAverage }}</strong> в день</span>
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
                      <p>Наборы и свой таймер</p>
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

                <div class="sc-hours" role="img" aria-label="Столбчатый график активности по часам">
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
                      <p>Как часто встречаются теги</p>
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
                  {{ showcaseTags[0]?.share }}% задач · тегов: {{ showcaseTags.length }}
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

            <AppButton
              type="button"
              variant="secondary"
              class="showcase__more"
              aria-controls="showcase-widgets"
              :aria-expanded="showcaseExpanded"
              :aria-label="showcaseExpanded ? 'Свернуть список виджетов' : 'Показать ещё 4'"
              @click="toggleShowcase"
            >
              {{ showcaseExpanded ? 'Свернуть' : 'Ещё 4' }}
            </AppButton>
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

        <LandingTimiIntro />

        <section id="collab" class="collab" aria-labelledby="collab-title">
          <div class="shell collab__inner">
            <div class="collab__head" data-collab-reveal>
              <h2 id="collab-title" class="collab__title section-title">Планируйте вместе на одной доске</h2>
              <p class="collab__note">Совместные доски доступны по подписке.</p>
            </div>
            <CollabMotionBoard class="collab__board" />
          </div>
        </section>

        <section id="cross-device" class="cross-device" aria-labelledby="cross-device-title" data-cross-device>
          <div class="shell cross-device__inner">
            <div class="cross-device__head" data-cross-device-reveal>
              <h2 id="cross-device-title" class="cross-device__title section-title">Работайте с любого устройства</h2>
            </div>

            <div class="cross-device__visual">
              <div class="cross-device__devices">
                <figure class="cross-device__device cross-device__device--laptop">
                  <div class="device-mockup device-mockup--laptop" data-cross-device-laptop>
                    <div class="device-mockup__deck" aria-hidden="true">
                      <img
                        src="/images/onboarding/devices/macbook.png"
                        alt=""
                        loading="lazy"
                        decoding="async"
                        class="device-mockup__shell"
                      />
                    </div>

                    <div class="device-mockup__lid" data-cross-device-lid>
                      <img
                        src="/images/onboarding/devices/macbook.png"
                        alt=""
                        loading="lazy"
                        decoding="async"
                        class="device-mockup__shell"
                      />
                      <div class="device-mockup__screen device-mockup__screen--laptop">
                        <img
                          src="/images/onboarding/app-board-desktop.jpg"
                          alt="COF Board на ноутбуке: визуальное планирование целей и задач"
                          loading="lazy"
                          decoding="async"
                          class="device-mockup__shot"
                        />
                      </div>
                    </div>
                  </div>
                </figure>

                <figure class="cross-device__device cross-device__device--mobile">
                  <div class="device-mockup device-mockup--mobile" data-cross-device-phone>
                    <img
                      src="/images/onboarding/devices/iphone.png"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      class="device-mockup__shell"
                    />
                    <div class="device-mockup__screen device-mockup__screen--mobile">
                      <img
                        src="/images/onboarding/app-timi-mobile.jpg"
                        alt="Мобильный экран Тими в COF Board"
                        loading="lazy"
                        decoding="async"
                        class="device-mockup__shot"
                      />
                    </div>
                  </div>
                </figure>
              </div>

            </div>
          </div>
        </section>

      </main>

      <footer class="footer">
        <div class="shell footer__inner">
          <nav class="footer__nav" aria-label="Ссылки в подвале">
            <NuxtLink to="/subscription">Тарифы</NuxtLink>
            <NuxtLink to="/support">Поддержка</NuxtLink>
            <NuxtLink to="/terms">Условия</NuxtLink>
            <NuxtLink to="/privacy">Конфиденциальность</NuxtLink>
            <button type="button" class="footer__donate" @click="openDonate">
              Поддержать проект
            </button>
          </nav>

          <div class="footer__tail">
            <SocialLinks />
            <p class="footer__copy">© {{ year }} COF&nbsp;Board</p>
          </div>
        </div>
      </footer>

      <Teleport to="body">
        <Transition name="donate-pop">
          <div
            v-if="donateOpen"
            class="donate-overlay"
            role="presentation"
            @click.self="closeDonate"
          >
            <div
              ref="donatePanelRef"
              class="donate-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="donate-title"
              tabindex="-1"
            >
              <button
                class="donate-close"
                type="button"
                aria-label="Закрыть окно поддержки"
                @click="closeDonate"
              >
                <X :size="18" aria-hidden="true" />
              </button>

              <div class="donate-hero">
                <span class="donate-hero__glow" aria-hidden="true"></span>
                <span class="donate-hero__wave" aria-hidden="true"></span>

                <div class="donate-hero__content">
                  <h2 id="donate-title" class="donate-hero__title">
                    Поддержите проект
                  </h2>

                  <p class="donate-hero__text">
                    Если вам нравится COF и вы хотите поддержать его развитие,
                    буду благодарен за любой донат. Даже небольшая сумма поможет
                    оплачивать серверы, развивать проект и делать его лучше.
                    Поддержка не оформляет и не продлевает подписку.
                  </p>
                </div>
              </div>

              <div class="donate-body">
                <div class="donate-body__main">
                  <p class="donate-body__lead">На создание приложений</p>

                  <ul class="donate-rows">
                    <li v-for="app in donateApps" :key="app.id" :class="['drow', `drow--${app.id}`]">
                      <span class="drow__icon" aria-hidden="true">
                        <component :is="app.icon" :size="26" />
                      </span>
                      <span class="drow__label">{{ app.label }}</span>
                    </li>
                  </ul>
                </div>

                <div class="donate-actions">
                  <AppButton
                    class="donate__cta"
                    variant="primary"
                    size="lg"
                    :href="donateUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Поддержать проект на CloudTips (откроется в новой вкладке)"
                  >
                    <PhHeart :size="18" weight="fill" class="donate__heart" aria-hidden="true" />
                    <span>Поддержать на CloudTips</span>
                  </AppButton>

                <div ref="usdtRef" class="donate-usdt" :class="{ 'is-open': usdtOpen }">
                  <button
                    ref="usdtToggleRef"
                    class="donate-usdt__toggle"
                    type="button"
                    :aria-expanded="usdtOpen"
                    aria-controls="donate-usdt-address"
                    @click="usdtOpen = !usdtOpen"
                  >
                    <span class="donate-usdt__title">USDT</span>
                    <ChevronDown
                      :size="16"
                      class="donate__chev"
                      :class="{ 'is-open': usdtOpen }"
                      aria-hidden="true"
                    />
                  </button>

                  <div v-show="usdtOpen" id="donate-usdt-address" class="donate-usdt__body">
                    <code class="donate-usdt__value">{{ usdtTrc20Address }}</code>
                    <span class="donate-usdt__net">TRC-20</span>
                    <button
                      v-if="canCopyAddress"
                      class="donate-usdt__copy"
                      :class="{ 'is-copied': addressCopied }"
                      type="button"
                      :aria-label="addressCopied ? USDT_COPIED_TEXT : 'Скопировать адрес USDT TRC-20'"
                      @click="copyUsdtAddress"
                    >
                      <PhCheck v-if="addressCopied" :size="18" weight="bold" aria-hidden="true" />
                      <PhCopy v-else :size="18" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                </div>
              </div>
            </div>
          </div>
        </Transition>
      </Teleport>

      <ToastContainer />
      <AnalyticsConsent placement="landing" />
    </div>
  </Lenis>
</template>

<style scoped lang="scss">
.landing,
.nav__panel {
  --landing-gutter: clamp(var(--space-4), 4vw, var(--space-8));
  --landing-nav-height: var(--space-16);
  --landing-nav-top: env(safe-area-inset-top, 0px);
  --landing-nav-edge: max(var(--landing-gutter), env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px));

  @media (max-width: 767px) {
    --landing-nav-height: var(--space-14);
  }
}

.landing {
  --content-max: 1200px;

  --section-pad-block: clamp(var(--space-10), 8vw, var(--space-16));
  --section-gap: var(--space-6);

  position: relative;
  min-block-size: 100vh;
  padding-block-start: calc(var(--landing-nav-height) + var(--landing-nav-top));
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: var(--font-sans);

  img {
    -webkit-user-drag: none;
  }
}

.shell {
  inline-size: min(
    calc(100% - 2 * var(--landing-gutter)),
    var(--content-max)
  );
  margin-inline: auto;
}

.section-title {
  margin: 0;
  max-inline-size: 100%;
  color: var(--color-text-primary);
  font-family: var(--font-display);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: -0.01em;
  line-height: var(--heading-display-leading);
  text-align: center;
  text-wrap: balance;
  overflow-wrap: break-word;
  justify-self: stretch;
}

@media (max-width: 767px) {
  .section-title {
    font-size: var(--text-xl);
    letter-spacing: 0;
  }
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
  padding-block-start: var(--landing-nav-top);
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
  inline-size: min(calc(100% - 2 * var(--landing-nav-edge)), var(--content-max));
  min-block-size: var(--landing-nav-height);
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
    outline: 2px solid var(--color-text-primary);
    outline-offset: 2px;
  }

  img {
    display: block;
  }
}

.nav__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-inline-start: auto;
}

.nav__actions .nav__theme,
.nav__burger,
.nav__panel-close {
  flex: 0 0 var(--touch-target);
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border-radius: var(--radius-full);
  cursor: pointer;

  :deep(svg) {
    display: block;
    inline-size: var(--control-glyph);
    block-size: var(--control-glyph);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.nav__actions .nav__theme {
  box-shadow: none;
  color: var(--color-text-secondary);
}

.nav__actions .nav__login {
  min-block-size: var(--touch-target);
  block-size: var(--touch-target);
  padding-inline: var(--space-3);
}

.nav__burger {
  display: none;
  border: var(--ui-border);
  background: transparent;
  color: var(--color-text-secondary);
}

.nav__panel {
  @include ui-overlay-surface;
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: flex;
  flex-direction: column;
  justify-content: center;
  inline-size: 100%;
  padding-block: calc(env(safe-area-inset-top, 0px) + var(--space-6))
    calc(env(safe-area-inset-bottom, 0px) + var(--space-6));
  padding-inline: max(var(--space-4), env(safe-area-inset-left, 0px))
    max(var(--space-4), env(safe-area-inset-right, 0px));
  border: none;
  border-radius: 0;

}

.nav__panel-close {
  position: absolute;
  inset-block-start: calc(var(--landing-nav-top) + (var(--landing-nav-height) - var(--touch-target)) / 2);
  inset-inline-end: var(--landing-nav-edge);
  display: inline-flex;
  border: var(--ui-border);
  background: transparent;
  color: var(--color-accent);
}

.nav__panel-actions {
  display: grid;
  gap: var(--space-3);
  inline-size: 100%;
  max-inline-size: 420px;
  margin-inline: auto;
}

.nav__panel-actions .nav__panel-auth {
  inline-size: 100%;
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
  font-family: var(--font-display);
  font-size: var(--heading-hero);
  font-weight: var(--weight-bold);
  letter-spacing: -0.01em;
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
  background: transparent;
}

@media (hover: hover) and (pointer: fine) {
  .hero__actions .hero__cta--quiet:hover:not(:disabled):not([data-disabled]) {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }
}

.hero__stage {
  position: relative;
  z-index: 2;
  max-inline-size: 880px;
  margin-block-start: clamp(var(--space-10), 8vh, calc(var(--space-16) * 1.25));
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
  overflow-wrap: anywhere;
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
  color: var(--color-accent);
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

.fnode__tasks {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fnode__task {
  @include board-task-strip;
  @include text-ellipsis;
  color: var(--text);
  font-size: var(--text-xs);
  line-height: var(--space-5);

  &.is-done {
    color: var(--dim);
    text-decoration: line-through;
  }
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

  .fnode__chev[aria-expanded="true"] svg {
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
  visibility: hidden;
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
  min-block-size: auto;
  padding-block-start: var(--section-pad-block);
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.rule__inner {
  --rule-board-width: 1120px;
  display: grid;
  justify-items: center;
  gap: var(--section-gap);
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
  gap: var(--space-8);
  inline-size: 100%;
  max-inline-size: var(--rule-board-width);
  padding-block: var(--space-6);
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
  gap: var(--space-8);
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
  @include nest-shell(var(--radius-lg), var(--space-2));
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
  --card-pad: var(--space-4);
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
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

.sr-only {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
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
    font-family: var(--font-display);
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

@media (min-width: 768px) {
  .showcase .showcase__more {
    display: none;
  }
}

@media (max-width: 767px) {
  .showcase__table:not(.is-expanded) > .showcase-card:nth-of-type(n + 4) {
    display: none;
  }

  .showcase__more {
    min-block-size: var(--space-11);
    margin-block-start: var(--space-3);
    justify-self: center;
    font-size: var(--text-sm);
  }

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

.footer {
  padding-block-end: env(safe-area-inset-bottom, 0px);
}

.footer__inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3) var(--space-5);
  min-block-size: var(--space-16);
  padding-block: var(--space-4);
}

.footer__nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);

  a,
  .footer__donate {
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    min-block-size: var(--touch-target);
    padding: 0;
    border: none;
    background: none;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-align: start;
    overflow-wrap: anywhere;
    text-decoration: none;
    cursor: pointer;
    transition: color var(--transition-standard);

    &:hover {
      color: var(--color-text-primary);
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
  }

  .footer__donate {
    color: var(--color-accent);

    &:hover {
      color: color-mix(in srgb, var(--color-accent) 78%, var(--color-text-primary));
    }
  }
}

.footer__tail {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.footer__copy {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  text-align: end;
}

@media (max-width: 1100px) {
  .footer__inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .footer__nav,
  .footer__tail {
    justify-content: space-between;
    gap: var(--space-2);
  }

  .footer__tail {
    flex-wrap: wrap;
  }

  .footer__copy {
    margin-inline-start: auto;
  }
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
      --card-pad: var(--space-2);
      gap: 0;
      min-block-size: 0;
    }

    .rule-card__title {
      @include text-clamp(2);
      white-space: normal;
    }

    .rule-card__tags,
    .rule-card__actions {
      display: none;
    }
  }
}

@media (max-width: 767px) {
  .nav__inner {
    gap: var(--space-2);
  }

  .nav__burger {
    display: inline-flex;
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
  .footer__nav {
    display: grid;
    grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
    gap: 0 var(--space-5);
    justify-content: space-between;
    justify-items: start;
  }

  .footer__nav .footer__donate {
    grid-column: 1 / -1;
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

  .rule-col--quiet .rule-slot,
  .rule-col--quiet .rule-col__add {
    display: none;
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

.donate-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto minmax(0, 0.4fr);
  align-items: start;
  justify-items: center;
  padding: max(var(--space-4), env(safe-area-inset-top, 0px))
    max(var(--space-4), env(safe-area-inset-right, 0px))
    max(var(--space-4), env(safe-area-inset-bottom, 0px))
    max(var(--space-4), env(safe-area-inset-left, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
  @include ui-overlay-scrim;
}

.donate-panel {
  @include ui-overlay-surface;
  --donate-glow: var(--color-glow);

  position: relative;
  display: grid;
  grid-row: 2;
  grid-template-columns: minmax(0, 1.14fr) minmax(0, 0.86fr);
  inline-size: min(100%, 1140px);
  min-block-size: min(calc(100dvh - 2 * var(--space-10)), 600px);
  max-block-size: min(calc(100dvh - 2 * var(--space-6)), 760px);
  overflow: hidden;


  &:focus {
    outline: none;
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.donate-close {
  position: absolute;
  inset-block-start: var(--space-3);
  inset-inline-end: var(--space-3);
  z-index: 2;
  display: grid;
  place-items: center;
  inline-size: var(--space-9);
  block-size: var(--space-9);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-1) 76%, transparent);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-surface-2);
      color: var(--color-text-primary);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.donate-hero {
  position: relative;
  display: grid;
  align-content: center;
  padding: clamp(var(--space-7), 3.4vw, var(--space-10));
  overflow: hidden;
  background: var(--color-glow-ink);
  color: var(--color-on-glow);
  text-align: center;
  isolation: isolate;
}

.donate-hero__glow {
  position: absolute;
  inset: -12%;
  z-index: -1;
  background: radial-gradient(
    ellipse 108% 88% at 50% 50% in oklab,
    transparent 40%,
    color-mix(in srgb, var(--color-glow-deep) 58%, transparent) 66%,
    color-mix(in srgb, var(--color-glow) 82%, transparent) 86%,
    color-mix(in srgb, var(--color-glow-soft) 72%, transparent) 100%
  );
  filter: saturate(1.5) blur(2px);
  animation: donate-spread 18s ease-in-out infinite alternate;
}

.donate-hero__wave {
  position: absolute;
  inset: -45%;
  z-index: -1;
  background: conic-gradient(
    from var(--donate-spin, 0deg) in oklab,
    transparent 0deg,
    color-mix(in srgb, var(--color-glow-soft) 100%, transparent) 30deg,
    color-mix(in srgb, var(--color-glow) 92%, transparent) 58deg,
    transparent 108deg,
    transparent 176deg,
    color-mix(in srgb, var(--color-glow) 96%, transparent) 214deg,
    color-mix(in srgb, var(--color-glow-soft) 80%, transparent) 244deg,
    transparent 300deg
  );
  mask-image: radial-gradient(
    closest-side,
    transparent 50%,
    black 78%,
    color-mix(in srgb, black 70%, transparent) 94%,
    transparent 100%
  );
  filter: blur(12px);
  opacity: 1;
  animation: donate-spin 26s linear infinite;
  pointer-events: none;
}

@keyframes donate-spread {
  from {
    opacity: 0.78;
    transform: scale(0.95);
  }

  to {
    opacity: 1;
    transform: scale(1.09);
  }
}

@keyframes donate-spin {
  to {
    --donate-spin: 360deg;
  }
}

.donate-hero__content {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  inline-size: 100%;
  max-inline-size: 32rem;
  margin-inline: auto;
}

.donate-hero__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: normal;
  line-height: var(--heading-display-leading);
  text-wrap: balance;
}

.donate-hero__text {
  margin: 0;
  max-inline-size: 100%;
  color: rgba(255, 255, 255, 0.8);
  font-size: var(--text-lg);
  line-height: var(--leading-relaxed);
  text-wrap: pretty;
}

.donate-body {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: var(--space-5);
  min-block-size: 0;
  padding: clamp(var(--space-6), 3vw, var(--space-8));
  padding-block-start: calc(clamp(var(--space-6), 3vw, var(--space-8)) + var(--space-4));
  overflow-y: auto;
  overscroll-behavior: contain;
}

.donate-rows {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.drow {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
  padding: var(--space-4) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  box-shadow: var(--shadow-xs);
  text-align: center;
}

.drow__icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-10);
  block-size: var(--space-10);
}

.drow__label {
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.drow--ios .drow__icon {
  color: var(--brand-apple);
}

.drow--android .drow__icon {
  color: var(--brand-android);
}

.drow--windows .drow__icon {
  color: color-mix(in srgb, var(--brand-windows) 72%, var(--color-on-glow));
}

html.light-theme .drow--ios .drow__icon {
  color: var(--color-glow-ink);
}

html.light-theme .drow--windows .drow__icon {
  color: var(--brand-windows);
}

.donate-body__main {
  display: grid;
  flex: 1;
  align-content: center;
  justify-items: center;
  gap: var(--space-5);
}

.donate-body__lead {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  text-align: center;
  text-wrap: balance;
}

.donate-rows {
  inline-size: 100%;
}

.donate-actions {
  display: grid;
  gap: var(--space-2);
  margin-block-start: auto;
}

.donate__heart {
  color: var(--color-error);
}

.donate-usdt {
  position: relative;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
}

.donate-usdt__toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  inline-size: 100%;
  min-block-size: var(--control-height-lg);
  padding-inline: var(--space-4);
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-accent);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  text-align: start;
  cursor: pointer;
  transition: color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: color-mix(in srgb, var(--color-accent) 78%, var(--color-text-primary));
    }
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--color-accent) 52%, transparent);
  }
}

.donate-usdt__title {
  min-inline-size: 0;
}

.donate__chev {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  transition: transform var(--transition-standard);

  &.is-open {
    transform: rotate(180deg);
  }
}

.donate-usdt__body {
  position: absolute;
  inset-inline: 0;
  inset-block-end: calc(100% + var(--space-2));
  z-index: 4;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  padding-inline-start: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-lg);
}

.donate-usdt__value {
  flex: 1 1 auto;
  min-inline-size: 0;
  color: var(--color-text-primary);
  font-family: ui-monospace, 'SF Mono', 'Cascadia Mono', monospace;
  font-size: var(--text-sm);
  letter-spacing: 0.01em;
  line-height: var(--leading-normal);
  overflow-wrap: anywhere;

  &.is-selectable {
    user-select: all;
  }
}

.donate-usdt__net {
  flex: 0 0 auto;
  padding: var(--space-1) var(--space-2);
  border: 1px solid color-mix(in srgb, var(--color-glow) 34%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-glow) 12%, transparent);
  color: color-mix(in srgb, var(--color-glow) 42%, var(--color-text-primary));
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.06em;
  line-height: var(--leading-tight);
}

.donate-usdt__copy {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  inline-size: var(--space-9);
  block-size: var(--space-9);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-accent);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    border-color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--color-glow) 46%, transparent);
      color: var(--color-text-primary);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--color-glow);
    outline-offset: 2px;
  }

  &.is-copied {
    border-color: color-mix(in srgb, var(--color-success) 52%, transparent);
    color: var(--color-success);
  }
}

:global(html.is-donate-open),
:global(html.is-donate-open body) {
  overflow: hidden;
}

.donate-pop-enter-active,
.donate-pop-leave-active {
  transition: opacity var(--transition-emphasized);

  .donate-panel {
    transition:
      opacity var(--transition-emphasized),
      transform var(--transition-emphasized);
  }
}

.donate-pop-enter-from,
.donate-pop-leave-to {
  opacity: 0;

  .donate-panel {
    opacity: 0;
    transform: translateY(var(--space-4)) scale(0.985);
  }
}

@media (max-width: 900px) {
  .donate-overlay {
    padding: max(var(--space-3), env(safe-area-inset-top, 0px))
      max(var(--space-3), env(safe-area-inset-right, 0px))
      max(var(--space-3), env(safe-area-inset-bottom, 0px))
      max(var(--space-3), env(safe-area-inset-left, 0px));
  }

  .donate-panel {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    min-block-size: 0;
    max-block-size: min(92dvh, 760px);
  }

  .donate-hero {
    padding-block: var(--space-7);
  }

  .donate-hero__content {
    gap: var(--space-3);
  }

  .donate-body {
    justify-content: flex-start;
    padding: var(--space-5);
  }
}

@media (max-width: 767px) {
  .donate-panel {
    max-block-size: min(calc(100dvh - 2 * var(--space-3)), 720px);
  }

  .donate-hero {
    padding-block: var(--space-5);
    padding-inline: var(--space-4);
  }

  .donate-hero__content {
    padding-inline: var(--space-5);
    gap: var(--space-2);
  }

  .donate-hero__title {
    font-size: var(--text-3xl);
  }

  .donate-hero__text {
    font-size: var(--text-md);
    line-height: var(--leading-normal);
  }

  .donate-body {
    gap: var(--space-4);
    padding: var(--space-4);
  }

  .donate-rows {
    gap: var(--space-2);
  }

  .drow {
    padding: var(--space-4) var(--space-2);
  }

  .drow__icon {
    block-size: var(--space-8);
  }

  .drow__label {
    font-size: var(--text-sm);
  }

  .donate-body__lead {
    font-size: var(--text-lg);
  }

  .donate-usdt__toggle {
    min-block-size: var(--touch-target);
  }
}

@media (max-width: 420px) {
  .donate-hero__title {
    font-size: var(--text-2xl);
  }

  .donate-hero__content {
    padding-inline-end: var(--space-9);
  }
}

@media (max-height: 560px) {
  .donate-panel {
    max-block-size: calc(100dvh - 2 * var(--space-3));
    overflow-y: auto;
  }

  .donate-hero {
    padding-block: var(--space-5);
  }
}

@media (prefers-reduced-motion: reduce) {
  .donate__chev {
    transition: none;
  }

  .donate-hero__glow,
  .donate-hero__wave {
    animation: none;
  }

  .donate-pop-enter-from .donate-panel,
  .donate-pop-leave-to .donate-panel {
    transform: none;
  }
}

.collab {
  position: relative;
  isolation: isolate;
  display: grid;
  gap: var(--section-gap);
  padding-block: var(--section-pad-block);
  padding-bottom: clamp(var(--space-8), 6vw, var(--space-12));
  align-content: center;
}

.collab__inner {
  display: grid;
  gap: var(--space-8);
  align-content: center;
}

.collab__head {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
}

.collab__note {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  text-align: center;
}

.cross-device {
  position: relative;
  display: grid;
  align-content: center;
  padding-block: clamp(var(--space-12), 10vw, var(--space-16));
  isolation: isolate;
  overflow: hidden;
}

.cross-device__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(var(--space-6), 4vw, var(--space-10));
  max-inline-size: 1200px;
  margin-inline: auto;
  padding-inline: var(--space-6);
}

.cross-device__head {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  inline-size: 100%;
  text-align: center;
}

.cross-device__title {
  max-inline-size: min(30ch, 100%);
  margin-inline: auto;
  font-weight: var(--weight-medium);
}

.cross-device__visual {
  position: relative;
  display: grid;
  justify-items: center;
  gap: var(--space-4);
}

.cross-device__devices {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: end;
  inline-size: 100%;
  max-inline-size: 1050px;
  margin-inline: auto;
  padding-block-end: var(--space-5);
}

.cross-device__device {
  position: relative;
  display: grid;
  min-inline-size: 0;
  margin: 0;
}

.cross-device__device--laptop {
  grid-area: 1 / 1 / 2 / 12;
}

.cross-device__device--mobile {
  z-index: 3;
  grid-area: 1 / 10 / 2 / 13;
  inline-size: clamp(132px, 85%, 218px);
  margin-block-end: calc(-1 * var(--space-3));
  justify-self: end;
}

.device-mockup {
  position: relative;
  inline-size: 100%;
}

.device-mockup__shell {
  display: block;
  inline-size: 100%;
  block-size: auto;
  user-select: none;
  -webkit-user-drag: none;
}

.device-mockup--laptop {
  aspect-ratio: 1653 / 949;
  perspective: 1400px;
  filter: drop-shadow(var(--shadow-lg));
}

.device-mockup__deck,
.device-mockup__lid {
  position: absolute;
  inset: 0;
}

.device-mockup__deck .device-mockup__shell,
.device-mockup__lid .device-mockup__shell {
  block-size: 100%;
}

.device-mockup__deck {
  z-index: 1;
}

.device-mockup__deck .device-mockup__shell {
  clip-path: inset(96.2065% 0 0 0);
}

.device-mockup__lid {
  z-index: 2;
  transform-origin: 50% 96.2065%;
  transform: rotateX(0deg);
  backface-visibility: hidden;
}

.device-mockup__lid .device-mockup__shell {
  clip-path: inset(0 0 3.7935% 0);
}

.device-mockup--mobile {
  aspect-ratio: 735 / 1523;
  filter: drop-shadow(var(--shadow-md));
}

.device-mockup__screen {
  position: absolute;
  overflow: hidden;
  background: var(--color-bg);
}

.device-mockup__screen--laptop {
  inset: 6.6386% auto auto 11.3128%;
  inline-size: 77.3745%;
  block-size: 84.0885%;
  border-radius: 0.6% / 1%;
}

.device-mockup--mobile .device-mockup__shell {
  position: relative;
  z-index: 2;
}

.device-mockup__screen--mobile {
  inset: 1.5758% auto auto 3.9456%;
  inline-size: 92.1088%;
  block-size: 96.8483%;
  /* Радиус выреза экрана в рамке — иначе квадратные углы скрина торчат. */
  border-start-start-radius: 8% 3.6%;
  border-start-end-radius: 8% 3.6%;
  border-end-start-radius: 8% 3.6%;
  border-end-end-radius: 8% 3.6%;
}

.device-mockup__shot {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  object-position: center top;
}

@media (max-width: 767px) {
  .cross-device__devices {
    grid-template-columns: minmax(0, 1fr);
    max-inline-size: 560px;
    gap: var(--space-5);
    padding-block-end: 0;
  }

  .cross-device__device--laptop,
  .cross-device__device--mobile {
    grid-area: auto;
  }

  .cross-device__device--mobile {
    inline-size: clamp(112px, 45%, 156px);
    margin-block-end: 0;
    justify-self: center;
  }
}

</style>
