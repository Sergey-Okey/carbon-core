<template>
  <div ref="layoutRoot" class="layout" :class="{ 'is-board': isBoardLayout }">
    <TheHeader />
    <div class="layout-content">
      <TheNavbar />
      <main ref="mainScroll" class="main">
        <slot />
      </main>
    </div>
    <ToastContainer />
    <AnalyticsConsent />
  </div>
</template>

<script setup lang="ts">
const route = useRoute()
const uiStore = useUIStore()
const isBoardLayout = computed(
  () => route.path === '/app' && uiStore.activeNav === 'board'
)

const layoutRoot = ref<HTMLElement | null>(null)
const mainScroll = ref<HTMLElement | null>(null)
const mainView = computed(() => route.path === '/app' ? `/app:${uiStore.activeNav}` : route.path)

// The layout survives navigation. Reset its shared scroll before the next view
// mounts so in-section focus/scroll (e.g. settings notifications) can still run.
watch(mainView, () => {
  mainScroll.value?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
}, { flush: 'sync' })
let headerResizeObserver: ResizeObserver | null = null

function syncHeaderStack() {
  const root = layoutRoot.value
  const header = root?.querySelector<HTMLElement>('.header')
  if (!root || !header) return
  const bottom = Math.round(header.getBoundingClientRect().bottom)
  if (bottom > 0) root.style.setProperty('--app-header-stack', `${bottom}px`)
}

onMounted(() => {
  syncHeaderStack()
  const header = layoutRoot.value?.querySelector<HTMLElement>('.header')
  if (header && typeof ResizeObserver !== 'undefined') {
    headerResizeObserver = new ResizeObserver(syncHeaderStack)
    headerResizeObserver.observe(header)
  }
  window.addEventListener('resize', syncHeaderStack)
})

onBeforeUnmount(() => {
  headerResizeObserver?.disconnect()
  headerResizeObserver = null
  window.removeEventListener('resize', syncHeaderStack)
})
</script>

<style scoped lang="scss">
.layout {
  --app-header-stack: calc(
    max(var(--space-3), env(safe-area-inset-top, 0px)) + var(--space-11) + var(--space-1)
  );
  --app-main-pad-top: calc(var(--app-header-stack) + var(--panel-gap));
  --app-main-pad-inline-start: max(var(--space-3), env(safe-area-inset-left, 0px));
  --app-main-pad-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  
  --app-main-pad-bottom: var(--space-4);
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 100%;
  min-block-size: 100vh;
  min-block-size: 100dvh;
  block-size: 100vh;
  block-size: 100dvh;
  overflow: hidden;
  background-color: var(--bg);
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
  color: var(--text);
  transition: background var(--transition-standard);

  @include mobile {
    --app-main-pad-bottom: calc(
      var(--board-tabbar-height) + env(safe-area-inset-bottom, 0px) + var(--panel-gap)
    );
  }
}

.layout-content {
  display: flex;
  flex: 1;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;

  @include mobile {
    flex-direction: column;
  }

  @include desktop {
    flex-direction: row;
    padding-block: 0;
    padding-inline: var(--space-3);
    gap: var(--space-3);
  }
}

.layout.is-board {
  .layout-content {
    position: absolute;
    inset: 0;
    padding: 0;
    gap: 0;
  }

  .main {
    padding: 0;
    overflow: hidden;
  }

  :deep(.header) {
    position: fixed;
    inset-block-start: 0;
    inset-inline: 0;
    z-index: 3000;
  }

  @include desktop {
    :deep(.nav-island) {
      position: fixed;
      inset-block-start: calc(
        var(--app-header-stack) + (100dvh - var(--app-header-stack)) / 2
      );
      inset-inline-start: var(--space-3);
      z-index: 3000;
      margin: 0;
      transform: translateY(-50%);
    }
  }

  @include mobile {
    :deep(.header) {
      position: relative;
      inset: auto;
    }

    .layout-content {
      position: relative;
      z-index: 1;
      inset: auto;
      overflow: hidden;
      background: transparent;
    }

    .main {
      display: flex;
      flex-direction: column;
      padding-block-start: var(--panel-gap);
      padding-inline-start: var(--app-main-pad-inline-start);
      padding-inline-end: var(--app-main-pad-inline-end);
      padding-block-end: 0;
      overflow-x: hidden;
      overflow-y: auto;
    }

  }
}

.main {
  display: flex;
  flex-direction: column;
  flex: 1;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  background: transparent;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding-block-start: var(--panel-gap);
  padding-block-end: max(var(--app-main-pad-bottom), var(--consent-clearance, 0px));
  padding-inline: clamp(var(--space-3), 3vw, var(--space-6));
  scroll-behavior: smooth;

  html.compact-ui & {
    padding: var(--space-3);
    padding-block-end: max(var(--app-main-pad-bottom), var(--consent-clearance, 0px));
  }

  @include desktop {
    padding-block-start: var(--panel-gap);
    padding-block-end: max(var(--app-main-pad-bottom), var(--consent-clearance, 0px));
    padding-inline: var(--space-4) var(--space-3);

    html.compact-ui & {
      padding-block-start: var(--space-4);
      padding-block-end: max(var(--app-main-pad-bottom), var(--consent-clearance, 0px));
      padding-inline: var(--space-2) var(--space-3);
    }
  }

  @include mobile {
    display: block;
    
    padding-block-start: var(--panel-gap);
    padding-inline-start: var(--app-main-pad-inline-start);
    padding-inline-end: var(--app-main-pad-inline-end);
    padding-block-end: max(var(--app-main-pad-bottom), var(--consent-clearance, 0px));

    html.compact-ui & {
      padding-block-start: var(--panel-gap);
      padding-block-end: max(var(--app-main-pad-bottom), var(--consent-clearance, 0px));
    }
  }
}
</style>
