<template>
  <div ref="boardRef" class="collab-board" role="img" aria-label="Общая доска: три гостя двигают карточки целей и ставят отметку о сделанном">
    <!-- Соединительные линии между узлами — тот же пунктир, что у ребра на доске
         (`.flow__track`, pages/onboarding.vue:2513). Лежат под карточками. -->
    <svg class="collab-board__svg" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <path class="collab-board__wire" data-wire="a-b" d="" />
      <path class="collab-board__wire" data-wire="b-c" d="" />
      <path class="collab-board__wire" data-wire="c-d" d="" />
    </svg>

    <GlassCard
      v-for="node in nodes"
      :key="node.key"
      variant="frosted"
      class="collab-board__node"
      :class="`collab-board__node--${node.key}`"
      :data-node="node.key"
    >
      <span class="collab-board__avatar" aria-hidden="true" />
      <span class="collab-board__line collab-board__line--w60" aria-hidden="true" />
      <span class="collab-board__line collab-board__line--w85" aria-hidden="true" />
      <span class="collab-board__line collab-board__line--w40" aria-hidden="true" />
      <span v-if="node.key === 'c'" class="collab-board__badge-wrap" aria-hidden="true">
        <span class="collab-board__ring" data-collab-ring />
        <span class="collab-board__badge" data-collab-badge>
          <PhCheck :size="14" />
        </span>
      </span>
    </GlassCard>

    <!-- Курсоры-участники: приёмы скопированы с живого слоя присутствия доски
         (components/branch/BoardPresenceLayer.vue:3-12 и :213-261), цвета — из
         FALLBACK_COLORS там же (строка 21), чтобы «гости» на лендинге выглядели
         теми же, кто бывает на реальной доске. -->
    <div
      v-for="person in participants"
      :key="person.name"
      class="collab-board__cursor"
      :class="`collab-board__cursor--${person.key}`"
      :style="{ '--presence-color': person.color }"
      aria-hidden="true"
    >
      <span class="collab-board__cursor-pointer">
        <svg viewBox="0 0 32 38" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M5.6 4.8C4.35 3.95 2.8 5 3.1 6.45L7.65 31.9C7.95 33.55 10.1 33.9 10.95 32.45L16.95 23.2C17.55 22.3 18.5 21.8 19.6 21.75L27.65 21.6C29.35 21.55 29.9 19.35 28.5 18.4L5.6 4.8Z"
          />
        </svg>
      </span>
      <span class="collab-board__cursor-label">{{ person.name }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// Цвета взяты из FALLBACK_COLORS слоя присутствия (components/branch/
// BoardPresenceLayer.vue:21) — индексы 1, 2 и 3 той же палитры.
const participants = [
  { key: 'anya', name: 'Аня', color: '#22c55e' },
  { key: 'maks', name: 'Макс', color: '#3b82f6' },
  { key: 'dima', name: 'Дима', color: '#f59e0b' },
]

const nodes = [
  { key: 'a' },
  { key: 'b' },
  { key: 'c' },
  { key: 'd' },
] as const

const boardRef = ref<HTMLElement | null>(null)

// Дуга повторяет геометрию ребра Vue Flow (тот же приём, что `flowArc` в
// pages/onboarding.vue:264): опорные точки на середине пути на линии порта.
function arcWire(
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
): string {
  const ax = from.x + from.w / 2
  const ay = from.y + from.h / 2
  const bx = to.x + to.w / 2
  const by = to.y + to.h / 2
  if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
    const right = bx >= ax
    const p1 = { x: right ? from.x + from.w : from.x, y: ay }
    const p2 = { x: right ? to.x : to.x + to.w, y: by }
    const mid = p1.x + (p2.x - p1.x) / 2
    return `M ${p1.x},${p1.y} C ${mid},${p1.y} ${mid},${p2.y} ${p2.x},${p2.y}`
  }
  const down = by >= ay
  const p1 = { x: ax, y: down ? from.y + from.h : from.y }
  const p2 = { x: bx, y: down ? to.y : to.y + to.h }
  const mid = p1.y + (p2.y - p1.y) / 2
  return `M ${p1.x},${p1.y} C ${p1.x},${mid} ${p2.x},${mid} ${p2.x},${p2.y}`
}

let scene: { cleanup: () => void; register: () => void } | null = null
let registerScheduled = false

onMounted(() => {
  scene = initScene(boardRef.value)
  scheduleRegister()
})

// Хореография регистрируется ПОСЛЕ готовности приложения: ScrollTrigger сцены
// должен считаться уже с pin-spacing `#showcase` в документе — триггер,
// созданный раньше, ловил смещение ~−1770 px (тот же класс BLOCKER, что
// описан в pages/onboarding.vue:99-105 для хвостовых reveal).
//
// Штатный `onNuxtReady` для этого не годился: он ставит колбэк на
// `requestIdleCallback` после `app:suspense:resolve`, а на планшетных
// вьюпортах (768×1000, 900×1000 — fallback-ветки без пинов) поток
// не «простаивает» ни одного кадра: резолв suspense приходит, idle —
// никогда, и сцена оставалась без триггера (замерзание 14/14 сессий QA).
// Здесь детерминированная схема: резолв root-Suspense (при клиентской
// навигации — сразу), затем два кадра rAF — за них первый refresh
// ScrollTrigger уже вставляет pin-spacer'ы, а регистрация всё ещё идёт
// ПОСЛЕ onMounted страницы, т.е. по финальной геометрии. Подстраховка —
// событие `load` (после шрифтов и картинок); `register` идемпотентен.
function scheduleRegister(): void {
  if (registerScheduled) return
  registerScheduled = true
  const afterReady = () => {
    requestAnimationFrame(() => requestAnimationFrame(() => scene?.register()))
  }
  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', afterReady)
  else afterReady()
  if (document.readyState !== 'complete') {
    window.addEventListener('load', () => scene?.register(), { once: true })
  }
}

onBeforeUnmount(() => {
  scene?.cleanup()
  scene = null
})

function initScene(board: HTMLElement | null): { cleanup: () => void; register: () => void } | null {
  if (!board) return null

  const svg = board.querySelector<SVGSVGElement>('.collab-board__svg')
  const paths = svg
    ? [...svg.querySelectorAll<SVGPathElement>('.collab-board__wire')]
    : []
  const nodeEls = new Map<string, HTMLElement>()
  board.querySelectorAll<HTMLElement>('[data-node]').forEach((el) => {
    nodeEls.set(el.dataset.node as string, el)
  })
  const cursorEls = new Map<string, HTMLElement>()
  board
    .querySelectorAll<HTMLElement>('.collab-board__cursor')
    .forEach((el, index) => cursorEls.set(participants[index].key, el))
  const badge = board.querySelector<HTMLElement>('[data-collab-badge]')
  const ring = board.querySelector<HTMLElement>('[data-collab-ring]')

  // Пересчёт линий по видимой геометрии узлов: transform-сдвиги карточек
  // попадают в getBoundingClientRect, поэтому wire едет за узлом (механика
  // `layoutFlowWire()` из pages/onboarding.vue:281, здесь — через rect, потому
  // что узлы двигаются твидами, а не стартовыми `from`). Скрытый на мобильном
  // узел даёт нулевой rect и сам выпадает из расчёта.
  const rectOf = (el: HTMLElement) => {
    const base = board.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }
  }
  const layoutWires = () => {
    if (!svg || !paths.length) return
    const w = board.clientWidth
    const h = board.clientHeight
    if (!w || !h) return
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    const chain: Array<[string, string, SVGPathElement]> = [
      ['a', 'b', paths[0] as SVGPathElement],
      ['b', 'c', paths[1] as SVGPathElement],
      ['c', 'd', paths[2] as SVGPathElement],
    ]
    for (const [fromKey, toKey, path] of chain) {
      const from = nodeEls.get(fromKey)
      const to = nodeEls.get(toKey)
      if (!from || !to || from.offsetParent === null || to.offsetParent === null) {
        path.setAttribute('d', '')
        continue
      }
      path.setAttribute('d', arcWire(rectOf(from), rectOf(to)))
    }
  }

  layoutWires()
  window.addEventListener('resize', layoutWires)

  // Пререндер и reduce: сцена остаётся в покойной позе, бейдж виден статично.
  // Таймлайн не регистрируется вовсе (тот же флаг, что в pages/onboarding.vue:75).
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const nodeB = nodeEls.get('b')
  const nodeD = nodeEls.get('d')
  const anya = cursorEls.get('anya')
  const maks = cursorEls.get('maks')
  const dima = cursorEls.get('dima')
  const ready = !!nodeB && !!badge && !!ring && !!anya && !!maks && !!dima

  // Стартовые «невидимки» только на клиенте: в SSR-HTML все элементы
  // покоятся видимыми, скрытие делает gsap.set (ветка no-preference).
  if (!prefersReduced && ready) {
    const gsap = useGSAP()
    gsap.set(badge, { opacity: 0, scale: 0.6 })
    gsap.set(ring, { opacity: 0, scale: 0.6 })
    gsap.set([maks, dima], { opacity: 0 })
  }

  let revertAnim: (() => void) | null = null
  let registered = false
  const cleanup = () => {
    window.removeEventListener('resize', layoutWires)
    revertAnim?.()
  }
  if (prefersReduced || !ready) return { cleanup, register: () => {} }

  // Идемпотентность: `register` могут позвать и резолв suspense, и
  // подстраховочный `load` — таймлайн и триггер должны быть ровно одни.
  const register = () => {
    if (registered) return
    registered = true
    if (!nodeB || !badge || !ring || !anya || !maks || !dima) return
    const gsap = useGSAP()
    gsap.registerPlugin(ScrollTrigger)
    const matchMedia = gsap.matchMedia()
    let sceneSt: InstanceType<typeof ScrollTrigger> | null = null

    // Позиции покоя заданы CSS-процентами; твиды считают только дельты
    // transform-смещений в пикселях от фактических layout-координат, поэтому
    // значения переживаются на resize (`invalidateOnRefresh: true`, приём
    // pages/onboarding.vue:784).
    // После смены вьюпорта общий refresh страницы (со своими якорями скролла)
    // оставляет этому триггеру устаревшие start/end — сцена замирала в паузе
    // посреди вьюпорта. Таймаут после штатного refresh пересчитывает только её.
    const onResizeRefresh = () => {
      window.setTimeout(() => {
        sceneSt?.refresh()
      }, 250)
    }
    window.addEventListener('resize', onResizeRefresh)
    matchMedia.add(
      '(prefers-reduced-motion: no-preference)',
      () => {
        // (элементы проверены в `ready` выше)

      const dragBx = () =>
        Math.min(84, board.clientWidth - (nodeB.offsetLeft + nodeB.offsetWidth) - 16)
      const dragBy = () =>
        Math.min(56, board.clientHeight - (nodeB.offsetTop + nodeB.offsetHeight) - 12)
      // «Подтолкнуть на 40–60 px»: вектор (−36, +18) — 40.2 px, к центру сцены,
      // чтобы узел у правого края не выехал за границы (проверка e2e по scrollWidth).
      const nudge = { dx: -36, dy: 18 }
      const dimaNode = () => (nodeD && nodeD.offsetParent !== null ? nodeD : nodeEls.get('c'))

      const glow = { v: 0 }
      const setGlow = () => nodeB.style.setProperty('--collab-glow', String(glow.v))

      const tl = gsap.timeline({
        repeat: -1,
        repeatDelay: 1.5,
        defaults: { ease: 'power2.inOut' },
        onUpdate: layoutWires,
        scrollTrigger: {
          trigger: board,
          start: 'top 85%',
          end: 'bottom 15%',
          toggleActions: 'play pause resume pause',
          invalidateOnRefresh: true,
          onRefresh: layoutWires,
        },
      })
      sceneSt = tl.scrollTrigger ?? null

      const breath = [nodeEls.get('a'), nodeEls.get('b'), nodeEls.get('c'), nodeEls.get('d')]
      breath.forEach((el, index) => {
        if (!el) return
        tl.to(el, { y: '+=3', duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: 1 }, index * 0.15)
      })

      // 1.5–2.8: Аня летит к узлу B с замедлением.
      const anyX = () => nodeB.offsetLeft + nodeB.offsetWidth * 0.45 - anya.offsetLeft
      const anyY = () => nodeB.offsetTop + nodeB.offsetHeight * 0.4 - anya.offsetTop
      tl.to(anya, { x: anyX, y: anyY, duration: 1.3 }, 1.5)

      // 2.8–5.2: Аня тянет узел B вправо-вниз; линии пересчитывает onUpdate.
      tl.to(glow, { v: 1, duration: 0.4, onUpdate: setGlow }, 2.8)
      tl.to(nodeB, { x: dragBx, y: dragBy, duration: 2.4, ease: 'back.out(1.7)' }, 2.8)
      tl.to(
        anya,
        { x: () => anyX() + dragBx(), y: () => anyY() + dragBy(), duration: 2.4, ease: 'back.out(1.7)' },
        2.8,
      )
      // 5.2–5.9: пауза после броска.

      // 5.9–7.2: Макс прилетает справа (старт в пределах сцены) и «кликает» узел C.
      const nodeC = nodeEls.get('c')
      if (!nodeC) return
      tl.to(maks, { opacity: 1, duration: 0.6 }, 5.9)
      tl.to(
        maks,
        {
          x: () => nodeC.offsetLeft + nodeC.offsetWidth * 0.95 - maks.offsetLeft,
          y: () => nodeC.offsetTop + nodeC.offsetHeight * 0.5 - maks.offsetTop,
          duration: 1.0,
        },
        5.9,
      )
      tl.to(maks, { scale: 0.85, duration: 0.15 }, 6.95)
      tl.to(maks, { scale: 1, duration: 0.15 }, 7.1)

      // 7.2–8.4: бейдж на узле C + вспышка кольца. Отдельно opacity (без
      // overshoot, иначе back.out выводит alpha за 1) и scale (`back.out`).
      tl.fromTo(badge, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 7.2)
      tl.fromTo(badge, { scale: 0.6 }, { scale: 1, duration: 0.5, ease: 'back.out(2)' }, 7.2)
      tl.fromTo(ring, { opacity: 1, scale: 0.6 }, { opacity: 0, scale: 1.4, duration: 1.2 }, 7.2)

      // 8.4–9.2: Дима заходит снизу.
      tl.to(dima, { opacity: 1, duration: 0.6 }, 8.4)
      tl.to(
        dima,
        {
          x: () => dimaNode()!.offsetLeft + dimaNode()!.offsetWidth * 0.2 - dima.offsetLeft,
          y: () => dimaNode()!.offsetTop - dima.offsetTop,
          duration: 0.8,
        },
        8.4,
      )

      // 9.2–11.0: Дима подталкивает крайний узел (на мобильном — узел C:
      // скрытый D выпадает из хореографии так же, как из расчёта линий).
      const nudgeEl = dimaNode()
      // dy клампится по нижней границе board по реальной геометрии узла
      // (тот же идиом, что dragBy выше: запас 12 px снизу). На десктопе
      // узел D стоит на 56% — clamp молчит, твид даёт прежние +18 px.
      const nudgeDy = () =>
        !nudgeEl
          ? nudge.dy
          : Math.min(
              nudge.dy,
              board.clientHeight - (nudgeEl.offsetTop + nudgeEl.offsetHeight) - 12,
            )
      tl.to(
        dima,
        { x: () => dimaNode()!.offsetLeft + dimaNode()!.offsetWidth * 0.2 + nudge.dx - dima.offsetLeft, y: () => dimaNode()!.offsetTop + nudgeDy() - dima.offsetTop, duration: 1.8 },
        9.2,
      )
      if (nudgeEl) {
        tl.to(nudgeEl, { x: nudge.dx, y: nudgeDy, duration: 1.8 }, 9.2)
      }

      // 11.0–12.2: сбор — три курсора к центру вразнобой на 0.15 и синхронные кивки.
      const center = { x: () => board.clientWidth / 2, y: () => board.clientHeight / 2 }
      ;[anya, maks, dima].forEach((cursor, index) => {
        tl.to(
          cursor,
          { x: () => center.x() - cursor.offsetLeft, y: () => center.y() - cursor.offsetTop, duration: 0.7, ease: 'power1.out' },
          11.0 + index * 0.15,
        )
        tl.to(cursor, { y: '+=4', duration: 0.2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 11.75)
      })

      // 12.2–14.0: возврат — кадр 0 равен конечному кадру, цикл бесшовный.
      tl.to(nodeB, { x: 0, y: 0, duration: 1.4 }, 12.3)
      if (nudgeEl && nudgeEl !== nodeB) tl.to(nudgeEl, { x: 0, y: 0, duration: 1.2 }, 12.3)
      tl.to(glow, { v: 0, duration: 0.9, onUpdate: setGlow }, 12.4)
      tl.to(badge, { opacity: 0, duration: 0.6 }, 12.4)
      ;[anya, maks, dima].forEach((cursor) => {
        tl.to(cursor, { x: 0, y: 0, scale: 1, duration: 1.4 }, 12.3)
      })
      tl.to([maks, dima], { opacity: 0, duration: 0.8 }, 12.9)

      return () => {
        sceneSt = null
      }
    },
    )

    revertAnim = () => {
      window.removeEventListener('resize', onResizeRefresh)
      sceneSt = null
      matchMedia.revert()
    }
  }

  return { cleanup, register }
}
</script>

<style scoped lang="scss">
.collab-board {
  position: relative;
  inline-size: 100%;
  min-block-size: clamp(360px, 52svh, 520px);

  // Точечная сетка стола — тот же рецепт, что у `.showcase__table::before`
  // (pages/onboarding.vue:3276).
  &::before {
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

  @media (max-width: 767px) {
    min-block-size: 320px;
  }
}

.collab-board__svg {
  position: absolute;
  inset: 0;
  z-index: 0;
  inline-size: 100%;
  block-size: 100%;
  overflow: visible;
  pointer-events: none;
}

// Стиль линии — копия `.flow__track` (pages/onboarding.vue:2513).
.collab-board__wire {
  fill: none;
  stroke: var(--color-border);
  stroke-width: 1.35;
  stroke-dasharray: 4 7;
  stroke-linecap: round;
}

.collab-board__node {
  position: absolute;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  inline-size: clamp(140px, 18vw, 220px);
  will-change: transform;

  // Подсветка узла под курсором: оверлей, чью opacity ведёт GSAP через
  // `--collab-glow` (анимируются только transform/opacity, без transition).
  &::after {
    content: '';
    position: absolute;
    inset: calc(-1 * var(--space-4));
    z-index: -1;
    border-radius: var(--radius-lg);
    background: radial-gradient(
      ellipse 70% 70% at 50% 50%,
      color-mix(in srgb, var(--color-accent) 22%, transparent),
      transparent 75%
    );
    opacity: var(--collab-glow, 0);
    pointer-events: none;
  }

  &--a {
    left: 6%;
    top: 12%;
  }

  &--b {
    left: 30%;
    top: 52%;
  }

  &--c {
    left: 57%;
    top: 10%;
  }

  &--d {
    left: 78%;
    top: 56%;
  }

  @media (max-width: 767px) {
    &--a {
      left: 4%;
      top: 6%;
    }

    &--b {
      left: 28%;
      top: 40%;
    }

    &--c {
      left: 54%;
      top: 72%;
    }

    // На мобильном три узла: четвёртый скрыт и выпадает из линий и хореографии.
    &--d {
      display: none;
    }
  }
}

// Узел-«аватар» и полосы-заглушки вместо читаемого текста.
.collab-board__avatar {
  inline-size: var(--space-3);
  block-size: var(--space-3);
  border-radius: var(--radius-full);
  background: var(--color-border);
}

.collab-board__line {
  block-size: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--color-surface-3);

  &--w60 {
    inline-size: 60%;
  }

  &--w85 {
    inline-size: 85%;
  }

  &--w40 {
    inline-size: 40%;
  }
}

.collab-board__badge-wrap {
  position: absolute;
  top: calc(-1 * var(--space-3));
  right: calc(-1 * var(--space-3));
  display: grid;
  pointer-events: none;

  .collab-board__badge,
  .collab-board__ring {
    grid-area: 1 / 1 / 2 / 2;
  }
}

.collab-board__badge {
  display: grid;
  place-items: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-success) 78%, var(--color-surface-1));
  color: var(--color-bg);
  will-change: transform;
}

.collab-board__ring {
  inline-size: var(--space-7);
  block-size: var(--space-7);
  border: 1px solid color-mix(in srgb, var(--color-success) 70%, transparent);
  border-radius: var(--radius-full);
  will-change: transform;
}

// Курсоры — осознанная копия приёма `.presence-cursor`
// (components/branch/BoardPresenceLayer.vue:213-261): та же геометрия
// указателя, тень под ним и пилюля имени на 88% цвета участника.
.collab-board__cursor {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  will-change: transform;
  filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.2));

  &--anya {
    left: 19%;
    top: 30%;
  }

  &--maks {
    left: 74%;
    top: 22%;
  }

  &--dima {
    left: 42%;
    top: 82%;
  }
}

.collab-board__cursor-pointer {
  display: block;
  width: 15px;
  height: 18px;

  svg {
    display: block;
    width: 100%;
    height: 100%;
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

.collab-board__cursor-label {
  max-width: 120px;
  margin-left: var(--space-2);
  padding: var(--space-1) var(--space-2);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--presence-color, var(--color-accent)) 88%, #000);
  // Белый, а не --color-bg: фон пилюли — акцент участника, а --color-bg в тёмной теме тёмный
  // (то же решение, что у слоя присутствия).
  color: rgb(255, 255, 255);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
