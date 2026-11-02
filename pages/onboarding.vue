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
  title: 'COF Board — цели и задачи с ИИ-агентом',
  description:
    'Опишите цель одной фразой — COF Board разложит её на этапы и задачи. Доска, привычки, фокус и аналитика. Демо без регистрации.',
  ogTitle: 'COF Board — от цели до плана за один разговор',
  ogDescription:
    'ИИ-агент собирает цель, этапы и задачи на доске. Привычки, фокус-сессии и аналитика. Демо без регистрации.',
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
          'Планировщик с ИИ-агентом: собирает цель, этапы и задачи на одной доске. Привычки, фокус-сессии и аналитика.',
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
// Живых холстов общего свечения может быть несколько — каждый монтируется
// общим циклом и тем же списком освобождается при размонтировании.
const dayGlowHandles: HeroGlowHandle[] = []

// Хвостовые триггеры (пятая секция) не регистрируются в момент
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

  const nav = document.querySelector<HTMLElement>('.nav')
  const offset = -((nav?.getBoundingClientRect().height ?? 0) + 16)
  // Секция в пине сдвинута фиксом: её rect — середина пина, вход даёт st.start.
  // Один расчёт на все режимы прокрутки: пин живёт и при reduced motion.
  const pin = ScrollTrigger.getAll().find(
    (st) => st.pin && st.trigger && (st.trigger === target || st.trigger.contains(target)),
  )
  const top = pin
    ? pin.start + offset
    : target.getBoundingClientRect().top + window.scrollY + offset

  // Панель меню размонтируется кликом — без переноса фокус уходит в body.
  // Фокус до прокрутки: иначе браузер сдвинет страницу сам и сломает `top`.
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

// ScrollTrigger на полном refresh сначала ставит скролл в 0, а в конце
// возвращает позицию из своего кэша. Когда сцены пересобирает `matchMedia`,
// кэш не обновляется, и страница прыгает в начало. Держим «якорь» чтения:
// первую позицию до пересборки, возвращаем её после каждого refresh и
// отпускаем, когда пересборка затихла или пользователь сам начал скроллить.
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
      // ScrollTrigger обнулил скролл, пока Lenis ещё держит пределы прошлой
      // раскладки. Без resize() scrollTo клампится к нулю и молча выходит.
      lenis.resize()
      lenis.scrollTo(y, { immediate: true })
    } else {
      window.scrollTo(0, y)
    }
  }

  // Следующий refresh этой же пересборки снова сбросит скролл — продлеваем
  // удержание, пока ветки matchMedia не достроятся.
  if (scrollAnchorTimer !== null) window.clearTimeout(scrollAnchorTimer)
  scrollAnchorTimer = window.setTimeout(() => {
    scrollAnchor = null
    scrollAnchorTimer = null
  }, 600)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menuOpen.value) {
    closeMenu()
    // Панель уходит из DOM, и фокус иначе падает в body — возвращаем его
    // кнопке, которая меню открыла.
    document.querySelector<HTMLElement>('.nav__burger')?.focus()
  }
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
    'На доске виден весь путь: цель, этапы и задачи.',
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
// Дефолт — конечное состояние сцены: две задачи остались в дне, третья уже
// на полке. Это же 2/1 показывают статика, reduced-motion и fallback; пин
// обнуляет счётчики при регистрации и приходит к нему же к концу сцены.
const ruleDayCount = ref(2)
// Архив заполнен в том же конечном состоянии: подпись «1 в архиве» и видимая
// карточка на полке включаются вместе. Пин-ветка обнуляет его при регистрации.
const ruleArchivedCount = ref(1)

// Подсказка лимита — часть сцены: без прокрутки-скраба она висела бы поверх
// первой карточки навсегда, а в реальном списке её показывают по наведению.
const ruleScrubbing = ref(false)

function syncRuleScene(progress: number): void {
  const count =
    progress < 0.14 ? 0 : progress < 0.21 ? 1 : progress < 0.28 ? 2 : progress < 0.56 ? 3 : 2
  if (ruleDayCount.value !== count) ruleDayCount.value = count

  // 0.58 — старт карточки архива в таймлайне: счётчик и `v-if` пустой подписи
  // переключаются ровно в тот кадр, когда карточка начинает проявляться.
  const archived = progress >= 0.58 ? 1 : 0
  if (ruleArchivedCount.value !== archived) ruleArchivedCount.value = archived
}

// Третья карточка живого дня уезжает на полку. Прячет её счётчик архива —
// тот же источник, что рисует подписи, поэтому статика, reduced-motion и
// fallback показывают конечное состояние 2/1 без дубля. В пине GSAP держит
// opacity инлайном, и переход остаётся плавным.
function isSlotCardInArchive(horizon: { live: boolean }, index: number): boolean {
  return horizon.live && index === 2 && ruleArchivedCount.value > 0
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
// адресат: «виджеты» указывают на «Сессию» (0.29), «ваш ритм» на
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
    text: 'ваш ритм',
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
  // по нижнему краю: свет считает шейдер, поэтому у него нет края. Монтируется
  // общим путём: живой холст получает каждая `.section-glow--canvas` (сейчас
  // это только #handoff — средние секции гасят волну CSS-приближением по
  // вердикту Кисти: два WebGL-контекста на страницу вместо пяти).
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

  // Смена matchMedia-ветки пересобирает пины; позицию скролла держим сами,
  // иначе после refresh страница оказывается в начале документа. Resize ловим
  // в capture, чтобы снять позицию раньше обработчика ScrollTrigger.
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

  // Вписать сцену в низкий вьюпорт, не выключая её: коэффициент `--scene-fit`
  // сжимает содержимое секции через `zoom` (в отличие от `transform: scale`
  // он уменьшает и layout-бокс, поэтому пин не выходит за край экрана и низ
  // секции не клипается). Считается от фактической высоты inner за вычетом
  // паддингов секции и пересчитывается на каждом `onRefresh`: баннер согласия,
  // поворот экрана и resize гоняют `ScrollTrigger.refresh()`, и сцена переодевает
  // коэффициент вместе с ним.
  //
  // Пол — 0.8, ниже нельзя: `--text-2xs` это 10 px, минимальный шрифт системы,
  // и с множителем 0.8 он рендерится ровно в 8 px — нижний предел читаемости.
  // Если сцене не хватает даже 0.8, пин не ужимается дальше: контроллер
  // createPinnableScene переключает сцену на статичный fallback.
  const FIT_FLOOR = 0.8

  // Резерв под фиксированный баннер согласия: сколько пикселей от нижнего
  // края вьюпорта занимает панель вместе со своим отступом `--consent-bottom`
  // (на лендинге это `--board-dock-end`). Снимается с живого узла панели по
  // getBoundingClientRect, а не константой: на 632 полоса одна, на 390 —
  // другая, после закрытия баннера резерв равен нулю.
  function consentReserve(): number {
    const panel = document.querySelector<HTMLElement>('.consent__panel')
    if (!panel) return 0
    const rect = panel.getBoundingClientRect()
    if (rect.height <= 0 || rect.top >= window.innerHeight) return 0
    const bottomInset = Number.parseFloat(getComputedStyle(panel).bottom) || 0
    // Входная анимация сдвигает rect translateY-ом: резерв считаем от финальной
    // позиции — фактический layout-box плюс использованный CSS-отступ.
    return Math.max(0, Math.ceil(Math.max(rect.height, panel.offsetHeight) + bottomInset))
  }

  // Возвращает «нужный» коэффициент до отсечения полом: если он ниже
  // FIT_FLOOR, сцена в текущем виде нечитаема — решение за контроллером.
  function fitScene(inner: HTMLElement | null, section: HTMLElement | null): number {
    if (!inner || !section) return 1
    // Резерв добавляется к нижнему паддингу секции: inner центрируется внутри
    // padding-бокса, поэтому край пинаемой сцены остаётся строго выше верхней
    // кромки баннера — пересечение нулевое без предположений о высоте панели.
    section.style.setProperty('--scene-bottom-reserve', `${consentReserve()}px`)
    // Снимаем сжатие, чтобы измерить естественную высоту, затем ставим
    // коэффициент обратно — CSS читает `zoom: var(--scene-fit, 1)`.
    inner.style.removeProperty('--scene-fit')
    const natural = inner.offsetHeight
    if (!natural) return 1
    const cs = getComputedStyle(section)
    const padStart = Number.parseFloat(cs.paddingBlockStart) || 0
    const padEnd = Number.parseFloat(cs.paddingBlockEnd) || 0
    const needed = (window.innerHeight - padStart - padEnd) / natural
    const fit = Math.min(1, Math.max(FIT_FLOOR, needed))
    inner.style.setProperty('--scene-fit', String(fit))
    // Zoom округляет boxes: если край inner всё равно вылез за контент-бокс
    // секции, ужимаем ещё раз по фактическому rect. При align-content: center
    // центр блока уезжает на половину смещения, поэтому дефицит удваиваем.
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

  // Компактная ступень «потока» и «правила трёх»: когда нужный коэффициент
  // ниже пола, класс-присутствие убирает из раскладки служебную обвязку —
  // тексты остаются в DOM нетронутыми, меняется только видимость узлов.
  // Высота пересчитывается после каждой ступени; вторая ступень — бейджи
  // горизонтов «правила», только если после первой всё ещё тесно.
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

  // Ступени стола — подписи осей: при нужном коэффициенте < 0.9 остаётся
  // каждая вторая подпись (visibility — ряд не перестраивается), при < 0.8
  // ряд оси X и метки оси Y гаснут целиком, сетка графика остаётся. Размеры
  // шрифтов не трогаем — дело в присутствии подписей, не в масштабе.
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

  // Ветка без пина обязана снять коэффициент, классы компакта и резерв: иначе
  // после поворота экрана статичная сцена осталась бы сжатой для прошлого
  // вьюпорта, а добавленный паддинг продолжал бы есть высоту документа.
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

  // Контроллер пинаемой сцены с фолбэком по читаемости. Режим — «пин»
  // (ScrollTrigger-пин со сжатием `--scene-fit`) или «статика» (тот же
  // one-shot fade, что жил под высотным порогом) — пересчитывается по
  // фактическим высотам на каждом refresh и на каждом resize окна: закрытие
  // баннера согласия гонит resize (notifyLayout в AnalyticsConsent), поэтому
  // сцена, которой в компакте не хватало до пола 0.8, пинится обратно; и
  // наоборот — доедать шрифт ниже 8 px сцена не обязана и уходит в статику.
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

    // apply(false) вызывается из `onRefresh` внутри цикла refresh: коэффициенты
    // и классы менять безопасно, а создавать/убивать пины — нет, переключение
    // режима переносится на следующий тик через schedule().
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

  // Пин «потока»: секция держится на экране, пока связи прорисовываются. В
  // низком вьюпорте сцена вписывается коэффициентом `--scene-fit` (fitScene) с
  // компактной ступенью, а если и компакт не дотягивает до пола 0.8 — контроллер
  // переключает её на статичный fade; ниже высотного порога fallback живёт
  // отдельной веткой matchMedia (см. пороги регистрации ниже).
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

  // Тело пина «потока»: контроллер создаёт его при входе в режим пина и убивает
  // revert-ом контекста при выходе — поэтому таймлайн живёт в отдельной функции.
  function mountFlowPin(onSceneRefresh: () => void): void {
    if (!flow) return
    layoutFlowWire()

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

    // Карточку цели не анимируем вовсе: при переходе по якорю и на первом
    // кадре пина она должна стоять в конечном состоянии. Любой fade — хоть
    // отдельным триггером, хоть в скрабе — оставляет кадр, где узел уже
    // должен быть, но его ещё нет.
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
          // Пересбор сцены после resize/refresh: дуги живут от фактической
          // высоты, а режим пин/статика пересчитывает контроллер — он же
          // реагирует на закрытие баннера согласия (resize от notifyLayout).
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

  // Вьюпорт ниже порога читаемости: пина нет, но сцена не замирает — те же
  // фазы, что в пине (заголовок → дуги → головы по маршруту → этапы → подпись),
  // проигрываются временем, а не скроллом. Один ScrollTrigger-вход: при подходе
  // секции (`once: true`) таймлайн стартует и идёт ~3,3 с — меньше, чем обычный
  // проход секции колесом, поэтому промежуточные кадры видны до выхода из
  // вьюпорта. Без `pin` и без `scrub`: скролл не блокируется, start/end
  // триггера не растягивают документ.
  //
  // Начальные состояния (`opacity: 0`, `drawSVG: '0%'`) живут только в этой
  // no-preference-ветке и снимаются revert-ом контекста: prerender HTML и
  // no-JS-фолбэк никогда не показывают пустые узлы.
  function registerFlowFallback(): void {
    if (!flow) return
    const inner = flow.querySelector<HTMLElement>('.flow__inner')
    releaseScene(inner, flow)
    // Снятие зума и резерва сдвигает геометрию рельса — дуги перемеряем до
    // расстановки твидов, иначе motionPath heads пойдёт по устаревшему `d`.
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

    // Секунды вместо progress-единиц пина, порядок фаз тот же: шаг между дугами
    // чуть больше самой прорисовки, чтобы этап успел «сесть» до старта
    // следующей связи.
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

  // Пин «правила трёх»: скраб ведёт счётчики и архив. Состояние «пусто»
  // выставляется только в теле пина — в fallback сцена статична. Режим выбирает
  // контроллер по фактической высоте, как в «потоке»; компактные ступени здесь
  // двухслойные: сначала подсказки и теги, затем бейджи горизонтов.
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
        // Финалайзер счётчиков обязан отрабатывать на пути контроллера явно, а не
        // «по кладу gsap.context»: Context.add пушит возвращаемое значение колбэка
        // в _r и зовёт его только на revert (gsap-core 3.15: _r.push(result),
        // _r.forEach в kill(revert)) — поведение внутреннее и на него нельзя
        // опираться как на контракт. Ловим результат регистрации и зовём сами
        // перед revert; повторный вызов безвреден (finalizer — присваивания).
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
          onRefresh: (self) => {
            syncRuleScene(self.progress)
            onSceneRefresh()
          },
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
      // Пустую подпись не гасим твидом: её снимает `v-if` ровно в тот момент,
      // когда счётчик архива становится 1 (порог 0.58 в `syncRuleScene`).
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

  // Без пина сцена не замирает: тот же порядок битов, что в скраб-таймлайне
  // (заголовок → задачи падают в слоты → кольцо архива → карточка уезжает →
  // полка → точки → импульс слота 3 → подпись), только ведёт время, а не
  // прокрутка. Длительность таймлайна остаётся ровно 1 и позиции твидов —
  // те же, что в пине, поэтому нормированный `progress` совпадает с порогами
  // `syncRuleScene`, а `timeScale` растягивает прогон до ~3 с реального
  // времени. Начальные состояния («пусто») ставит эта no-preference-ветка и
  // снимает revert контекста; счётчики доводим до финальных 2/1 в cleanup,
  // чтобы после отката ветки статика не осталась с пустой сценой.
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
      // Бит 1 — задачи падают в слоты по одной (позиции совпадают с пином:
      // счётчик в `syncRuleScene` переключается ровно на их границах).
      .from(
        '[data-rule-slot] .rule-card',
        { opacity: 0, y: -18, scale: 0.96, duration: 0.1, ease: 'power3.out', stagger: 0.07 },
        0.04,
      )
      // Бит 3 — архив: кольцо, съезд карточки, подъём на полку.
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
      // Бит 4 — импульс освободившегося слота и финальная подпись.
      .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1.22, duration: 0.05, ease: 'power2.out' }, 0.72)
      .to('[data-rule-slot="3"] .rule-slot__ghost', { scale: 1, duration: 0.07, ease: 'power2.inOut' }, 0.77)
      .from('[data-rule-note]', { opacity: 0, y: 16, duration: 0.1 }, 0.9)

    return () => {
      ruleDayCount.value = 2
      ruleArchivedCount.value = 1
      ruleScrubbing.value = false
    }
  }

  // Компактный стол: абсолютные точки покоя в экран не влезают, сетка
  // распрямляется, и каждая карточка долетает до своей строки сама.
  function registerShowcaseCompact(): void {
    releaseScene(root?.querySelector<HTMLElement>('.showcase__inner') ?? null, showcase)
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

    // Сцены «поток» и «правило трёх» регистрируются отдельными ветками
    // `matchMedia` ниже: пин включается везде, где сцена вписывается во
    // вьюпорт коэффициентом `--scene-fit`, а на совсем коротких экранах
    // работает статичный fallback.

    // Тело хвоста — отложенным вызовом (см. объявление `registerTailReveals`):
    // регистрация должна произойти уже с pin-spacing `#showcase` в документе.
    registerTailReveals = () => {
      // Заголовок «Делайте вместе» — тот же one-shot, что у хвоста: без пина и
      // без инвалидации (стартовые значения статичные).
      gsap.from(root.querySelector('[data-collab-reveal]'), {
        opacity: 0,
        y: 28,
        duration: 0.55,
        ease: 'power3.out',
        scrollTrigger: { trigger: '[data-collab-reveal]', start: 'top 88%' },
      })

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

    }
  })

  // Развилка живёт отдельными условиями, а не вложенными вызовами:
  // `MatchMedia.add()` отдаёт внутрь колбэка контекст, а не сам `MatchMedia`,
  // и вложенный `add()` с медиа-запросом повесил бы функцию, но не выполнил её.
  //
  // Пин «потока», «правила трёх» и «стола» включается везде, где сцена
  // вписывается во вьюпорт коэффициентом `--scene-fit` (fitScene) с читаемым
  // результатом. Порог один для всех трёх сцен и всех ширинок: 520 px доступной
  // высоты. Снимался по замерам естественной высоты содержимого (самая высокая
  // сцена мобильного band — 749 px, планшета — 901, стола на десктопе — 669 плюс
  // паддинги): ниже 520 даже пол 0.8 (8 px для `--text-2xs`) не покрывает
  // сцену, и там живёт статичный one-shot. Внутри порога режим пин/статика
  // доопределяет контроллер по фактическим высотам и компактам сцены.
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

  // На широком экране стол пинится: карточки прилетают по одной и ложатся
  // внахлёст, как брошенные на стол. Низкий вьюпорт не выключает пин — сцена
  // вписывается тем же `--scene-fit`, что «поток» и «правило трёх», а её
  // деградация — подписи осей (evalShowcaseTier). Если и с голыми осями стол
  // не дотягивает до пола 0.8, контроллер переключает его на компактный fade.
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

  // Тело пина стола — создаётся и убивается контроллером, как в остальных сценах.
  function mountShowcasePin(onSceneRefresh: () => void): void {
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
  }

  // Компактор и ниже, а также широкий, но короткий экран: абсолютные точки
  // покоя в кадр не влезают, сетка распрямляется, и каждая карточка долетает
  // до своей строки сама, без пина.
  matchMediaController.add('(max-width: 1100px)', registerShowcaseCompact)
  matchMediaController.add('(min-width: 1101px) and (max-height: 519px)', registerShowcaseCompact)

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
    <!-- data-no-drag-scroll: лендинг ходит только колесом, трекпадом и полосой.
         Глобальный drag-scroll из plugins/drag-scroll.client.ts здесь мешает:
         зажатая ЛКМ тянула страницу вразрез с пинами ScrollTrigger. -->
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
            <!-- Подсветка пятой секции — та же волна, что стелется по нижнему
                 краю hero (composables/useHeroGlow.ts), только окрашенная тремя
                 акцентами и дышащая медленнее. Холст прозрачный: секция не
                 перекрашивает фон, а кладёт на него свет. -->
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

                <span class="agent" data-handoff-reveal>
                  <span class="agent__dot" aria-hidden="true"></span>
                  <span class="agent__elbow" aria-hidden="true"></span>
                  <span class="agent__text">ИИ-агент</span>
                </span>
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

  // Единый вертикальный ритм контентных секций: один общий паддинг секций и
  // один внутренний шаг сетки. Мобильные переопределения — только там, где
  // они действительно нужны (запас под фиксированную шапку, более высокий
  // hero), и тоже через эти переменные, а не локальными значениями.
  --section-pad-block: clamp(var(--space-10), 8vw, var(--space-16));
  --section-gap: var(--space-5);

  position: relative;
  min-block-size: 100vh;
  // Шапка вынесена из потока (position: fixed): возвращаем ей место сверху,
  // иначе hero и пины стартуют под стеклом. Высота равна строке шапки.
  padding-block-start: var(--space-14);
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: var(--font-sans);

  @media (min-width: 768px) {
    padding-block-start: var(--space-16);
  }

  // Картинка под курсором запускает нативное перетаскивание изображения, а браузер
  // сопровождает его автопрокруткой окна. На лендинге кадры не таскают.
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

// Единый рецепт секционных h2: ось посередине экрана, полная ширина шелла без
// искусственных потолков и балансировки. Висит на каждом из заголовков рядом с
// BEM-классом секции, поэтому локальные правила секций типографику больше не
// дублируют. justify-self: stretch перетягивает центровку родителя, а
// text-align: center ставит строку на ось — тот же приём, что у hero
// (.hero__inner), поэтому хиро и секции читаются одним заголовочным ритмом.
.section-title {
  margin: 0;
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--heading-display);
  font-weight: var(--weight-bold);
  letter-spacing: normal;
  line-height: var(--heading-display-leading);
  text-align: center;
  text-transform: uppercase;
  justify-self: stretch;
}

// ── Свечение секций ───────────────────────────────────────────────────────────
// Геометрия одна и та же, что у hero: полоса света прижата к нижнему краю
// секции и гаснет в следующий блок, шва нет. Носитель у неё пока один —
// #handoff: живой WebGL-холст с той же волной, что в hero. Остальным секциям
// свечение не назначалось, и без явного запроса владельца здесь не появляется.
.section-glow {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: min(720px, 100%);
  // Под контентом и под точечными сетками сцен (::before рейла/доски/стола):
  // секция изолирует stacking-контекст, поэтому −1 не уходит за фон страницы.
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
  // fixed, а не sticky: на sticky backdrop-filter не захватывает содержимое
  // страницы и шапка остаётся пустым фоном. Место в потоке компенсирует
  // padding-block-start у .landing.
  position: fixed;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: var(--z-sticky);
  border-block-end: 1px solid transparent;
  // Стеклянная шапка: фон просвечивает, на скролле плотнеет.
  // --glass-filter содержит blur + saturate: без насыщения размытие плоского
  // тёмного фона не видно глазу, saturate делает стекло читаемым.
  // --nav-glass-filter — локальная ручка темы: светлая тема оставляет фильтр
  // как есть, тёмная добавляет brightness (блок ниже).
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
    // 85% — плотность светлой темы: шапка держит читаемость бренда и кнопок
    // на любом кадре под ней. Смена плотности идёт за --duration-fast: на
    // скролле стекло должно «схлопываться» сразу, а не тянуться.
    background: color-mix(in srgb, var(--color-bg) 85%, transparent);
    box-shadow: var(--shadow-sm);
  }
}

// Тёмная тема — это :root без .light-theme (assets/styles/tokens/_colors.scss:54).
// Затемняем сам backdrop, а не заливку: brightness(0.72) гасит светлые ячейки
// витрины. Плотность та же — 85%: заливка и так почти непрозрачна, а
// brightness остаётся страховкой от светлого кадра под шапкой.
// Scope-атрибут Vue вешает на последний составной селектор (.nav), поэтому
// html:not(.light-theme) остаётся глобальным префиксом без :global().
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
  // Плашка 26px по высоте — ниже минимума нажатия; вытягиваем блок ссылки до
  // 44px, строка шапки (64px) от этого не меняется.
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

// Кнопки шапки — одной высоты; ширина по тексту: лейбл «Попробовать демо»
// в фиксированную inline-size не влезал.
// min-block-size = touch-target: примитив даёт 40px (--control-height-md), а
// цель нажатия в шапке обязана быть 44px и на десктопе.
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
  @include nest-shell(var(--radius-lg), var(--space-4));
  // Панель прижата к шапке: щель между ними показывала контент страницы.
  position: absolute;
  inset-inline: 0;
  inset-block-start: 100%;
  margin-inline: auto;
  border: var(--ui-border);
  border-block-start: none;
  border-start-start-radius: 0;
  border-start-end-radius: 0;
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

// Тёмная тема: синяя волна hero просвечивает прямо под лидом, и secondary
// #888 на ней даёт 2.4:1. Поднимаем лид до primary: на самом светлом кадре
// волны под его строками это 4.8:1, светлую тему не трогаем — там secondary
// и так читается.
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

// Второй CTA — тихая пара первому: та же secondary-роль, но на собственной
// поверхности. На волне hero прозрачная кнопка давала тексту 1.8:1; плотная
// surface-1 возвращает 4.7:1 в тёмной теме и 8.9:1 в светлой. Высоту не
// меняем: меняется только заливка.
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
  // Явный трек: процентная ширина .shell внутри auto-трека считается от max-content и ужимается.
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  min-block-size: 100svh;
  padding-block-start: var(--section-pad-block);
  // Резерв под баннер согласия: пиксели пишет fitScene живым замером панели.
  // Inner центрируется между паддингами, поэтому нижний край пинаемой сцены
  // остаётся строго выше верхней кромки баннера — пересечение нулевое.
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.flow__inner {
  display: grid;
  justify-items: center;
  // Шаг перед заголовком и до рейла — общий ритм секций (--section-gap):
  // локальная ступенька сверху удалена по решению владельца.
  gap: var(--section-gap);
  // Сжатие под низкий вьюпорт: коэффициент ставит fitScene, по умолчанию 1.
  zoom: var(--scene-fit, 1);
}

// Компактная ступень под низкий вьюпорт: класс `is-fit-compact` навешивает
// evalCompactTier, он убирает из раскладки подпись блока описания узла. Тексты
// не трогаются — они остаются в DOM как стояли, после смены видимости
// пересчитываются только высота и коэффициент.
.flow__inner.is-fit-compact .fnode__detail-label {
  display: none;
}

// Заголовок стоит над веером связей по общему рецепту секционных h2
// (.section-title): строка на оси экрана, полная ширина. Дуги рельса
// центрирует justify-items: center самой сетки — ось дуги от заголовка не
// зависит и совпадает с его осью.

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
  // 12px — минимум, при котором расширенная зона шеврона (44×44) касается
  // заголовка, но не перекрывает его: псевдоэлемент выходит на 12px влево.
  // При сжатии сцены зумом зазор делится на тот же множитель, чтобы в
  // экранных пикселях осталось 12px (порог 11.5 из e2e-теста шевронов).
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
  // Когда сцена сжата zoom'ом (--scene-fit < 1), ширина зоны делится на тот же
  // множитель плюс запас --space-1·(1 − fit): в экранных пикселях она остаётся
  // >= 44 px (WCAG-зона касания из e2e), а при fit = 1 формула сворачивается
  // ровно в базовые 44px без изменения невозможной раскладки.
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
  // Порт декоративный (aria-hidden): не перехватывает клики у кромки карточки
  // и не срезает правый край расширенной зоны шеврона.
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
  padding-block-start: var(--section-pad-block);
  // Резерв под баннер — тот же приём, что в «потоке» (см. .flow).
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.rule__inner {
  // Одна ширина и у доски, и у подписи под ней: подпись идёт поперёк панели,
  // а не висит узкой колонкой.
  --rule-board-width: 1040px;
  display: grid;
  justify-items: center;
  gap: var(--section-gap);
  // Как в «потоке»: сжатие под низкий вьюпорт из `--scene-fit` (fitScene).
  zoom: var(--scene-fit, 1);
}

// Компактные ступени доски: первая снимает подсказки колонок и теги задач —
// то, чем жертвуют ради читаемости карточек в первую очередь; вторая — только
// если после первой всё ещё не хватает до пола 0.8 — бейджи горизонтов.
// Тексты остаются в DOM нетронутыми, меняется лишь видимость узлов.
.rule__inner.is-fit-compact {
  .rule-col__hint,
  .rule-tag {
    display: none;
  }
}

.rule__inner.is-fit-compact-2 .rule-card__badge {
  display: none;
}

// Заголовок — по общему рецепту .section-title: на оси экрана, полная ширина;
// доску и подпись под ней по-прежнему центрирует justify-items: center сетки
// секции, так что ось заголовка и ось доски общие.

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
  // Подсказка идёт под кнопкой на всю ширину головы: колонка 1 уже на ширину
  // «+», и «3 из 3 активных» обрезалось многоточием.
  grid-column: 1 / -1;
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
// теги, кнопки. По умолчанию она видима: без JS, при reduced-motion и в
// fallback-ветке сцена показывает конечное состояние «задача уже в архиве».
// В пин-ветке её ведёт fromTo таймлайна 0.5–0.62, а подпись переключается
// на 0.58 — в этот момент стартует карточка полки.
.rule-card--archived {
  opacity: 1;
}

// Та же задача в слоте дня гаснет, когда счётчик архива становится 1: состояние
// задаёт подпись, а не отдельный твид. В пин-ветке инлайн-opacity GSAP важнее
// класса, поэтому кадр остаётся плавным; в статике и fallback карточка скрыта
// сразу, и дубля «Созвон по API» в двух местах нет.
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
  padding-block-start: var(--section-pad-block);
  // Резерв под баннер — тот же приём, что в «потоке» (см. .flow).
  padding-block-end: calc(var(--section-pad-block) + var(--scene-bottom-reserve, 0px));
}

.showcase__inner {
  // Дети растянуты по шеллу: интро занимает всю ширину, заголовок в нём
  // ставит строку на ось (.section-title), а лид остаётся от левого края.
  // Стол карточек сам возвращает себе центр через margin-inline: auto.
  display: grid;
  gap: var(--section-gap);
  // Тот же приём, что у «потока» и «правила»: низкий вьюпорт вписывается
  // коэффициентом `--scene-fit`, а не выключением пина.
  zoom: var(--scene-fit, 1);
}

// Деградация подписей осей стола: sparse-ступень (нужный коэффициент < 0.9) оставляет
// каждую вторую подпись через visibility — ряд не перестраивается; bare-ступень
// (< 0.8) гасит метки оси Y и снимает весь ряд оси X, поэтому пересчёт высоты
// видит освобождённое место, а сетка графика остаётся. Размеры шрифтов не трогаем.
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

// Шапка секции — общий рецепт .section-title: строка на оси экрана, полная
// ширина. Описания под заголовками сняты по решению владельца — остаётся
// поясняющая роль у самого стола карточек.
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
    // Подпись в шапке карточки — смысловая, а не служебная: secondary
    // держит её читаемой, но ниже заголовка карточки.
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
    // «Стол» раскладывается в колонки и секция вытягивается в рост контента —
    // вертикаль щедрая, но по-прежнему из общего ритма: переменная получает
    // верхнюю привязку, а не секция локальный паддинг.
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
  // без него заголовок уезжает под неё. Прибавка снимается от общего ритма,
  // локального паддинга секции нет.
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

  // Пальцем в кнопку: на телефоне главные CTA и кнопки меню берут высоту
  // крупного контрола (56px), как донатные. 44px — минимум touch-target,
  // для главного действия его мало.
  .hero__cta {
    block-size: var(--control-height-lg);
  }

  .nav__panel-actions > .app-button {
    min-block-size: var(--control-height-lg);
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
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
    padding-block: var(--space-4);
    min-block-size: var(--space-14);
  }

  // Копирайт встаёт под ссылки по левой кромке шелла, а не прижимается вправо.
  .footer__copy {
    margin-inline-start: 0;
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
    padding-block: calc(var(--section-pad-block) + var(--space-2)) var(--space-8);
  }

  .flow__rail {
    flex-direction: column;
    gap: var(--space-12);
    padding-block: 0;
  }

  .flow__stages {
    // Колонка тянется на всю ширину рейла: иначе auto-ширина считается от
    // карточек, `min(280px, 100%)` получает 148px и этапы сжимаются.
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

  // Вертикальный ритм сцены на 390×844 укладывается в 840 px: верхнее поле
  // освобождает место под липкую шапку, нижнее — под жест возврата, а
  // `min-block-size` на 4 px ниже вьюпорта не даёт подписи лечь на его край.
  // Ниже 840 px вьюпорта ветка всё равно уходит в fallback.
  .rule {
    min-block-size: calc(100svh - var(--space-1));
    padding-block: calc(var(--section-pad-block) + var(--space-6)) var(--space-6);
  }

  // Правило трёх на мобильном: карточка живой колонки сжимается до
  // «название + кнопки», теги уходят — слоты и счётчик читаются и без них.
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

// ── Секция «общая доска»: четыре карточки, три связи, три гостя ───────────────
// Свечения-подложки (`.section-glow`) здесь нет намеренно: третий живой WebGL-
// контекст на страницу запрещён (см. комментарий у начала секций и :697).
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
  padding-block: var(--section-pad-block);
  // Пятно света остаётся внутри секции: уходит под её контент и не задевает соседей.
  isolation: isolate;
  overflow: hidden;
}

// Подсветка пятой секции живёт в общем классе `.section-glow` (см. начало
// стилей): та же волна, что лежит по нижнему краю hero, только окрашенная
// тремя акцентами — здесь в общей обёртке стоит живой canvas, а средние
// секции получают его CSS-приближение.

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
  // Без центрирующей воли: шапка секции и так на всю ширину шелла, а рамки и
  // выноску в центре держат их собственные margin-inline: auto.
  display: grid;
  gap: var(--section-gap);
}

// Шапка пятой секции — одна колонка на всю ширину шелла: в ней только
// заголовок по общему рецепту .section-title. Описания под заголовками сняты
// по решению владельца, поэтому локальное правило заголовка секции не нужен.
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
  // Ширину задаёт колонка, а не содержимое: с auto шириной рамка сжималась до
  // max-content, а `.device` с `inline-size: 100%` получал циклический процент
  // и до загрузки lazy-картинок оставался 0×0. max-inline-size ограничивает
  // рамку сверху, justify-self ставит ужатую рамку по центру колонки.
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

</style>
