<template>
  <nav
    v-if="launchReady"
    ref="navEl"
    class="nav-island"
    :class="{ 'is-mobile': isMobile, 'is-hidden': isMobile && uiStore.mobileMenuHidden }"
    aria-label="Основная навигация"
    @click.capture="restoreHiddenMenu"
  >
    <div class="nav-track">
      <button
        v-for="item in navItems"
        :key="item.id"
        type="button"
        class="nav-item"
        :class="{ active: uiStore.activeNav === item.id }"
        :aria-label="item.label"
        :data-tooltip="isMobile ? undefined : item.label"
        data-tooltip-position="right"
        :aria-current="uiStore.activeNav === item.id ? 'page' : undefined"
        :data-tour="`nav-${item.id}`"
        @click="handleNavClick(item.id)"
      >
        <span class="icon-shell">
          <component :is="item.icon" :size="isMobile ? 22 : 20" />
        </span>
      </button>
    </div>
  </nav>
</template>

<script setup lang="ts">
import {
  BarChart2,
  CheckSquare,
  LayoutGrid,
  RadioTower,
  Settings,
  Timer,
} from 'lucide-vue-next'
import type { NavSection } from '~/stores/ui.store'

const uiStore = useUIStore()
const guidedTour = useGuidedTourStore()
const route = useRoute()
const router = useRouter()
const { launchReady } = useLaunchGate()

const isMobile = ref(import.meta.client ? window.innerWidth < 768 : true)
const navEl = ref<HTMLElement | null>(null)
let navWheelBound = false

function onNavWheel(event: WheelEvent) {
  const el = navEl.value
  if (!el || isMobile.value) return
  if (el.scrollHeight <= el.clientHeight + 1) return
  
  el.scrollTop += event.deltaY
  event.preventDefault()
}

function bindNavWheel() {
  if (!import.meta.client || navWheelBound) return
  const el = navEl.value
  if (!el) return
  el.addEventListener('wheel', onNavWheel, { passive: false })
  navWheelBound = true
}

function unbindNavWheel() {
  if (!navWheelBound || !navEl.value) return
  navEl.value.removeEventListener('wheel', onNavWheel)
  navWheelBound = false
}
const navItems = computed(() => [
  { id: 'board' as const, label: 'Доска', icon: LayoutGrid },
  { id: 'tasks' as const, label: 'Задачи', icon: CheckSquare },
  { id: 'shop' as const, label: 'Фокус', icon: Timer },
  { id: 'friends' as const, label: 'Общий доступ', icon: RadioTower },
  { id: 'analytics' as const, label: 'Аналитика', icon: BarChart2 },
  { id: 'settings' as const, label: 'Настройки', icon: Settings },
])

function checkMobile() {
  isMobile.value = window.innerWidth < 768
  uiStore.setSidebarHovered(false)
}

onMounted(() => {
  checkMobile()
  window.addEventListener('resize', checkMobile)
  nextTick(() => bindNavWheel())
})

watch(navEl, () => {
  unbindNavWheel()
  nextTick(() => bindNavWheel())
})

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile)
  unbindNavWheel()
})

async function restoreHiddenMenu(event: MouseEvent) {
  if (!isMobile.value || !uiStore.mobileMenuHidden) return
  event.preventDefault()
  event.stopPropagation()
  uiStore.setMobileMenuHidden(false)
}

async function handleNavClick(section: NavSection) {
  uiStore.setActiveNav(section)
  // Скрытое свайпом меню не должно оставаться скрытым на другой вкладке.
  uiStore.setMobileMenuHidden(false)
  guidedTour.handleAction(`nav:${section}`)

  if (route.path !== '/') {
    await router.push('/')
  }
}
</script>

<style scoped lang="scss">
.nav-island {
  @include glass;
  position: relative;
  overflow: visible;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: var(--z-sticky);
  color: var(--color-text-primary);
  border-radius: var(--border-radius-pill);
  // Язык тулбара доски: поверхность --board-toolbar-surface вместо сырой
  // стеклянной подложки — та же подложка, что у BoardControls.
  background-color: var(--board-toolbar-surface);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard);

  @include desktop {
    align-self: center;
    inline-size: var(--space-16);
    max-block-size: calc(100dvh - var(--app-header-stack, var(--space-16)) - var(--space-6));
    margin-block: 0;
    margin-inline: auto;
    // Скорлупа + вложенный радиус кнопок по формуле inner = outer − pad;
    // border уже публикует @include glass, дублировать --ui-border не нужно.
    @include nest-shell(var(--border-radius-pill), var(--space-2));
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    @include hide-scrollbar;
  }

  @include mobile {
    // Тикет 0002 (решение владельца): бар в вид хедера — та же стеклянная
    // подложка, что у мобильной ветки TheHeader (--glass-surface + --glass-filter
    // из @include glass), светлая кромка по верхнему краю и скруглённые верхние
    // углы. Низ вплотную к кромке экрана: safe-area входит в высоту бара и в
    // нижний паддинг, высота строки касаний — токен --board-tabbar-height.
    box-sizing: border-box;
    display: flex;
    align-items: center;
    position: fixed;
    inset-inline: 0;
    inset-block-end: 0;
    inline-size: 100%;
    block-size: calc(var(--board-tabbar-height) + env(safe-area-inset-bottom, 0px));
    min-block-size: var(--board-tabbar-height);
    max-block-size: none;
    overflow: visible;
    padding-block: var(--island-pad-block)
      calc(var(--island-pad-block) + env(safe-area-inset-bottom, 0px));
    padding-inline: var(--island-pad-inline);
    border: none;
    border-block-start: var(--ui-border);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    // Базовое правило перекрашивает стекло в --board-toolbar-surface — на
    // телефоне возвращаем подложку хедера. Размытие даёт миксин glass
    // (--glass-filter): руками backdrop-filter не пишем и не гасим.
    background-color: var(--glass-surface);
    box-shadow: none;
    color: var(--color-text-primary);
    transform: none;
    // Заполнение animation убрано (тикет 0006): после вступительного кадра
    // transform и opacity переходят под управление транзишенов — иначе
    // fill both вечно переопределял бы спуск скрытого меню.
    animation: nav-fade-up var(--transition-emphasized);
    // Скрытие меню (тикет 0006, решение владельца): плавный спуск вниз
    // transform + opacity на токенах движения; visibility переключается
    // без задержки на показ и с задержкой на скрытие — уехавший бар
    // не ловит фокус и тапы.
    transition:
      transform var(--duration-normal) var(--ease-emphasized),
      opacity var(--duration-normal) var(--ease-standard),
      visibility 0s,
      border-color var(--transition-standard),
      background var(--transition-standard);

    &.is-hidden {
      // Оставляем видимую полоску-язычок: иначе меню не вернуть без свайпа.
      transform: translateY(calc(100% - var(--space-5)));
      opacity: 1;
      visibility: visible;
      cursor: pointer;
      transition:
        transform var(--duration-normal) var(--ease-emphasized),
        opacity var(--duration-normal) var(--ease-standard),
        visibility 0s linear var(--duration-normal),
        border-color var(--transition-standard),
        background var(--transition-standard);
    }
  }
}

.nav-track {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  gap: var(--space-3);

  @include mobile {
    flex-direction: row;
    // Табы распределены по ширине бара ровно, без плотной группы пилюли.
    justify-content: space-evenly;
    gap: 0;
    width: 100%;
    min-width: 0;
    overflow: visible;
  }
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  min-width: var(--touch-target);
  height: var(--touch-target);
  padding: 0;
  border: none;
  // Вложенный радиус от скорлупы острова (nest-shell), а не собственное число.
  @include nest-item;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  outline: none;
  box-sizing: border-box;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.active) {
      background: color-mix(in srgb, var(--color-accent) 7%, transparent);
      color: var(--color-text-primary);
    }
  }

  &.active,
  &.active:hover {
    color: var(--color-bg);
    background: var(--color-accent);
  }

  &:active {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  // Десктоп: активный пункт — тонировка, а не заливка. Заливка зарезервирована
  // под одну настоящую primary-кнопку (отправка композера). Полутон + цвет +
  // полужирный — второе отличие без опоры только на цвет.
  @include desktop {
    &.active,
    &.active:hover {
      background: color-mix(in srgb, var(--color-accent) 12%, transparent);
      color: var(--color-accent);
      font-weight: var(--weight-semibold);
    }
  }

  @include mobile {
    // Таб бара: голая иконка на поверхности, без заливки. Активный —
    // акцентный цвет плюс точка под иконкой: второй признак, не только цвет.
    flex: 0 0 var(--touch-target);

    &.active,
    &.active:hover {
      background: transparent;
      color: var(--color-accent);
    }

    &.active::after {
      content: '';
      position: absolute;
      inset-block-end: var(--space-1);
      inset-inline-start: 50%;
      inline-size: var(--space-1);
      block-size: var(--space-1);
      border-radius: var(--radius-full);
      background: var(--color-accent);
      transform: translateX(-50%);
    }
  }
}

@media (horizontal-viewport-segments: 2) and (max-width: 767px) {
  .nav-island {
    inset-inline-start: calc(
      env(viewport-segment-left 0 0) + env(viewport-segment-width 0 0) / 2
    );
    inset-inline-end: auto;
    inline-size: fit-content;
    max-inline-size: calc(env(viewport-segment-width 0 0) - var(--space-6));
  }
}

@keyframes nav-fade-up {
  from {
    opacity: 0;
    transform: translateY(var(--space-5));
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .nav-island {
    animation: none;
    transition: none;
  }
}

.icon-shell {
  display: inline-flex;
  flex: 0 0 var(--space-8);
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-full);
  color: inherit;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  svg {
    display: block;
    width: var(--space-5);
    height: var(--space-5);
  }

  @include mobile {
    flex-basis: var(--space-8);
    width: var(--space-8);
    height: var(--space-8);

    svg {
      width: var(--space-6);
      height: var(--space-6);
    }
  }
}
</style>
