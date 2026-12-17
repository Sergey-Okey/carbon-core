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
import BarChart2 from 'lucide-vue-next/dist/esm/icons/chart-no-axes-column.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import CheckSquare from 'lucide-vue-next/dist/esm/icons/square-check-big.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import RadioTower from 'lucide-vue-next/dist/esm/icons/radio-tower.js'
import Settings from 'lucide-vue-next/dist/esm/icons/settings.js'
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
  { id: 'calendar' as const, label: 'Календарь', icon: CalendarDays },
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
  uiStore.setMobileMenuHidden(false)
  guidedTour.handleAction(`nav:${section}`)

  if (route.path !== '/app') {
    await router.push('/app')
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
  background-color: var(--board-toolbar-surface);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard);

  @include desktop {
    align-self: center;
    max-block-size: calc(100dvh - var(--app-header-stack, var(--space-16)) - var(--space-6));
    margin-block: 0;
    margin-inline: auto;
    @include nest-shell(var(--border-radius-pill), var(--space-2));
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    @include hide-scrollbar;
  }

  @include mobile {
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
    background-color: var(--glass-surface);
    box-shadow: none;
    color: var(--color-text-primary);
    transform: none;
    animation: nav-fade-up var(--transition-emphasized);
    transition:
      transform var(--duration-normal) var(--ease-emphasized),
      opacity var(--duration-normal) var(--ease-standard),
      visibility 0s,
      border-color var(--transition-standard),
      background var(--transition-standard);

    &.is-hidden {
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

  @include desktop {
    width: auto;
    gap: var(--space-2);
  }

  @include mobile {
    flex-direction: row;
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
    outline: 2px solid var(--color-accent);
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

  @include desktop {
    width: var(--control-icon-size);
    min-width: var(--control-icon-size);
    height: var(--control-icon-size);

    &.active,
    &.active:hover {
      background: color-mix(in srgb, var(--color-accent) 12%, transparent);
      color: var(--color-accent);
      font-weight: var(--weight-semibold);
    }
  }

  @include mobile {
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

  @include desktop {
    flex-basis: var(--space-7);
    width: var(--space-7);
    height: var(--space-7);

    svg {
      width: var(--space-5);
      height: var(--space-5);
    }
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
