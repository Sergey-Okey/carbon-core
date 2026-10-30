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
import { PhCheck, PhCopy, PhFlag, PhHeart, PhRocketLaunch, PhTarget, PhTrendUp } from '@phosphor-icons/vue'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { DEMO_COLLABORATORS, seedDemoWorkspaceIfNeeded } from '~/utils/demoSeed'

definePageMeta({
  layout: false,
})

useSeoMeta({
  title: 'COF Board — цели и задачи с ИИ-агентом',
  description:
    'Опишите желание словами — COF Board соберёт цель, этапы и задачи. Доска, привычки, фокус и аналитика. Демо без регистрации.',
  ogTitle: 'COF Board — от желания до плана за один разговор',
  ogDescription:
    'ИИ-агент собирает цель, ветки и задачи на доске. Привычки, фокус-сессии и аналитика. Демо без регистрации.',
  ogType: 'website',
  ogUrl: 'https://cof-board.com/onboarding',
  // large_image, а не summary: у лендинга есть og:image 1200×630, и превью
  // разворачивается только с этим значением.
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
          'Планировщик с ИИ-агентом: собирает цель, ветки, этапы и задачи на одной доске. Привычки, фокус-сессии и аналитика.',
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
let dayGlowHandle: HeroGlowHandle | null = null

// Хвостовые триггеры (пятая, шестая и седьмая секции) не регистрируются в момент
// сборки сцены: они собраны в функцию и вызываются ПОСЛЕ регистраций пина
// `#showcase`. Пока эта функция не вызвана, pin-spacing заглушки (`end: '+=180%'`)
// ещё нет в документе, поэтому start/end хвоста считались бы по укороченному
// документу и стреляли бы на ~1620 px раньше реального входа секций во вьюпорт.
// Живёт на уровне модуля (как `matchMediaController`): объявление внутри
// `onMounted` сузило бы тип до `null` и вызов не прошёл бы проверку типов.
let registerTailReveals: (() => void) | null = null

const LENIS_ID = 'onboarding-lenis'

function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
}

function closeMenu(): void {
  menuOpen.value = false
}

function scrollToSection(id: string): void {
  closeMenu()
  const target = document.getElementById(id)
  if (!target) return

  if (prefersReduced) {
    target.scrollIntoView({ block: 'start' })
    return
  }

  const nav = document.querySelector<HTMLElement>('.nav')
  const offset = -((nav?.getBoundingClientRect().height ?? 0) + 16)
  const lenis = $lenis.getLenis(LENIS_ID)
  if (lenis) {
    lenis.scrollTo(target, { offset, duration: 0.8 })
    return
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function onLenisScroll(state: { scroll: number }): void {
  ScrollTrigger.update()
  scrolled.value = state.scroll > 12
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menuOpen.value) closeMenu()
}

// Узлы сцены — настоящие этапы демо-доски (utils/demoSeed.ts, ряд 5) со своими
// иконками и описаниями. Счётчик цели собран из этапов: ровно так же делает
// collectBranchTaskIds в branches.store — у ветки своего списка задач нет.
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
    'Доска держит весь путь: цель, этапы и задачи на сегодня.',
}

// Как на доске: раскрытие по наведению плюс кнопка-шеврон, чтобы закрепить
// описание с клавиатуры.
const flowPinned = ref<Record<string, boolean>>({})

function toggleFlowNode(id: string): void {
  flowPinned.value = { ...flowPinned.value, [id]: !flowPinned.value[id] }
}

// Дуга повторяет геометрию ребра Vue Flow с default-настройками доски
// (type: 'default', curvature: 0): опорные точки на середине пути, на одной
// линии с соответствующим портом. Поэтому связь выглядит как настоящая.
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

// Линии строятся по фактическим центрам хендлов. На десктопе цель и колонка
// этапов стоят напротив друг друга и связи расходятся веером; на мобильном всё
// встаёт в колонку, и связи идут последовательно — от нижнего хендла узла к
// верхнему следующего.
function layoutFlowWire(): void {
  const rail = flowRailRef.value
  const svg = rail?.querySelector<SVGSVGElement>('.flow__svg')
  if (!rail || !svg) return

  const width = rail.clientWidth
  const height = rail.clientHeight
  if (!width || !height) return

  // offsetLeft/offsetTop отсчитываются от padding-бокса родителя, поэтому на
  // каждом шаге добавляем его рамку: без неё точка попадает внутрь карточки,
  // а не на её кромку. Мерить getBoundingClientRect нельзя — карточки уже
  // сдвинуты твидами `from`, и дуга встала бы по стартовым позициям анимации.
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

  // Ось берём из раскладки, а не из координат: на мобильном узлы в колонку,
  // даже когда анимация ещё раздвинула их по горизонтали.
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

// Горизонты — те же четыре колонки, которые собирает TaskSections.vue, и
// настоящие открытые задачи демо (utils/demoSeed.ts, ряд 413): по три на
// горизонт, потому что лимит активных — три (stores/tasks.store.ts, canAddTask).
// Тексты подсказок и буквы — дословно из контролов списка и карточки задачи.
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

// Буквы возврата — `HORIZON_OPTIONS` и `HORIZON_LETTERS` из карточки задачи.
const ruleDots = [
  { letter: 'Д', label: 'Переместить на день' },
  { letter: 'Н', label: 'Переместить на неделю' },
  { letter: 'М', label: 'Переместить на месяц' },
  { letter: 'Г', label: 'Переместить на год' },
]

// Архивная карточка — та же «Созвон по API»: метка горизонта остаётся, а
// `aria-label` чипа дословно повторяет карточку задачи.
const ruleArchivedCard = {
  id: 'demo-day-open-3',
  title: 'Созвон по API',
  badge: 'Д',
  chipLabel: 'Архив · День',
  tags: [ruleTags.work],
}

// Живая колонка меняется от прогресса прокрутки, а не от выдуманных событий:
// счётчик, погасшая кнопка «Добавить» и архив переключаются дискретно — так же,
// как стор сравнивает число активных задач с лимитом. Границы совпадают с
// позициями твидов в таймлайне ниже.
const ruleDayCount = ref(3)
const ruleArchivedCount = ref(0)

// Подсказка лимита — часть сцены: без прокрутки-скраба она висела бы поверх
// первой карточки навсегда, а в реальном списке её показывают по наведению.
const ruleScrubbing = ref(false)

function syncRuleScene(progress: number): void {
  const count =
    progress < 0.14 ? 0 : progress < 0.21 ? 1 : progress < 0.28 ? 2 : progress < 0.56 ? 3 : 2
  if (ruleDayCount.value !== count) ruleDayCount.value = count

  const archived = progress >= 0.7 ? 1 : 0
  if (ruleArchivedCount.value !== archived) ruleArchivedCount.value = archived
}

// ── Витрина виджетов ──────────────────────────────────────────────────────────
// Семь карточек — плитки экранов «Фокус» и «Аналитика», снятые один в один:
// шапка с иконкой и подзаголовком — из `AnalyticsWidgetShell.vue:19`, тексты —
// из `AnalyticsPanel.vue` и `FocusPanel.vue`, числа — из демо-сида.

// Паттерн активности — `buildActivityHistory` (utils/demoSeed.ts:45).
const showcaseActivity = [
  2, 5, 7, 6, 8, 3, 1,
  4, 6, 9, 7, 8, 2, 0,
  5, 8, 10, 9, 11, 4, 2,
  3, 7, 8, 6, 9, 5, 1,
  6, 8,
]

// «Тепловая карта»: ступень ячейки — `levelForCount` (AnalyticsHeatmap.vue:98),
// подпись footer — `activeDays` того же виджета.
function showcaseLevel(count: number): number {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count <= 3) return 2
  if (count <= 6) return 3
  return 4
}

const showcaseHeat = showcaseActivity.map(showcaseLevel)
const showcaseActiveDays = showcaseActivity.filter((count) => count > 0).length

// «Выполнения» стоят на периоде по умолчанию — 14 дней (`stores/ui.store.ts:70`).
const showcaseRangeOptions = [7, 14, 30]
const showcaseRangeDays = 14
const showcaseDays = showcaseActivity.slice(-showcaseRangeDays)
const showcaseDaysMax = Math.max(...showcaseDays)
const showcaseBars = showcaseDays.map((count) =>
  Math.max(count > 0 ? 4 : 0, (count / showcaseDaysMax) * 100)
)
// Среднее за период — `periodAverage` (useAnalyticsMetrics.ts:138), тренд —
// вторая половина периода против первой (`computeActivityTrend`, utils/analyticsMath.ts:16).
const showcaseAverage = (
  showcaseDays.reduce((sum, count) => sum + count, 0) / showcaseDays.length
).toFixed(1)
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
// Обе оси — те же `yTicks` и `xTicks`, что строит `AnalyticsLineChart.vue:125`.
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

// «Часы пик»: закрытия расставляются по часам тем же шагом, что
// `buildCompletionLogFromHistory` (utils/demoSeed.ts:65), наружу виджет отдаёт
// восемь лучших часов по убыванию (`useAnalyticsMetrics.ts:211`).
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

// «Привычки»: в сиде девять привычек, пять закрыты сегодня
// (utils/demoSeed.ts:337-402). Прогресс — `habitsProgress`, число тиков —
// `AnalyticsHeroProgress` (по умолчанию 24), метрики — `habitMetrics`.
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

// «Теги»: пара задача×тег в сиде — 26/16/13/9/7 (`grep -o 'tagIds\.\w+'
// utils/demoSeed.ts`); `share` считает `tagStats` (useAnalyticsMetrics.ts:515),
// длину полосы — `AnalyticsTagChart.vue:78`.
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

// «Сессия»: пресеты и длительности — `presets` (FocusPanel.vue:426) и
// `DEFAULT_DURATIONS` (utils/focusTimer.ts:38), цвета — `BUILTIN_COLORS`
// (FocusPanel.vue:317).
const showcasePresets = [
  { key: 'focus', label: 'Фокус', minutes: 25, icon: Target, color: 'var(--accent)' },
  { key: 'short', label: 'Пауза', minutes: 5, icon: Coffee, color: 'var(--warning)' },
  { key: 'long', label: 'Отдых', minutes: 15, icon: Timer, color: 'var(--success)' },
]

// Идёт 25-минутная сессия: осталось 18:40, кольцо заполнено на четверть — ровно
// так, как считают `progress` и `ringTicks` в FocusPanel.vue:585.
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

// Подписи к столу — аннотации от руки: росчерк-указатель на карточку и слово в
// боковом поле. `top` — высота росчерка от верха стола, она выведена из покоя
// карточек: «Сессия» starts at 0, «Привычки» на 52 %, «Теги» на 31 %.
// `tilt` у каждой свой: четыре подписи, положенные под одним углом, выглядят
// как штамповка, а не как четыре отдельных замечания.
// `at` — момент в скраб-таймлайне, сразу после того как ложится карточка-
// адресат: «виджеты» указывают на «Сессию» (0.29), «персонализация» на
// «Привычки» (0.55), «аналитика» на «Теги» (0.92).
// `lead` — путь пера в viewBox 92×40: росчерк идёт слева направо и кончается
// стрелкой; для правого поля зеркалим его по X. Первый вариант с петлёй —
// «можно и с петлёй», второй — просто дуга.
// Агент к столу не относится: его показывает нижняя навигация телефона в
// пятой секции, поэтому на широком экране у него своя выноска, а в чипах он
// стоит в общем ряду.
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
    text: 'персонализация',
    side: 'left',
    top: '74%',
    tilt: '-2deg',
    at: 0.56,
    lead: 'M2 30c14 4 26-2 32-12 3-5-4-8-6-2-3 9 10 18 28 16 10-1 18-5 26-10M73 15l10 6-9 8',
  },
  { key: 'agent', text: 'ИИ-агент', side: 'phone', top: '0%', tilt: '4deg', at: 0, lead: '' },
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

// ── Секции 6–7 («общая доска» и «поддержать») ─────────────────────────────────
// Тексты обоих секций утверждены редакцией и стоят дословно; в скрипте только
// данные repeat-блоков и логика копирования адреса — своих формулировок здесь
// нет.
const collabPoints = [
  {
    title: 'Пригласить',
    text: 'Передайте код приглашения или позовите друга из списка — он войдёт сам.',
  },
  {
    title: 'Разные права',
    text: 'Владелец решает, кто двигает этапы, а кто только смотрит; роль меняется в любой момент.',
  },
  {
    title: 'Живой холст',
    text: 'У каждого — свой курсор с именем: видно, кто на доске и куда смотрит.',
  },
]

const collabRoles = ['Владелец', 'Редактор', 'Наблюдатель', 'Копия']

// Курсоры на кадре доски: имена и цвета — демо-данные из utils/demoSeed.ts,
// тот же профиль «Алекс», что сидится в демо-воркспейс, и второй участник.
const collabOwner = DEMO_COLLABORATORS[0]
const collabDrifter = DEMO_COLLABORATORS[1]

const donateUrl = 'https://pay.cloudtips.ru/p/f36fd8ac'
const usdtTrc20Address = 'TXjoHFudFFQT6hXSqb55xz5W2KQUAAbnF8'
const USDT_COPIED_TEXT = 'Адрес скопирован'
const USDT_COPY_FAILED_TEXT = 'Не удалось скопировать адрес'
// Подтверждение живёт полторы секунды и возвращается к idle — та же длительность,
// что у коротких статусов в модалке доступа и в профиле.
const COPY_FEEDBACK_MS = 1500

const { trigger: triggerFeedback } = useFeedback()

// Кнопку рендерим только если буфер обмена действительно доступен: в unsafe-
// контексте `navigator.clipboard` нет, и кнопка, которая гарантированно не
// работает, была бы ловушкой. Адрес при этом остаётся видимой строкой.
const canCopyAddress = ref(false)
const addressCopied = ref(false)
const copyFeedback = ref('')
let copyFeedbackTimer: number | undefined

const copyTone = computed(() => {
  if (!copyFeedback.value) return ''
  return addressCopied.value ? 'is-success' : 'is-error'
})

function resetCopyFeedback(): void {
  addressCopied.value = false
  copyFeedback.value = ''
}

async function copyUsdtAddress(): Promise<void> {
  const clipboard = navigator.clipboard
  if (!clipboard?.writeText) return

  try {
    await clipboard.writeText(usdtTrc20Address)
    addressCopied.value = true
    copyFeedback.value = USDT_COPIED_TEXT
    void triggerFeedback('success')
  } catch {
    // При отказе метка кнопки остаётся idle — показывать «скопировано», когда
    // адрес не ушёл в буфер, нельзя.
    addressCopied.value = false
    copyFeedback.value = USDT_COPY_FAILED_TEXT
    void triggerFeedback('error')
  }

  window.clearTimeout(copyFeedbackTimer)
  copyFeedbackTimer = window.setTimeout(resetCopyFeedback, COPY_FEEDBACK_MS)
}

onMounted(() => {
  canCopyAddress.value = Boolean(navigator.clipboard?.writeText)
})

onBeforeUnmount(() => {
  window.clearTimeout(copyFeedbackTimer)
})

// USDT-адрес свёрнут по умолчанию на всех ширинах, включая desktop — решение
// Шефа: блок раскрывается кнопкой «USDT (TRC-20)», а не живёт постоянной
// колонкой. Кнопка держит aria-expanded и aria-controls на этот блок.
const usdtOpen = ref(false)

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

  // Подсветка пятой секции — тот же OGL-шейдер, что и в hero, и та же волна
  // по нижнему краю: свет считает шейдер, поэтому у него нет края.
  const dayCanvas = root.querySelector<HTMLCanvasElement>('.handoff__canvas')
  if (dayCanvas) {
    void mountDayGlow(dayCanvas, { reduceMotion: prefersReduced }).then((handle) => {
      dayGlowHandle = handle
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

  const showcase = root.querySelector<HTMLElement>('.showcase')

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
      // Ранвей = высота самого хиро. Со следующей секцией ниже растягивать
      // скраб на весь остаток страницы нельзя: доска не успевала бы
      // схлопнуться, пока хиро ещё виден.
      const heroRunway = (): number => Math.max(1, hero.offsetHeight)

      // Доска стартует почти на всю ширину экрана и к концу прокрутки
      // сжимается до своей базовой ширины. Считаем через `scale`, а не через
      // ширину: трансформ не трогает высоту блока — дыры под карточкой не будет.
      // 48 px — поля по бокам экрана, 1.62 — потолок: выше картинка начинает
      // терять чёткость, а на узких экранах коэффициент и так близок к 1.
      const shotScale = (): number => {
        const base = stage.offsetWidth
        if (!base) return 1
        return Math.min(1.62, Math.max(1, (window.innerWidth - 48) / base))
      }

      gsap
        .timeline({
          defaults: { ease: 'none' },
          // Пин здесь убран: хиро — последний экран, и пин-ранвей (0.9 экрана
          // пустого скролла после секции) превращался в чёрную дыру перед футером.
          // Подъём самой доски — тоже: `y` не уменьшает блок, под карточкой
          // оставалась пустая полоса высоты подъёма.
          scrollTrigger: {
            trigger: hero,
            start: 'top top',
            end: () => `+=${heroRunway()}`,
            scrub: 0.35,
            invalidateOnRefresh: true,
            onUpdate: (self) => glowHandle?.setProgress(self.progress),
          },
        })
        // Начало от верхней кромки: доска растёт вниз и в стороны, не меняя
        // того края, что выглядывает из-под экрана.
        .fromTo(
          stage,
          { scale: shotScale, transformOrigin: '50% 0%' },
          { scale: 1, duration: 1, ease: 'power2.out' },
          0
        )
        // Свечение едет вместе с экраном: пик волны лежит на нижнем крае холста,
        // и без этого край переезжал по странице светящейся линией шва.
        .to(backdrop, { y: heroRunway, duration: 1 }, 0)
        .to(heroInner, { y: -36, duration: 1, ease: 'power1.in' }, 0)
        .to(backdrop, { opacity: 0.55, duration: 0.7 }, 0.3)
    }

    // Секция «поток»: цель выезжает слева, затем хендл прорисует связь к
    // этапу, этап выезжает справа — и так трижды. Порядок читается как
    // настоящая операция перетаскивания связи на доске.
    const flow = root.querySelector<HTMLElement>('.flow')
    const wires = flow ? [...flow.querySelectorAll<SVGPathElement>('[data-flow-wire]')] : []
    const heads = flow ? [...flow.querySelectorAll<SVGCircleElement>('[data-flow-head]')] : []
    if (flow && wires.length) {
      // Заголовок показываем до пина: отдельным триггером он успевает
      // проявиться, пока секция ещё едет вверх, и к моменту фиксации уже стоит
      // на месте. В скраб-таймлайне его быть не должно — иначе он появляется
      // только тогда, когда секцию уже прижало к верху.
      gsap.from('[data-flow-title]', {
        opacity: 0,
        y: 24,
        duration: 0.5,
        ease: 'power2.out',
        scrollTrigger: { trigger: flow, start: 'top 72%' },
      })

      const tl = gsap
        .timeline({
          defaults: { ease: 'none' },
          // Пин обязателен: секция последняя, и без неё скролл упирался в
          // дно документа раньше, чем дорисовывалась последняя связь.
          scrollTrigger: {
            trigger: flow,
            start: 'top top',
            end: '+=90%',
            pin: true,
            scrub: 0.7,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        })
        .from('[data-flow-card="goal"]', { opacity: 0, x: -80, duration: 0.18, ease: 'power3.out' }, 0.02)
        .from('[data-flow-card="goal"] [data-flow-anchor="out"]', { opacity: 0, scale: 0, duration: 0.04, ease: 'back.out(2)' }, 0.14)

      const step = 0.19
      const start = 0.2
      const draw = 0.15

      wires.forEach((wire, index) => {
        const at = start + index * step
        tl.fromTo(wire, { drawSVG: '0%' }, { drawSVG: '100%', duration: draw, ease: 'power1.inOut' }, at)

        const head = heads[index]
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

      const last = start + (wires.length - 1) * step
      tl.from('[data-flow-note]', { opacity: 0, y: 16, duration: 0.12 }, last + draw + 0.14)
    }

    // Секция «правило трёх»: три карточки занимают слоты, лимит гасит кнопку
    // «Добавить», одна задача уходит в архив и слот освобождается. Четыре бита
    // идут по одному скрабу, доска закреплена на экране.
    const rule = root.querySelector<HTMLElement>('.rule')
    if (rule) {
      // До первого твида сцена должна быть в состоянии «пусто», иначе на долю
      // секунды было бы видно полное число задач при невидимых карточках.
      ruleDayCount.value = 0
      ruleArchivedCount.value = 0
      ruleScrubbing.value = true

      gsap.from('[data-rule-title]', {
        opacity: 0,
        y: 24,
        duration: 0.5,
        ease: 'power2.out',
        scrollTrigger: { trigger: rule, start: 'top 72%' },
      })

      gsap
        .timeline({
          defaults: { ease: 'none' },
          // Длительность таймлайна — ровно 1: тогда секунды в позициях твидов
          // совпадают с прогрессом прокрутки, и границы `syncRuleScene` можно
          // читать прямо отсюда.
          scrollTrigger: {
            trigger: rule,
            start: 'top top',
            end: '+=120%',
            pin: true,
            scrub: 0.7,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: (self) => syncRuleScene(self.progress),
            onRefresh: (self) => syncRuleScene(self.progress),
          },
        })
        // Бит 1 — задачи падают в слоты по одной. Счётчик и погасшая кнопка
        // появляются сами: за них отвечает состояние колонки.
        .from(
          '[data-rule-slot] .rule-card',
          { opacity: 0, y: -18, scale: 0.96, duration: 0.1, ease: 'power3.out', stagger: 0.07 },
          0.04,
        )
        // Бит 3 — архив: вокруг кнопки подсвечивается кольцо, карточка уходит
        // вниз, на полку поднимается та же задача с меткой горизонта.
        .fromTo('[data-rule-halo]', { opacity: 0, scale: 0.4 }, { opacity: 0.9, scale: 1, duration: 0.05, ease: 'back.out(2)' }, 0.44)
        .to('[data-rule-halo]', { opacity: 0, scale: 1.8, duration: 0.09, ease: 'power2.out' }, 0.49)
        .to('[data-rule-slot="3"] .rule-card', { opacity: 0, y: 24, scale: 0.9, duration: 0.12, ease: 'power2.in' }, 0.5)
        .to('[data-rule-shelf-empty]', { opacity: 0, duration: 0.06 }, 0.52)
        .fromTo(
          '[data-rule-shelf-card]',
          { opacity: 0, y: -30, scale: 0.94 },
          { opacity: 1, y: 0, scale: 1, duration: 0.14, ease: 'power3.out' },
          0.58,
        )
        .from('[data-rule-dot]', { opacity: 0, y: 8, duration: 0.05, stagger: 0.03, ease: 'power2.out' }, 0.68)
        // Бит 4 — освободившийся слот: рамка с «плюсом» стоит под карточкой всю
        // сцену, поэтому здесь только импульс масштаба.
        .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1.22, duration: 0.05, ease: 'power2.out' }, 0.72)
        .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1, duration: 0.07, ease: 'power2.inOut' }, 0.77)
        .from('[data-rule-note]', { opacity: 0, y: 16, duration: 0.1 }, 0.9)
    }

    // Тело хвоста — отложенным вызовом (см. объявление `registerTailReveals`):
    // регистрация должна произойти уже с pin-spacing `#showcase` в документе.
    registerTailReveals = () => {
      // Пятая секция не пинится: текст и оба экрана просто поднимаются, каждый
      // когда попадает в вьюпорт. Приём один для любой ширины, поэтому он живёт до
      // развилки по ширине.
      gsap.utils.toArray<HTMLElement>('[data-handoff-reveal]', root).forEach((block, _index, all) => {
        // Последнему элементу не хватает хода: ниже него только подвал, и на высоких
        // экранах «top 88%» для него недостижим — строка так и осталась бы невидимой.
        // Его поднимаем по самому входу в вьюпорт.
        const isLast = block === all[all.length - 1]
        // Инвалидация на refresh этому триггеру не нужна: стартовая линия и значения
        // (opacity/y) статичные, а сам приём one-shot — пересчитывать нечего.
        gsap.from(block, {
          opacity: 0,
          y: 28,
          duration: 0.55,
          ease: 'power3.out',
          scrollTrigger: { trigger: block, start: isLast ? 'top bottom' : 'top 88%' },
        })
      })

      // Шестая и седьмая секции идут ПОСЛЕ «хендоффа», поэтому их проявления живут
      // по правилу хвоста (см. isLast выше): у последней секции стартовая линия —
      // вход в вьюпорт, иначе на высоком экране строки не дошли бы до «top 88%» и
      // остались бы невидимыми.
      const collab = root.querySelector<HTMLElement>('.collab')
      const collabBoard = root.querySelector<HTMLElement>('[data-collab-board]')
      const donate = root.querySelector<HTMLElement>('.donate')

      // Событие 1 прохода шестой секции: заголовок с лидом, три пункта, чипы ролей
      // и подпись под доской поднимаются одним чередованием.
      if (collab) {
        // Без инвалидации на refresh: one-shot с фиксированными opacity/y, значение
        // не зависит от раскладки, а пересчитанный start и так верный после переноса.
        gsap.from('[data-collab-reveal]', {
          opacity: 0,
          y: 28,
          duration: 0.55,
          ease: 'power3.out',
          stagger: 0.08,
          scrollTrigger: { trigger: collab, start: 'top 88%' },
        })
      }

      // Событие 2: живая сцена переноса узла поверх двух настоящих кадров.
      // Кадр A — базовый (в нём этап «Восстановление» стоит внизу справа), кадр B
      // лежит сверху с opacity 0 и показывает тот же viewport с узлом в новой
      // точке. Курсор-владелец приезжает к прямоугольнику A, «берёт» узел: в
      // момент захвата B проявляется кросс-фейдом, курсор уходит вместе с узлом
      // вправо-вверх, отпускает и держит паузу на финальном состоянии. Второй
      // курсор спокойно дрейфует над веткой «Продуктовый план» и изредка
      // наводится на перенос. Цикл непрерывен: он стартует и заканчивается в
      // одном и том же состоянии (курсор на месте A, B погашен) — без рывка.
      // Покоится всё в CSS: B выключен, курсоры стоят покойные позиции кадра A,
      // поэтому без JS и при reduced-motion секция выглядит законченной.
      if (collabBoard) {
        const shot = collabBoard.querySelector<HTMLElement>('.collab__shots')
        const shotB = collabBoard.querySelector<HTMLElement>('[data-collab-shot="b"]')
        const owner = collabBoard.querySelector<HTMLElement>('[data-collab-cursor="owner"]')
        const drifter = collabBoard.querySelector<HTMLElement>('[data-collab-cursor="drifter"]')
        if (shot && shotB && owner && drifter) {
          // Одна развилка по ширине: координаты заданы долями кадра, сцена
          // масштабируется вместе с ним. На телефоне (одна колонка, кадр мал)
          // движения нет — курсоры стоят на покойных местах.
          matchMediaController?.add('(min-width: 768px)', () => {
            // Смещение узла между кадрами: (+151, −467) в координатах кадра
            // 1440×900. Дистанции считаются от фактической ширины снимка, а не
            // пикселями: рама масштабируется, курсор обязан оставаться на узле.
            const frameW = () => Math.max(1, shot.clientWidth)
            const frameH = () => Math.max(1, shot.clientHeight)
            const carryX = () => (151 / 1440) * frameW()
            const carryY = () => (-467 / 900) * frameH()

            // Без скраба, но с паузой вне вьюпорта: translate-слой дорогой,
            // гонять его за пределами экрана незачем.
            const scene = gsap.timeline({
              scrollTrigger: {
                trigger: collabBoard,
                start: 'top 82%',
                end: 'bottom top',
                toggleActions: 'play pause resume pause',
                invalidateOnRefresh: true,
              },
            })

            // Приезд: от нижней-левой части кадра к узлу. Стартовая точка —
            // `startAt`, чтобы до первого прохода курсор стоял в покойной
            // позиции, а не в смешении приезда.
            scene.to(owner, {
              startAt: { x: () => -0.18 * frameW(), y: () => 0.16 * frameH() },
              x: 0,
              y: 0,
              duration: 1.05,
              ease: 'power3.out',
            })

            const cycle = gsap
              .timeline({ repeat: -1, defaults: { ease: 'power2.inOut' } })
              // Пауза «наведения» перед захватом.
              .to({}, { duration: 0.55 })
              // Перенос: B проявляется в момент захвата, курсор несёт узел.
              .to(shotB, { opacity: 1, duration: 0.5, ease: 'power1.inOut' }, 'carry')
              .to(owner, { x: carryX, y: carryY, duration: 1.5 }, 'carry+=0.1')
              // Отпускание и пауза на финальном состоянии.
              .to({}, { duration: 1.9 })
              // Возврат сцены к покою: этап «отпускают» обратно кадром A, затем
              // курсор встаёт на место — концы цикла совпадают, рывка нет.
              .to(shotB, { opacity: 0, duration: 0.45, ease: 'power1.inOut' }, 'reset')
              .to(owner, { x: 0, y: 0, duration: 1.2 }, 'reset+=0.2')

            // Дрейф второго участника: короткое скольжение над своей веткой и
            // редкая длинная наводка в сторону переносимого узла.
            const drift = gsap
              .timeline({ repeat: -1, defaults: { ease: 'sine.inOut' } })
              .to(drifter, { x: () => 0.05 * frameW(), y: () => -0.035 * frameH(), duration: 2.2 })
              .to(drifter, { x: () => 0.16 * frameW(), y: () => -0.1 * frameH(), duration: 2.6 })
              .to(drifter, { x: 0, y: 0, duration: 2.8 })
              .to({}, { duration: 1.6 })

            scene.add(cycle, 1.05)
            scene.add(drift, 0.6)
          })
        }
      }

      // Событие 1 прохода седьмой секции — тот же приём, что выше, но по входу в
      // вьюпорт: это хвост страницы.
      if (donate) {
        // Без инвалидации на refresh: one-shot с фиксированными opacity/y — пересчитывать нечего.
        gsap.from('[data-donate-reveal]', {
          opacity: 0,
          y: 28,
          duration: 0.55,
          ease: 'power3.out',
          stagger: 0.06,
          scrollTrigger: { trigger: donate, start: 'top bottom' },
        })
      }
    }
  })

  // Развилка по ширине живёт отдельными условиями, а не вложенными вызовами:
  // `MatchMedia.add()` отдаёт внутрь колбэка контекст, а не сам `MatchMedia`,
  // и вложенный `add()` с медиа-запросом повесил бы функцию, но не выполнил её.
  //
  // На широком экране стол пинится: карточки прилетают по одной и ложатся
  // внахлёст, как брошенные на стол.
  matchMediaController.add('(min-width: 1101px)', () => {
    if (!showcase) return
    const tl = gsap.timeline({
      // Длительность ровно 1 — как в «правиле трёх».
      scrollTrigger: {
        trigger: showcase,
        start: 'top top',
        end: '+=180%',
        pin: true,
        scrub: 0.7,
        anticipatePin: 1,
        invalidateOnRefresh: true,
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

    // Подпись выходит не в конце одной пачкой, а сразу за своей карточкой:
    // та лёгкая — слово выезжает, и следом за него дорисовывается росчерк.
    showcaseTableCalls.forEach((call) => {
      const node = `[data-showcase-call="${call.key}"]`
      tl.from(node, { opacity: 0, y: 18, duration: 0.05, ease: 'power2.out' }, call.at)
      tl.from(
        `${node} path`,
        { strokeDashoffset: 1, duration: 0.07, ease: 'power1.inOut' },
        call.at + 0.01,
      )
    })

    // Между 1101 и 1439 px боковых полей ещё нет, и те же слова живут рядом
    // чипов под столом: раскрываем их тем же чередованием, по подписи на карточку.
    tl.from('.schip', { opacity: 0, y: 14, duration: 0.05, stagger: 0.16, ease: 'power2.out' }, 0.3)
  })

  // Компактор и ниже: абсолютные точки покоя в экран не влезают, сетка
  // распрямляется, и каждая карточка долетает до своей строки сама, без пина.
  matchMediaController.add('(max-width: 1100px)', () => {
    gsap.utils.toArray<HTMLElement>('[data-showcase-card]', root).forEach((card, index) => {
      gsap.from(card, {
        opacity: 0,
        y: 48,
        // Наклон при подлёте чередуется: карточки кладут поочерёдно то с левой,
        // то с правой руки.
        rotation: index % 2 === 0 ? -6 : 6,
        scale: 0.92,
        duration: 0.6,
        ease: 'power3.out',
        scrollTrigger: { trigger: card, start: 'top 90%' },
      })
    })

    // Подписи выходят по одной, а не строкой: карточки на узком экране идут
    // друг за другом, и аннотация к каждой должна подоспеть следом.
    gsap.utils.toArray<HTMLElement>('[data-showcase-legend]', root).forEach((legend) => {
      gsap.from(Array.from(legend.children), {
        opacity: 0,
        y: 16,
        duration: 0.45,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: { trigger: legend, start: 'top 92%' },
      })
    })
  })

  // Хвост (пятая/шестая/седьмая секции) навешивается ПОСЛЕ обеих регистраций пина
  // `#showcase`: к этому моменту pin-spacing заглушки уже в документе, и start/end
  // хвостовых триггеров считаются по реальной высоте страницы. Форс `ScrollTrigger
  // .refresh()` эту ошибку не лечит — QA-прогон показал тот же свип до и после
  // refresh, поэтому чинится именно порядком регистрации.
  registerTailReveals?.()

  const refresh = (): void => {
    layoutFlowWire()
    ScrollTrigger.refresh()
  }
  // ScrollTrigger сам пересчитывает позиции на resize, но `d` дуг живёт в DOM —
  // его обновляем мы, иначе линия после поворота экрана уйдёт от хендлов.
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
  dayGlowHandle?.dispose()
  dayGlowHandle = null
  matchMediaController?.revert()
  registerTailReveals = null
  $lenis.destroyLenis(LENIS_ID)
})
</script>

<template>
  <Lenis id="onboarding-lenis" :options="lenisOptions" :on-scroll="onLenisScroll">
    <div ref="rootRef" class="landing">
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

        <Transition name="menu">
          <div v-if="menuOpen" id="landing-menu" class="nav__panel shell">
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
      </header>

      <main id="main" class="landing__main" tabindex="-1">
        <section id="top" class="hero">
          <div class="hero__backdrop" aria-hidden="true">
            <canvas class="hero__canvas"></canvas>
          </div>

          <div class="shell hero__inner">
            <h1 class="hero__title">
              <span class="hero__line">
                <span class="hero__line-inner">От желания</span>
              </span>
              <span class="hero__line">
                <span class="hero__line-inner">до плана на доске</span>
              </span>
            </h1>

            <p class="hero__lead" data-hero>
              Опишите желание одной фразой — агент разложит его на цель, этапы и
              задачи. Планируйте в браузере, отмечайте с телефона.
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

        <section id="flow" class="flow">
          <div class="shell flow__inner">
            <h2 class="flow__title" data-flow-title>
              От цели — к задачам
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

        <section id="rule" class="rule">
          <div class="shell rule__inner">
            <h2 class="rule__title" data-rule-title>Три слота и архив</h2>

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

                      <article class="rule-card">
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
                  <p class="rule-shelf__empty" data-rule-shelf-empty>В архиве пока нет задач.</p>

                  <article class="rule-card rule-card--archived" data-rule-shelf-card>
                    <div class="rule-card__head">
                      <h4 class="rule-card__title">{{ ruleArchivedCard.title }}</h4>
                      <span class="rule-card__badge is-archive" :aria-label="ruleArchivedCard.chipLabel">
                        {{ ruleArchivedCard.badge }}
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
              Расставляйте приоритеты: на горизонте держите главное, всё
              неважное — в архив. Вернуть задачу можно одним нажатием, когда
              слот освободится.
            </p>
          </div>
        </section>

        <section id="showcase" class="showcase">
          <div class="shell showcase__inner">
            <div class="showcase__table">
              <article class="showcase-card showcase-card--session" data-showcase-card="session">
                <header class="scard__head">
                  <div class="scard__label">
                    <span class="scard__icon" aria-hidden="true"><Target :size="16" /></span>
                    <div class="scard__copy">
                      <h3>Сессия</h3>
                      <p>Идёт · 25 мин</p>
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
                  <span class="sc-heat__hint"><strong>{{ showcaseActiveDays }}</strong> активных дней из 30</span>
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
                      <p>{{ showcaseHabitToday }} из {{ showcaseHabitTotal }} сегодня</p>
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
                  Сегодня {{ showcaseHabitToday }} закрыто · {{ showcaseHabitProgress }}%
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

            <ul class="schips" data-showcase-legend aria-label="Что в приложении">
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

        <section id="handoff" class="handoff" data-handoff>
          <span class="handoff__glow" aria-hidden="true">
            <!-- Подсветка пятой секции — та же волна, что стелется по нижнему
                 краю hero (composables/useHeroGlow.ts), только окрашенная тремя
                 акцентами и дышащая медленнее. Холст прозрачный: секция не
                 перекрашивает фон, а кладёт на него свет. -->
            <canvas class="handoff__canvas"></canvas>
          </span>

          <div class="shell handoff__inner">
            <p class="handoff__lead" data-handoff-reveal>
              Планируйте по-крупному на большом экране, выполняйте, следите за прогрессом и
              общайтесь с агентом — с телефона.
            </p>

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

                <span class="agent" data-handoff-reveal>
                  <span class="agent__dot" aria-hidden="true"></span>
                  <span class="agent__elbow" aria-hidden="true"></span>
                  <span class="agent__text">ИИ-агент</span>
                </span>
              </figure>
            </div>

            <p class="handoff__note" data-handoff-reveal>
              Нативные приложения под iOS и Android пока в разработке — следите за
              обновлениями.
            </p>
          </div>
        </section>

        <!-- Шестая секция — совместная доска. Кадр ниже — настоящий снимок рабочей
             доски: каркас `.hero-shot` (вложенный радиус и паддинг) тот же, что у
             hero, но поверхность рамы перебита матовым акрилом — светлое
             паспарту из `.hero-shot` здесь перебивается стилями
             `.collab__frame`. Два
             последовательных кадра одного viewport, перенос этапа «Восстановление»
             показан кросс-фейдом двух реальных съёмок. Декорация остаётся
             `aria-hidden` слоем только для курсоров присутствия: внутри по-прежнему
             нет ни кнопок, ни ссылок, ни hover/focus-состояний. Покоится кадр A с
             обоими курсорами на местах: без JS и при reduced-motion картина
             «вдвоём» читается целиком, движение только добавляет перенос узла. -->
        <section id="collab" class="collab">
          <div class="shell collab__inner">
            <div class="collab__intro" data-collab-reveal>
              <h2 class="collab__title">
                Пригласите друзей на доску, планируйте, выполняйте, ведите общие
                цели вместе.
              </h2>
            </div>

            <ul class="collab__points">
              <li
                v-for="point in collabPoints"
                :key="point.title"
                class="collab__point"
                data-collab-reveal
              >
                <h3 class="collab__point-title">{{ point.title }}</h3>
                <p class="collab__point-text">{{ point.text }}</p>
              </li>
            </ul>

            <ul class="collab__roles" data-collab-reveal>
              <li v-for="role in collabRoles" :key="role" class="collab__role">
                {{ role }}
              </li>
            </ul>

            <div class="hero-shot collab__frame" data-collab-board aria-hidden="true">
              <span class="collab__shots">
                <img
                  class="collab__shot"
                  src="/images/onboarding/collab-board-a.jpg"
                  alt="Доска COF Board: два участника перемещают этап «Восстановление»"
                  width="1440"
                  height="900"
                  loading="lazy"
                  decoding="async"
                />
                <img
                  class="collab__shot collab__shot--carried"
                  data-collab-shot="b"
                  src="/images/onboarding/collab-board-b.jpg"
                  alt=""
                  aria-hidden="true"
                  width="1440"
                  height="900"
                  loading="lazy"
                  decoding="async"
                />
              </span>

              <span class="collab__presence">
                <span
                  class="collab__cursor collab__cursor--owner"
                  data-collab-cursor="owner"
                  :style="{ '--presence-color': collabOwner.accentColor }"
                >
                  <span class="collab__cursor-pointer" aria-hidden="true">
                    <svg viewBox="0 0 32 38" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M5.6 4.8C4.35 3.95 2.8 5 3.1 6.45L7.65 31.9C7.95 33.55 10.1 33.9 10.95 32.45L16.95 23.2C17.55 22.3 18.5 21.8 19.6 21.75L27.65 21.6C29.35 21.55 29.9 19.35 28.5 18.4L5.6 4.8Z"
                      />
                    </svg>
                  </span>
                  <span class="collab__cursor-label">{{ collabOwner.name }}</span>
                </span>

                <span
                  class="collab__cursor collab__cursor--drifter"
                  data-collab-cursor="drifter"
                  :style="{ '--presence-color': collabDrifter.accentColor }"
                >
                  <span class="collab__cursor-pointer" aria-hidden="true">
                    <svg viewBox="0 0 32 38" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M5.6 4.8C4.35 3.95 2.8 5 3.1 6.45L7.65 31.9C7.95 33.55 10.1 33.9 10.95 32.45L16.95 23.2C17.55 22.3 18.5 21.8 19.6 21.75L27.65 21.6C29.35 21.55 29.9 19.35 28.5 18.4L5.6 4.8Z"
                      />
                    </svg>
                  </span>
                  <span class="collab__cursor-label">{{ collabDrifter.name }}</span>
                </span>
              </span>
            </div>
          </div>
        </section>

        <!-- Седьмая секция — блок поддержки. Два способа живут в одной колонке
             сразу: внешняя ссылка на CloudTips и кнопка-переключатель USDT,
             которая раскрывает адрес под собой (aria-expanded + aria-controls).
             Каждая кнопка — крупная, на всю ширину колонки и в две строки:
             название способа и короткое пояснение (caption-шкала). Адрес
             свёрнут по умолчанию на всех ширинах. Кнопка копирования
             рендерится только если браузер отдаёт clipboard.writeText; без неё
             адрес остаётся обычной строкой, которую можно выделить целиком.
             Фон секции — декоративный SVG-слой `.donate__glow`: волнистая лента
             слева направо, анимируется только transform самого <svg>. -->
        <section id="donate" class="donate">
          <svg
            class="donate__glow"
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="donate-wave-blue" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#2563EB" stop-opacity="0" />
                <stop offset="0.3" stop-color="#2563EB" stop-opacity="0.14" />
                <stop offset="0.55" stop-color="#2563EB" stop-opacity="0" />
                <stop offset="0.82" stop-color="#2563EB" stop-opacity="0.14" />
                <stop offset="1" stop-color="#2563EB" stop-opacity="0" />
              </linearGradient>
              <linearGradient id="donate-wave-periwinkle" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#7aa2ff" stop-opacity="0" />
                <stop offset="0.3" stop-color="#7aa2ff" stop-opacity="0.1" />
                <stop offset="0.55" stop-color="#7aa2ff" stop-opacity="0" />
                <stop offset="0.85" stop-color="#7aa2ff" stop-opacity="0.1" />
                <stop offset="1" stop-color="#7aa2ff" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 120 C 240 44 480 196 720 120 S 1200 44 1440 120"
              fill="none"
              stroke="url(#donate-wave-blue)"
              stroke-width="150"
              stroke-linecap="round"
            />
            <path
              d="M0 204 C 260 280 520 132 780 204 S 1240 280 1440 204"
              fill="none"
              stroke="url(#donate-wave-periwinkle)"
              stroke-width="120"
              stroke-linecap="round"
            />
          </svg>

          <div class="shell donate__inner">
            <div class="donate__intro" data-donate-reveal>
              <h2 class="donate__title">Независимая разработка</h2>
              <p class="donate__lead">
                COF Board создаёт один человек как инструмент для осознанного
                управления задачами. Проект в активной бета-стадии: возможны
                мелкие недочёты, но каждую деталь доводим до конца.
              </p>
              <p class="donate__lead">
                Поддержите разработку — любая сумма помогает быстрее выпускать
                новые возможности.
              </p>
            </div>

            <div class="donate__actions" data-donate-reveal>
              <div class="donate__method">
                <AppButton
                  class="donate__cta"
                  variant="primary"
                  size="md"
                  :href="donateUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Поддержать проект на CloudTips — откроется в новой вкладке"
                >
                  <span class="donate__cta-lines">
                    <span class="donate__cta-title">
                      <PhHeart :size="16" weight="fill" aria-hidden="true" />
                      <span>Поддержать на CloudTips</span>
                    </span>
                    <span class="donate__cta-note">
                      Банковская карта или СБП. Откроется в новой вкладке.
                    </span>
                  </span>
                </AppButton>
              </div>

              <div class="donate__method">
                <AppButton
                  class="donate__toggle"
                  variant="secondary"
                  size="md"
                  :aria-expanded="usdtOpen"
                  aria-controls="donate-usdt-address"
                  @click="usdtOpen = !usdtOpen"
                >
                  <span class="donate__cta-lines">
                    <span class="donate__cta-title">
                      <span>USDT (TRC-20)</span>
                    </span>
                    <span class="donate__cta-note">
                      Только сеть TRC-20: в другой сети перевод не вернуть.
                    </span>
                  </span>
                </AppButton>

                <div v-show="usdtOpen" id="donate-usdt-address" class="donate__usdt">
                  <div class="donate__addr">
                    <span class="donate__addr-label">Адрес USDT (TRC-20)</span>
                    <span class="donate__addr-value" :class="{ 'is-selectable': !canCopyAddress }">{{
                      usdtTrc20Address
                    }}</span>
                    <span class="donate__copy-slot">
                      <AppButton
                        v-if="canCopyAddress"
                        class="donate__copy"
                        variant="secondary"
                        size="md"
                        aria-label="Копировать адрес"
                        @click="copyUsdtAddress"
                      >
                        <span class="donate__copy-labels">
                          <span class="donate__copy-label" :class="{ 'is-off': addressCopied }">
                            <PhCopy :size="16" aria-hidden="true" />
                            <span>Копировать адрес</span>
                          </span>
                          <span class="donate__copy-label" :class="{ 'is-off': !addressCopied }">
                            <PhCheck :size="16" aria-hidden="true" />
                            <span>Адрес скопирован</span>
                          </span>
                        </span>
                      </AppButton>
                    </span>
                  </div>
                  <p class="donate__status" :class="copyTone" role="status" aria-live="polite">
                    {{ copyFeedback }}
                  </p>
                  <p class="donate__usdt-tip">
                    Нажмите «Копировать адрес» — кошелёк окажется в буфере обмена.
                  </p>
                </div>
              </div>
            </div>

            <p class="donate__disclaimer" data-donate-reveal>
              Донат ничего не открывает: функции и доступ к доскам от него не
              меняются.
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

          <p class="footer__copy">© {{ year }} COF Board</p>
        </div>
      </footer>
    </div>
  </Lenis>
</template>

<style scoped lang="scss">
.landing {
  --content-max: 1200px;

  position: relative;
  min-block-size: 100vh;
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: var(--font-sans);
}

.shell {
  inline-size: min(
    calc(100% - 2 * clamp(var(--space-4), 4vw, var(--space-8))),
    var(--content-max)
  );
  margin-inline: auto;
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
  position: sticky;
  inset-block-start: 0;
  z-index: var(--z-sticky);
  border-block-end: 1px solid transparent;
  // Стеклянная шапка: фон просвечивает, на скролле плотнеет.
  // --glass-filter содержит blur + saturate: без насыщения размытие плоского
  // тёмного фона не видно глазу, saturate делает стекло читаемым.
  background: color-mix(in srgb, var(--color-bg) 22%, transparent);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard);

  &.is-scrolled {
    border-block-end-color: var(--ui-border-color);
    background: color-mix(in srgb, var(--color-bg) 62%, transparent);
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
  // Плашка 26px по высоте — ниже минимума нажатия; вытягиваем блок ссылки до
  // 44px, строка шапки (64px) от этого не меняется.
  min-block-size: var(--touch-target);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: -0.02em;
  text-decoration: none;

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

// Кнопки шапки — одной ширины и высоты, скругление уже общее (--radius-full).
.nav__login,
.nav__demo {
  inline-size: calc(var(--space-16) * 2 + var(--space-2));
}

.nav__theme.nav__theme {
  width: var(--control-height-md);
  height: var(--control-height-md);
  border-radius: var(--radius-full);
  box-shadow: none;
}

@media (pointer: coarse), (max-width: 767px) {
  .nav__theme.nav__theme {
    width: var(--space-11);
    height: var(--space-11);
  }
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
}

.nav__panel {
  position: absolute;
  inset-inline: 0;
  inset-block-start: calc(100% + var(--space-2));
  margin-inline: auto;
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-lg);
}

.nav__panel-actions {
  display: grid;
  gap: var(--space-2);
  margin-block-start: var(--space-4);
  padding-block-start: var(--space-4);
  border-block-start: var(--ui-border);

  &:only-child {
    margin-block-start: 0;
    padding-block-start: 0;
    border-block-start: none;
  }
}

.menu-enter-active,
.menu-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.menu-enter-from,
.menu-leave-to {
  opacity: 0;
  transform: translateY(calc(-1 * var(--space-2)));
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

  // Пик волны лежит на нижнем крае холста — без маски он обрывался прямой
  // линией шва. Свечение гаснет к концу секции, и под хиро остаётся чистый
  // фон: перехода не видно.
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
  line-height: 0.98;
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

// Снимок доски — экран прибора: вокруг тёмного кадра светлое паспарту, поэтому
// на белой странице кадр читается экраном в рамке, а не чёрной дырой. Картинка
// идёт в своём соотношении сторон (width/height в разметке), без object-fit:
// cover — так текст на кадре не плывёт при уменьшении. Вложенный радиус
// считается формулой оболочки, а не руками.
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

// ── Секция «поток»: цель → линия → этап ─────────────────────────────────────────────
// Узлы — дословная копия карточек доски (components/branch/BranchNode.vue и
// MilestoneNode.vue): те же токены, та же сетка «иконка — маркер — заголовок —
// полоски прогресса». Свои классы нужны только потому, что на лендинге узлы
// статичные и без Vue Flow.
.flow {
  // Пин держит секцию на весь экран, поэтому высота — в пол-вьюпорта: иначе
  // под узлами виднелся бы подвал, пока линия ещё ползёт.
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block: clamp(var(--space-10), 8vw, var(--space-16));
}

.flow__inner {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
}

// Заголовок стоит над веером связей и центрован по ней: ось секции совпадает
// с осью расходящейся дуги. Трактат — как в шапке: дисплейная гарнитура,
// капс, плотное начертание и обычный межбуквенный интервал.
// Размер растёт от display-шкалы к hero, но не перекрывает её.
.flow__title {
  margin: 0;
  margin-block-start: var(--space-10);
  max-inline-size: 24ch;
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: clamp(var(--heading-display), 3.8vw, var(--heading-hero));
  font-weight: var(--weight-bold);
  letter-spacing: normal;
  line-height: var(--heading-display-leading);
  text-align: center;
  text-transform: uppercase;
  text-wrap: balance;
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
  // Поля по вертикали — под свечение головы хендла: сама дуга Vue Flow не
  // выходит за горизонт конечных точек, поэтому больших отступов не нужно.
  padding-block: var(--space-6);
}

// Этапы стоят колонкой справа: у цели один порт, от него расходятся три связи.
// Зазор — по высоте панели описания, чтобы раскрытие не наезжало на соседний узел.
.flow__stages {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: calc(var(--space-16) + var(--space-2));
}

// Точечная сетка доски под узлами: те же 20 px и те же точки, что у
// Background в BranchFlow. Маска снимает сетку к краям, чтобы сцена не
// превращалась в прямоугольник.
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

// Маршрут связи — тот же пунктир, что у незавершённого хендла на доске.
.flow__track {
  fill: none;
  stroke: var(--color-border);
  stroke-width: 1.35;
  stroke-dasharray: 4 7;
  stroke-linecap: round;
}

// Прорисованная часть — обычное ребро графа: сплошная линия цвета текста.
// DrawSVG сам ведёт dasharray и dashoffset, поэтому здесь их нет.
.flow__wire {
  fill: none;
  stroke: var(--dim);
  stroke-width: 1.35;
  stroke-linecap: round;
}

// Голова «змеи» — тот же хендл, что в Vue Flow: кружок в цвет узла со
// свечением. Без GSAP (prefers-reduced-motion) она скрыта: линия уже нарисована.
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

// Цель на доске — ветка: пунктирная рамка в цвет маркера.
.fnode--branch {
  --node-marker-color: var(--accent);
  --node-handle-color: var(--accent);
  --node-border: 2px;
  inline-size: 240px;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--node-marker-color) 78%, var(--text));
}

// Этап — сплошная рамка обычной карточки.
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

// У ветки маркер — квадрат, у этапа — кружок. Как в узлах доски.
.fnode--branch .fnode__marker {
  border-radius: 0;
  opacity: 1;
}

.fnode__title-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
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

// Ветка переносит название в две строки, этап режет одной — те же правила.
.fnode--branch .fnode__title {
  word-break: break-word;
}

.fnode--milestone .fnode__title {
  @include text-ellipsis;
}

// Шеврон — тот же `expand-btn`, что в узлах доски: жмёшь — описание закрепляется.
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

  // Визуальный чип остаётся 20px, а зона нажатия дорастает до --touch-target:
  // псевдоэлемент выходит за границы кнопки на (20 − 44) / 2 = −12px с каждой
  // стороны и не трогает раскладку title-row.
  &::before {
    position: absolute;
    inset: calc((var(--space-5) - var(--touch-target)) / 2);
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

// Описание узла — как `node-details` на доске: панель висит под карточкой,
// самих узлов не двигает. Открывается наведением либо закреплённым шевроном.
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

// Хендлы на кромках узлов — порты Vue Flow: центр кружка строго на границе
// карточки. Смещение считаем от padding-бокса, поэтому рамку вычитаем.
.fnode__handle {
  position: absolute;
  inset-block-start: calc(50% - (var(--space-2) / 2));
  z-index: 3;
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--node-handle-color);
  opacity: 0.45;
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

// ── Секция «правило трёх»: четыре горизонта, три слота, архив ──────────────────
// Колонки — сжатый список задач (components/task/TaskSections.vue и TaskList.vue):
// заголовок горизонта, бейдж правила, подсказка «N из 3 активных» и кнопка
// «Добавить». Карточка — строка из TaskCard: название, метка горизонта, теги,
// кнопки. Поэтому сцена читается как доска, а не как макет «похожего» UI.
.rule {
  // Как в «потоке»: пин держит доску на весь экран, пока идут четыре бита.
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block: clamp(var(--space-10), 8vw, var(--space-16));
}

.rule__inner {
  // Одна ширина и у доски, и у подписи под ней: подпись идёт поперёк панели,
  // а не висит узкой колонкой.
  --rule-board-width: 1040px;
  display: grid;
  justify-items: center;
  gap: var(--space-5);
}

.rule__title {
  margin: 0;
  max-inline-size: 24ch;
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: normal;
  line-height: var(--heading-display-leading);
  text-align: center;
  text-transform: uppercase;
  text-wrap: balance;
}

.rule__board {
  position: relative;
  display: grid;
  gap: var(--space-5);
  inline-size: 100%;
  max-inline-size: var(--rule-board-width);
  padding-block: var(--space-4);
}

// Та же точечная сетка доски, что под узлами «потока», — сцена стоит на ней.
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

// Чужие горизонты — фон: они заняты так же, но сценой управляет «Сегодня».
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
  grid-column: 1;
  min-width: 0;
  margin: 0;
  color: var(--dim);
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

// Кнопка «Добавить» — тот же `add-btn`: пунктирный кружок с «плюсом», при
// лимите цвет гаснет (в списке к этому добавляется подсказка в `title`).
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

// Подсказка правила — тот же `task-rule-tooltip`, что открывается у бейджа «i»
// в реальном списке: стекло, заголовок «Лимит задач» и текст правила.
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

// Слот — пунктирная рамка под карточкой: она и есть «третье место». Карточка
// лежит поверх, поэтому пустой слот сам показывает «плюс», без отдельного
// состояния и отдельного текста.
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

// Единственная подсветка сцены — кольцо вокруг кнопки архива.
.rule-halo {
  position: absolute;
  inset: calc(-1 * var(--space-1));
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-full);
  opacity: 0;
}

// Полка — панель с тем же паддингом и скруглением, что и остальные поверхности:
// `nest-shell` даёт радиус 24, отступ 16 со всех сторон и `--radius-nested`
// для карточек внутри, поэтому углы концентрические, а шапка не липнет к hairline.
// Полка — не залитая панель, а тот же пунктирный слот, что держит карточки
// горизонтов: карточка архива — `surface-1` на фоне страницы, иначе она тонет
// в панели того же цвета. Шапка стоит над слотом, как заголовки колонок.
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

// Пустая подпись и карточка лежат в одной ячейке: архив не «прыгает» по высоте,
// когда одна сменяется другой. Две колонки — как в продукте:
// `.task-list--archive .tasks` (components/task/TaskList.vue:563).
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

// Архивная карточка — та же строка TaskCard, что в колонках: название, метка,
// теги, кнопки. Без скраба (нет JS, `prefers-reduced-motion`) она скрыта:
// архив пуст — это честное состояние «до».
.rule-card--archived {
  opacity: 0;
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

// ── Секция «стол с виджетами» ─────────────────────────────────────────────────
// Семь плиток сняты с реальных экранов один в один: шапка с иконкой и
// подзаголовком — `AnalyticsWidgetShell.vue:19`, заголовки — `AnalyticsPanel.vue`
// и `FocusPanel.vue`, тело — `AnalyticsLineChart`, `AnalyticsHourBarChart`,
// `AnalyticsHeatmap`, `AnalyticsHeroProgress`, `AnalyticsTagChart` и таймер
// фокуса. Покоятся они не сеткой, а кучей: у каждой карточки своя точка на
// столе и свой наклон.
.showcase {
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block: clamp(var(--space-10), 8vw, var(--space-16));
}

.showcase__inner {
  display: grid;
  justify-items: center;
  gap: var(--space-5);
}

.showcase__table {
  position: relative;
  inline-size: 100%;
  max-inline-size: 1040px;
  min-block-size: clamp(460px, 62svh, 560px);
}

// Та же точечная сетка, что под доской «правила трёх»: стол один и тот же.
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

// Плитка = `widget-shell`: тот же паддинг, радиус, hairline под шапкой,
// шаг между шапкой и телом и срез по краям.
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

// Подпись в шапке — `heading-2` из шелла, уменьшенный до `heading-3`: в
// миниатюре 20px на заголовок карточки шириной 212px не читается.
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
    color: var(--color-text-muted);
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

// Точки покоя. Карточки перекрываются краями, порядок наложения = порядок
// подлёта: кто прилетел позже, тот лежит сверху. Ширины такие, чтобы семь
// плиток влезли в стол 1040×560 и каждая сохранила читаемое тело виджета.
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

// «Сессия» — таймер из FocusPanel: 56 риска по кругу, активные — прошедшая
// часть сессии, в центре иконка, время и состояние.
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

// «Режимы» — `.preset-seg` с чипами пресетов: индекс, название, минуты.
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

// «Выполнения» — `AnalyticsLineChart`: пилюли периода, поле с линиями сетки,
// столбцы из трека и заполнения, ось значений справа и подписи дней снизу.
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
  // В проекте высоту поля даёт сетка виджетов; здесь карточка растёт от
  // содержимого, поэтому поле фиксированное.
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

// «Тепловая карта» — `AnalyticsHeatmap`: сетка 7×N, пять ступеней плотности и
// подвал со счётчиком активных дней и шкалой.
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

// Пять точек плотности без подписей «меньше/больше»: на 300px они съедают
// строку счётчика, а шкала читается и так.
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

// «Привычки» — `AnalyticsHeroProgress`: крупное число с единицей, насечки
// прогресса, строка состояния и чипы метрик.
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

// «Часы пик» — `AnalyticsHourBarChart`. Числа поверх столбцов в проекте
// показывают только при наведении, поэтому в витрине их нет: нечего нажимать.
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

// «Теги» — `AnalyticsTagChart`: строка с образцом, названием, счётчиком и
// долей, под ней полоса заполнения в цвет тега.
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

// Подписи к столу — аннотации от руки: росчерк-указатель на карточку и слово в
// боковом поле, написанное Caveat. Боковое поле появляется только тогда, когда
// стол не прижат к краю экрана, поэтому весь блок включается с 1440px; ниже те
// же слова лежат рядом чипов под столом.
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
  // Наклон задаём независимым `rotate`, а не `transform`: GSAP пишет на подпись
  // `transform` при появлении и стёр бы угол, стоя он в этом же свойстве.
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

// Порядок один и тот же — росчерк, слово. На левом краю разворачиваем его,
// чтобы стрелка всегда смотрела на стол, а слово уходило в поле.
.scall--left {
  inset-inline-end: calc(100% + var(--space-1));
  flex-direction: row-reverse;
}

.scall--right {
  inset-inline-start: calc(100% + var(--space-1));

  // Росчерк нарисован слева направо и заканчивается стрелкой вправо; для правого
  // поля стол находится слева, поэтому зеркалим его по X.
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
    // Чернила подписи и росчерка — один токен, как у одной руки.
    stroke: var(--color-text-secondary);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    // `pathLength="1"` в разметке нормализует длину, поэтому один и тот же
    // приём рисует и дугу, и перья стрелки: остаток штриха — это `stroke-dashoffset`.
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

// Компактор и ниже «стол» расходится в обычную сетку: абсолютные точки покоя
// не влезают в 768px. Два столбца, но наклон и сдвиг правой колонки остаются —
// подборка всё ещё выглядит брошенной, а не расставленной.
@media (max-width: 1100px) {
  .showcase {
    align-content: start;
    min-block-size: auto;
    padding-block: clamp(var(--space-12), 12vw, var(--space-16));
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

  // Правая колонка съезжает вниз: ряды остаются разными по высоте.
  .showcase-card--activity,
  .showcase-card--habits,
  .showcase-card--hours {
    margin-block-start: var(--space-8);
  }
}

@media (max-width: 767px) {
  // Одна колонка: сдвиг не нужен, а наклон меньше — на узкой карточке он
  // срезает строку подзаголовка.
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

  // 24 насечки на 340px превращаются в кашу: оставляем каждый второй.
  .sc-hero__tick:nth-child(2n) {
    display: none;
  }
}

// Подвал — та же узкая полоса, что и шапка: та же высота, тот же hairline
// и кегль ссылок. Логотипа и кнопок нет: здесь нечего нажимать, кроме
// документов. «Стекло» шапки сюда не переносим — под подвал прокручивать
// нечего, размытию за ним нечего брать, кроме плоского фона страницы.
.footer__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);
  min-block-size: var(--space-16);
  // На узких экранах копирайт сползает на вторую строку: без полей она
  // впритык к hairline.
  padding-block: var(--space-2);
}

.footer__nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);

  a {
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-decoration: none;
    transition: color var(--transition-standard);

    &:hover {
      color: var(--color-text-primary);
    }
  }
}

.footer__copy {
  margin: 0 0 0 auto;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

@media (max-width: 1180px) {
  .nav__panel {
    inset-inline: var(--space-4);
    inline-size: auto;
    margin-inline: 0;
  }
}

@media (max-width: 1023px) {
  .hero__stage {
    max-inline-size: 840px;
  }
}

// Планшет и ниже: три чужих горизонта превращаются в полоски — их названия всё
// равно читаются по заголовку колонки, а живая «Сегодня» занимает всю ширину.
// Пир по вертикали жёсткий: секция прибита к экрану на всю сцену, и контент
// должен влезать вместе с липкой шапкой.
@media (max-width: 1100px) {
  // Запас сверху — под липкую шапку: во время пина она остаётся на месте, и
  // без него заголовок уезжает под неё.
  .rule {
    place-content: start center;
    padding-block: calc(var(--space-16) + var(--space-4)) var(--space-8);
  }

  .rule__inner,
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

  // Подсказка лимита не должна вылезать за край доски.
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

  .hero {
    padding-block-start: clamp(var(--space-12), 18vw, var(--space-16));
  }

  // Кадр на мобилке тот же, что на десктопе: резаного портретного кроя больше
  // нет, доска целиком. Потолок — ширина контентной колонки, дальше картинка
  // только растягивалась бы без всякой пользы для читаемости.
  .hero__stage {
    max-inline-size: 360px;
    margin-block-start: clamp(var(--space-10), 9vh, var(--space-14));
  }

  .footer__inner {
    min-block-size: var(--space-14);
  }

  // Мобильный: цель и этапы встают в колонку, а связи идут последовательно —
  // от нижнего порта узла к верхнему следующего. Этапы разнесены по горизонтали
  // маргинами (не transform: координаты дуги считаем по layout-боксу), иначе
  // вертикальная дуга Vue Flow вырождается в прямую и «змейки» не видно.
  //
  // Во время пина шапка остаётся липкой сверху, поэтому контент прижат к
  // верхнему полю с запасом под неё, а не центрирован: иначе заголовок уезжает
  // под навигацию на низких экранах. Отступ заголовка вычитаем из паддинга,
  // иначе блок не влезает в вьюпорт.
  .flow {
    place-content: start center;
    padding-block: var(--space-12) var(--space-8);
  }

  .flow__rail {
    flex-direction: column;
    gap: var(--space-12);
    padding-block: 0;
  }

  .flow__stages {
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

  // На мобильном колонка плотная, поэтому раскрытое описание ложится поверх
  // соседнего узла — как на доске. Тень крупнее, чтобы слой читался.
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

  // Правило трёх на мобильном: карточка живой колонки сжимается до
  // «название + кнопки», теги уходят — слоты и счётчик читаются и без них.
  .rule__board {
    padding-block: 0;
  }

  .rule__inner {
    gap: var(--space-3);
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

  // На мобильном архивная полка — одна колонка, как `task-list--archive`
  // в продукте: две половинки по 170px не читаются.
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

  // Прокрутки-скраба нет, поэтому голова хендла не нужна: линия и так
  // нарисована целиком.
  .flow__head {
    display: none;
  }

  .skip-link {
    transition: none;
  }
}

// ── Секция «два устройства»: ноутбук с доской и телефон с днём ───────────────
// Рамки собраны вручную: крышка MacBook с чёрным безелем и камерой, основание-
// клин с выемкой под палец; у iPhone — титановая рамка, равномерный безель и
// динамический островок в статус-строке. Внутри настоящие скриншоты проекта,
// поэтому экран не диктует aspect-ratio: высоту задаёт изображение, и кадр
// не обрезается и не даёт пустых полей. Свет снизу — те же акценты, что шьют
// волну hero, и тот же способ: OGL-шейдер (composables/useHeroGlow.ts), а не
// размытые элементы, поэтому у пятна нет края.
.handoff {
  // Телефон нарочно уже ноутбука: план — большая работа, день умещается в ладони.
  --day-phone-w: 240px;

  position: relative;
  display: grid;
  align-content: center;
  min-block-size: 100svh;
  padding-block: clamp(var(--space-10), 8vw, var(--space-16));
  // Пятно света остаётся внутри секции: уходит под её контент и не задевает соседей.
  isolation: isolate;
  overflow: hidden;
}

// Подсветка пятой секции — та же волна, что лежит по нижнему краю hero, только
// окрашенная тремя акцентами. Полоса задаёт геометрию: прижата к нижнему краю
// секции и имеет фиксированную высоту, чтобы подъём света не зависел от того,
// насколько вытянулась секция на этом брейкпоинте.
.handoff__glow {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: min(720px, 100%);
  z-index: -1;
  pointer-events: none;
}

// Те же правила, что у `.hero__canvas`: до первого кадра холст пустой, поэтому
// входит он в страницу плавно, а не мигает тёмным прямоугольником.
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
  justify-items: center;
  gap: var(--space-6);
}

// Лид — единственная строчка-заголовок пятой секции, поэтому он в той же шкале,
// что `.rule__title`, а не в шкале абзацев.
.handoff__lead {
  margin: 0;
  max-inline-size: 46ch;
  color: var(--color-text-primary);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: var(--heading-display-tracking);
  line-height: var(--leading-tight);
  text-align: center;
  text-wrap: pretty;
}

.handoff__frames {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, var(--day-phone-w));
  align-items: end;
  gap: clamp(var(--space-8), 6vw, var(--space-16));
  inline-size: 100%;
  max-inline-size: 1120px;
  margin-block-start: var(--space-6);
}

.handoff__frame {
  min-inline-size: 0;
  margin: 0;
  display: grid;
  justify-items: center;
  // В одну колонку рамка не должна липнуть к левому краю: max-inline-size
  // ограничивает её ширину, а justify-self ставит по центру колонки.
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

// Выноска к нижней навигации телефона — тот же приём, что у подписей стола: пин
// на иконке и уголок в боковое поле. Координаты сняты со скриншота 390×844 с
// учётом окна iPhone (`--hole-*` ниже): иконка агента в доке первая, это 16 %
// ширины корпуса и 92 % его высоты. Уголок идёт вниз и вправо, чтобы линия не
// перечеркивала экран.
.agent {
  --agent-x: 16%;
  --agent-run: calc(90% + var(--space-6));
  --agent-y: 93%;
  --agent-drop: calc(8% + var(--space-4));

  position: absolute;
  inset: 0;
  z-index: 2;
  display: none;
  pointer-events: none;
}

.agent__dot {
  position: absolute;
  inset-block-start: var(--agent-y);
  inset-inline-start: var(--agent-x);
  transform: translate(-50%, -50%);
  inline-size: 7px;
  block-size: 7px;
  border-radius: var(--radius-full);
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}

.agent__elbow {
  position: absolute;
  inset-block-start: var(--agent-y);
  inset-inline-start: var(--agent-x);
  inline-size: var(--agent-run);
  block-size: var(--agent-drop);
  border-inline-start: 1px solid var(--ui-border-color);
  border-block-end: 1px solid var(--ui-border-color);
}

.agent__text {
  position: absolute;
  inset-block-start: calc(var(--agent-y) + var(--agent-drop));
  inset-inline-start: calc(var(--agent-x) + var(--agent-run));
  transform: translateY(-50%);
  padding-inline-start: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-none);
  white-space: nowrap;
}

@media (min-width: 1440px) {
  .agent {
    display: block;
  }
}

.handoff__note {
  margin: var(--space-6) auto 0;
  color: var(--dim);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-align: center;
  text-wrap: balance;
}

// ── Мокапы устройств ────────────────────────────────────────────────────────────
// Рамки — настоящие продуктовые рендеры MacBook Pro и iPhone с прозрачным окном
// экрана (MIT, github.com/bunlongheng/frames). Скриншот лежит под рамкой и вписан
// точно в это окно: безель, камера, шарнир, торцы, кнопки и Dynamic Island —
// непрозрачные пиксели самой картинки, поэтому они сами ложатся поверх витрины.
// Проценты сняты обходом альфа-канала рамки, а не на глаз.
.device {
  position: relative;
  inline-size: 100%;
  min-inline-size: 0;
  filter: drop-shadow(0 var(--space-3) var(--space-8) color-mix(in srgb, black 55%, transparent));
}

// На белом фоне та же тень ложится грязным пятном прямо под прибором: светлой
// теме нужен мягче и шире, иначе мокап повисает на чёрном размытии.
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
  // Скругление стекла. В этом рендере прозрачное окно доходит до самой границы
  // корпуса, поэтому без срезания углов квадратный угол скриншота выступает за
  // скруглённый корпус. Проценты — не отмеренные на глаз отступы, а радиус дуги
  // стекла (95 px) относительно сторон самого окна (679×1476 px в кадре 735×1523).
  border-radius: var(--hole-r-h, 0%) / var(--hole-r-v, 0%);
  // Подложка — цвет рабочего холста приложения (18,18,18 в обоих скриншотах), а не
  // чёрный: полоса, которую не закрыл скриншот, читается как край самого экрана,
  // а не как дырка в рамку.
  background: color-mix(in srgb, white 7%, black);
}

// Размеры задаёт не `inset`, а width/height: для замещаемых элементов auto +
// обе стороны дают перекос, и браузер берёт внутреннюю высоту картинки.
//
// По умолчанию скриншот вписывается, а не заполняет окно. У телефона полоса стекла
// под Dynamic Island уже, чем сам кадр 390×844: `cover` срезал по 20 px с верху и с
// низу, то есть шапку приложения и нижнюю навигацию. `contain` ничего не режет —
// остаток по бокам закрывает подложка, и она того же цвета, что фон приложения.
.device__shot {
  position: absolute;
  inset-block-start: var(--shot-t, 0%);
  inset-inline-start: 0;
  inline-size: 100%;
  block-size: calc(100% - var(--shot-t, 0%));
  object-fit: contain;
}

// Окно 2560×1600 px в кадре 3306×1897 — честные 16/10, выреза крышки в этой
// рамке нет. Скриншот снят в том же 16/10, поэтому стекло можно залить целиком:
// `cover` снимает по 2 px с верху и с низу, это только фон холста.
.device--macbook {
  --hole-l: 11.2825%;
  --hole-t: 6.4839%;
  --hole-w: 77.435%;
  --hole-h: 84.3437%;

  .device__shot {
    object-fit: cover;
  }
}

// Окно 1320×2868 px в кадре 1428×2959 — 19.5/9. Dynamic Island занимает верхние
// 6,66 % кадра, поэтому шапка приложения начинается под ним, а не под островом.
.device--iphone {
  --hole-l: 3.7815%;
  --hole-t: 1.5546%;
  --hole-w: 92.437%;
  --hole-h: 96.9246%;

  --hole-r-h: 14%;
  --hole-r-v: 6.44%;

  --shot-t: 5.27%;
}

// Компактор: рамки в столбик — план сверху, он и есть начало истории.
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

// ── Шестая секция — «общая доска» ───────────────────────────────────────────────
// Секция идёт после «хендоффа» и своей высоты на экран не просит: блок живёт по
// контенту, поэтому полёт карточки привязан к прокрутке страницы, а не к пину.
.collab {
  position: relative;
  display: grid;
  align-content: center;
  padding-block: clamp(var(--space-10), 8vw, var(--space-16));
}

// Колонка фиксирована шириной контейнера: иначе auto-колонка разрастается до
// max-content широкого кадра и уезжает вправо, а `justify-items: center`
// центрирует кадр симметричным выходом за обе кромки шелла.
.collab__inner {
  display: grid;
  grid-template-columns: minmax(0, 100%);
  justify-items: center;
  gap: var(--space-4);
}

.collab__intro {
  display: grid;
  gap: var(--space-3);
  justify-items: center;
}

// Заголовок — целое предложение, поэтому дисплейная шкала не годится: 76 знаков
// в uppercase на clamp(24…40px) легли бы тремя рядами капса. Кегль растёт с
// 20 до 24 px, строчные буквы, ширину держит 34ch, перенос балансирует text-wrap.
.collab__title {
  margin: 0;
  max-inline-size: 34ch;
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: clamp(var(--text-xl), 2.2vw, var(--text-2xl));
  font-weight: var(--weight-bold);
  letter-spacing: var(--heading-1-tracking);
  line-height: var(--heading-1-leading);
  text-align: center;
  text-wrap: balance;
}

.collab__points {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
  inline-size: 100%;
  max-inline-size: 1040px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.collab__point {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

// Пункт — одна строка заголовка: на сжатой колонке он режется, а не переносится.
.collab__point-title {
  @include heading-3;
  @include text-ellipsis;
  color: var(--color-text-primary);
}

.collab__point-text {
  margin: 0;
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  line-height: var(--body-leading);
  text-wrap: pretty;
}

// Чипы ролей — одна строка из четырёх подписей.
.collab__roles {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.collab__role {
  @include text-ellipsis;
  max-inline-size: 100%;
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--ui-border-color);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
}

// Кадр доски — настоящий снимок рабочей доски: `.hero-shot` даёт только геометрию
// шелла (nest-shell 24/8 и вложенный радиус), а поверхность, кромку и тень
// это правило перебивает, так как стоит в файле после `.hero-shot` на равной
// специфичности: вместо светлого паспарту — матовое акриловое стекло. Кадр широк
// почти на весь экран, но потолок 1280px ниже нативных 1440px снимка: кадр
// всегда ужат, а не растянут, — так доска читается на полном экране и не
// разваливается на 390px. `margin-inline: auto` здесь не ставят: у grid-ребёнка
// шире колонки авто-поля разрешаются в 0 и прижимают кадр к start, — центр
// держит `justify-items: center` у `.collab__inner`. Доска остаётся декорацией
// под aria-hidden: кнопок, ссылок и hover/focus-состояний внутри нет,
// pointer-events сняты. `container-type:
// inline-size` делает кадр контейнером запросов: слой присутствия измеряется в
// cqi, то есть долях ширины кадра, — как курсоры живой доски живут внутри
// transform-панели Vue Flow (`translate(x,y) scale(zoom)`) и масштабируются
// вместе с холстом.
.collab__frame {
  position: relative;
  container-type: inline-size;
  inline-size: min(calc(100vw - 2 * clamp(var(--space-3), 2vw, var(--space-6))), 1280px);
  pointer-events: none;
  background: color-mix(in srgb, var(--color-surface-1) 46%, transparent);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
  border: var(--ui-border);
  box-shadow: var(--shadow-sm);
}

// Светлая тема: на белой странице 46% поверхности почти невидимы, стекло
// становится матовее — 28%.
.light-theme {
  .collab__frame {
    background: color-mix(in srgb, var(--color-surface-1) 28%, transparent);
  }
}

// Кадры лежат друг на друге: A задаёт размер блока своими width/height, B —
// абсолютная накладка. Конечное состояние покоя — кадр A (B выключен), поэтому
// без JS и при reduced-motion секция выглядит законченной: движение только
// добавляет перенос узла.
.collab__shots {
  position: relative;
  display: block;
}

.collab__shots .collab__shot--carried {
  position: absolute;
  inset: 0;
  block-size: 100%;
  opacity: 0;
}

// Слой присутствия повторяет поля рамы: inset равен паддингу шелла
// (--nest-pad из nest-shell), поэтому координаты курсоров — проценты от кадра
// 1440×900, а не пиксели: кадр масштабируется, курсоры остаются на узлах.
// Геометрия самих курсоров задана в cqi — долях ширины кадра — но с нижним
// порогом: max(доля кадра, живой размер presence-слоя). Кадр ограничен 1280 px
// (ниже нативных 1440 px съёмки), поэтому 1cqi здесь ≈ 12,8 «бордовых» пикселя,
// а на телефоне (390 px минус 2 × --space-3 полей) ≈ 3,7: без порога
// глиф и подпись сжимались в невидимые точки. Пороги — те же токены, что уже
// стоят в BoardPresenceLayer: глиф 15×18 → --space-4/--space-5, зазор 4 →
// --space-1, тень 8/18 → --space-2/--space-5, кегль 12 → --text-xs, паддинги
// 4/8 → --space-1/--space-2. Живая доска на телефоне показывает курсор 15 px
// на весь экран — демо держит тот же минимум; на широком кадре величина всё
// ещё растёт с масштабом доски, когда cqi превышает порог.
// Своего transform у слоя намеренно нет: translate курсоров принадлежит GSAP.
.collab__presence {
  position: absolute;
  inset: var(--nest-pad);
  overflow: visible;
  pointer-events: none;
}

// Курсоры — дословная копия BoardPresenceLayer: тот же глиф 15×18 бордовых
// пикселей (max(1.04×1.25cqi кадра, --space-4×--space-5)) с обводкой цветом
// фона страницы, та же пилюля-подпись на 88% цвета участника, та же тень.
// Имена и цвета приходят из DEMO_COLLABORATORS (utils/demoSeed.ts).
.collab__cursor {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: max(0.28cqi, var(--space-1));
  will-change: transform;
  filter: drop-shadow(0 max(0.56cqi, var(--space-2)) max(1.25cqi, var(--space-5))
      rgba(0, 0, 0, 0.2));
}

// Покой владельца узла — центр прямоугольника «Восстановления» в кадре A:
// ((1041+82)/1440, (724+39)/900). GSAP двигает только translate от этой точки.
.collab__cursor--owner {
  inset-inline-start: 77.9%;
  inset-block-start: 84.8%;
}

// Второй участник покоится над веткой «Продуктовый план» ≈ (720, 620).
.collab__cursor--drifter {
  inset-inline-start: 50%;
  inset-block-start: 68.9%;
}

.collab__cursor-pointer {
  display: block;
  inline-size: max(1.04cqi, var(--space-4));
  block-size: max(1.25cqi, var(--space-5));

  svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
  }

  path {
    fill: var(--presence-color, var(--color-accent));
    stroke: var(--color-bg);
    stroke-linejoin: round;
    stroke-linecap: round;
    stroke-width: 2.4;
  }
}

// Подпись — цвет участника 88% сдомнённый чёрным, текст — фон страницы:
// ровно так же, как на живой доске (BoardPresenceLayer), только в масштабе
// кадра с тем же порогом: кегль 12 бордовых px — max(0.83cqi, --text-xs),
// паддинги 4/8 — max(0.28/0.56cqi, --space-1/--space-2), отступ 8 — --space-2,
// потолок ширины 120 px живого слоя закрыт порогом --space-16 (64 px): имена
// демо («Алекс», «Ким») влезают целиком, ellipsis остаётся на длинных именах.
.collab__cursor-label {
  max-inline-size: max(8.33cqi, var(--space-16));
  margin-inline-start: max(0.56cqi, var(--space-2));
  padding: max(0.28cqi, var(--space-1)) max(0.56cqi, var(--space-2));
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--presence-color, var(--color-accent)) 88%, #000);
  color: var(--color-bg);
  font-size: max(0.83cqi, var(--text-xs));
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}

// Телефон: одна колонка пунктов; движение отключено, курсоры стоят на местах.
@include mobile {
  .collab__points {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  // Курсоры держат живой размер presence-слоя (порог max() выше, чем
  // cqi узкого кадра), поэтому под покойной точкой владельца — узел нижнего
  // ряда «Восстановление» на 84,8% — пилюле не остаётся места до нижней кромки
  // рамки. Подпись разворачивается вверх: кончик стрелки стоит ровно на узле,
  // низ пилюли — у точки покоя (без зазора: с зазором --space-1 верхний край
  // пилюли залезал на границу узла «Сон» над рядом), а центр — на кончике, так
  // что перекрыт ровно один узел. Подпись второго участника («Продуктовый
  // план», 50%/68,9%) ложится вниз в межстрочный зазор и с владельцем не
  // сталкивается. Движения на этой ширине нет — курсоры стоят на местах.
  .collab__cursor--owner .collab__cursor-label {
    position: absolute;
    inset-block-end: 100%;
    inset-inline-start: 0;
    margin-inline-start: 0;
    transform: translateX(-50%);
  }
}

// ── Седьмая секция — блок поддержки ─────────────────────────────────────────────
// Две колонки при ≥768px: слева заголовок и подпись, справа столбец из двух
// способов. Заголовок — на той же дисплейной шкале, что соседние #handoff и
// #collab, чтобы хвост лендинга читался одним рядом.
.donate {
  position: relative;
  display: grid;
  align-content: center;
  padding-block: clamp(var(--space-10), 8vw, var(--space-16));
}

// Фон — декоративная SVG-лента по прямому заказу: инлайн <svg> с двумя
// волнистыми полосами слева направо, анимируется только transform самого
// слоя. Hex (#2563EB, #7aa2ff) в stop-цветах — прецедентная пара геройской
// подсветки (composables/useHeroGlow.ts и utils/accentColors.ts), а не новые
// цвета: `--color-accent` в этой теме серая и не светится. stop-opacity
// (0.14 / 0.1) повторяет прежнюю альфу переливки. Период 8s вне шкалы
// --duration-* (150–550ms) осознанно: шкала меряет фидбек взаимодействий,
// а эмбиент-петли в проекте уже живут вне неё (neon-wait-spin в mixins.scss).
// Анимация трогает только transform; база без медиа-условия — статичная
// лента, именно она остаётся при prefers-reduced-motion.
.donate__glow {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: 200%;
  block-size: 100%;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  filter: blur(64px);
}

// Светлая тема: на белом свечение ниже — тот же слой, но opacity 0.55,
// поэтому эффективная альфа стопов (0.14 × 0.55 ≈ 8%) не перевешивает тёмную.
.light-theme {
  .donate__glow {
    opacity: 0.55;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .donate__glow {
    animation: donate-wave-drift 8s linear infinite;
    will-change: transform;
  }
}

// Петля возвращается в старт: слой уходит на −25% собственной ширины и
// возвращается — на склейке цикла нет рывка. Лента в два раза шире секции,
// поэтому смещение на половину секции не оголяет край: правая часть слоя
// всё равно накрывает секцию, а размытые края градиента это скрывают.
@keyframes donate-wave-drift {
  0% {
    transform: translate3d(0, 0, 0);
  }

  50% {
    transform: translate3d(-25%, 0, 0);
  }

  100% {
    transform: translate3d(0, 0, 0);
  }
}

// Контент лежит над ambient-слоем: у `.donate__glow` z-index 0, у inner — 1.
.donate__inner {
  position: relative;
  z-index: 1;
  display: grid;
  gap: var(--space-6);
}

.donate__intro {
  display: grid;
  gap: var(--space-2);
  justify-items: start;
  max-inline-size: 62ch;
  text-align: start;
}

.donate__title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: var(--heading-display-tracking);
  line-height: var(--heading-display-leading);
  text-wrap: balance;
}

.donate__lead {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  line-height: var(--body-leading);
  text-wrap: pretty;
}

// Правый столбец: два способа друг под другом, у каждого — своя крупная
// кнопка в две строки и (для USDT) сворачиваемый блок адреса. Кнопки
// растянуты на всю ширину колонки: пояснение читается под названием способа,
// а не болталось снаружи.
.donate__actions {
  display: grid;
  gap: var(--space-5);
  min-width: 0;
  justify-items: stretch;
}

.donate__method {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  justify-items: stretch;
}

.donate__usdt {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  inline-size: 100%;
  justify-items: start;
}

// Крупные кнопки способов: локальный override — только геометрия и раскладка
// слота (две строки), цвета, границы и состояния по-прежнему рисует AppButton.
// size="lg" у примитива нет, поэтому высота поднята до --control-height-lg.
.donate__cta,
.donate__toggle {
  inline-size: 100%;
  min-block-size: var(--control-height-lg);
  padding-block: var(--space-3);
  justify-self: stretch;
}

// Двухстрочный слот: название способа и короткое пояснение. white-space:
// normal переопределяет наследуемый от примитива nowrap, выравнивание — по
// левому краю, как весь текст секции.
.donate__cta-lines {
  display: grid;
  gap: var(--space-1);
  justify-items: start;
  text-align: start;
  min-width: 0;
  white-space: normal;
}

.donate__cta-title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

// Пояснение внутри кнопки — caption-шкала: второстепенный текст, не
// конкурирующий с названием способа.
.donate__cta-note {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.donate__addr {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  justify-items: start;
  min-width: 0;
  inline-size: 100%;
}

.donate__addr-label {
  @include text-ellipsis;
  margin: 0;
  max-inline-size: 100%;
  color: var(--color-text-secondary);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
  font-weight: var(--weight-medium);
}

// Адрес — обычный текст, поэтому переносится целиком, а не режется.
.donate__addr-value {
  margin: 0;
  max-inline-size: 100%;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
  overflow-wrap: anywhere;
}

// Без доступа к clipboard кнопка не рендерится вовсе, и адрес остаётся строкой,
// которую можно выделить целиком.
.donate__addr-value.is-selectable {
  user-select: all;
  cursor: text;
}

// Ячейка под контрол зарезервирована заранее: флаг доступности буфера
// появляется на mount, и без резерва строка адресата подпрыгнула бы.
.donate__copy-slot {
  display: grid;
  justify-items: center;
  align-items: center;
  min-block-size: var(--control-height-md);
}

// Обе подписи лежат в одну ячейку: ширина кнопки равна более длинной строке и
// при смене «Копировать адрес» → «Адрес скопирован» не прыгает. Скрытая —
// через `visibility`, а не `display`, иначе ячейка перестала бы её мерить.
.donate__copy-labels {
  display: grid;
}

.donate__copy-label {
  grid-area: 1 / 1;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);

  &.is-off {
    visibility: hidden;
  }
}

// Строка подтверждения объявлена заранее: у неё есть резерв высоты, поэтому
// появление текста не сдвигает дисклеймер.
.donate__status {
  @include text-ellipsis;
  margin: 0;
  inline-size: 100%;
  justify-self: stretch;
  max-inline-size: 100%;
  min-block-size: var(--space-5);
  color: var(--color-text-secondary);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
  text-align: start;

  &.is-success {
    color: var(--color-success);
  }

  &.is-error {
    color: var(--color-error);
  }
}

// Подсказка под строкой адреса: говорит, что делает кнопка копирования,
// пока статус молчит. Caption-шкала, переносится целиком.
.donate__usdt-tip {
  margin: 0;
  min-width: 0;
  max-inline-size: 100%;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-align: start;
  text-wrap: pretty;
}

.donate__disclaimer {
  margin: 0;
  max-inline-size: 62ch;
  color: var(--dim);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-align: start;
  text-wrap: pretty;
}

// 768+: две колонки — слева заголовок и подпись, справа столбец способов
// шириной до 380px; дисклеймер — под колонками во всю ширину. Внутри правой
// колонки адрес и кнопка — одна строка: подпись над адресом слева, сама строка
// «адрес — кнопка» (адрес растягивает первую колонку, кнопка прижата к правому
// краю).
@include desktop {
  .donate__inner {
    grid-template-columns: minmax(0, 1fr) minmax(0, 380px);
    align-items: start;
  }

  .donate__disclaimer {
    grid-column: 1 / -1;
  }

  .donate__addr {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    justify-items: start;
    text-align: start;
  }

  .donate__addr-label {
    grid-column: 1;
    grid-row: 1;
    justify-self: start;
  }

  // Адрес переносится, а не усекается: 34 символа реквизитов получатель должен
  // сверить целиком — усечённый хвост нельзя ни проверить, ни восстановить.
  // Многострочность не ломает сетку: адрес остаётся в первой колонке, кнопка —
  // во второй, `min-width: 0` даёт колонке сжиматься.
  .donate__addr-value {
    grid-column: 1;
    grid-row: 2;
    min-width: 0;
    max-inline-size: 100%;
    justify-self: start;
    text-align: start;
  }

  .donate__copy-slot {
    grid-column: 2;
    grid-row: 2;
    justify-self: end;
  }
}

// Телефон: одна колонка — заголовок, подпись, затем кнопки столбцом; контролы
// на всю ширину с touch-target, адрес переносится.
@include mobile {
  .donate__inner {
    justify-items: stretch;
    align-items: stretch;
  }

  .donate__intro,
  .donate__actions,
  .donate__method,
  .donate__disclaimer {
    inline-size: 100%;
    justify-items: stretch;
  }

  .donate__cta,
  .donate__toggle,
  .donate__copy,
  .donate__copy-slot {
    min-block-size: var(--touch-target);
    inline-size: 100%;
    justify-self: stretch;
  }
}
</style>
