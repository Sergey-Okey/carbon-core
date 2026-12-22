import { computed, ref } from 'vue'
import { useSettingsStore } from '~/stores/settings.store'
import { isMobileViewportNow } from '~/utils/mobileViewport'

const mobileViewport = ref(import.meta.client ? isMobileViewportNow() : true)

function updateWindowWidth() {
  mobileViewport.value = isMobileViewportNow()
}

if (import.meta.client) {
  window.addEventListener('resize', updateWindowWidth)
}

export function useMobileLayout() {
  const settingsStore = useSettingsStore()

  const isMobile = computed(() => mobileViewport.value)

  const boardLayoutDensity = computed(() => {
    return isMobile.value && settingsStore.boardAutoMobileLayout
      ? settingsStore.boardLayoutDensityMobile
      : settingsStore.boardLayoutDensity
  })

  const boardColumns = computed(() => {
    return isMobile.value && settingsStore.boardAutoMobileLayout
      ? settingsStore.boardColumnsMobile
      : settingsStore.boardColumns
  })

  const boardDirection = computed((): 'LR' | 'TB' => {
    return isMobile.value && settingsStore.boardAutoMobileLayout ? 'TB' : 'LR'
  })

  const boardPackMode = computed(() => {
    return isMobile.value && settingsStore.boardAutoMobileLayout ? 'column' : 'grid'
  })

  return {
    isMobile,
    boardLayoutDensity,
    boardColumns,
    boardDirection,
    boardPackMode,
    updateWindowWidth,
  }
}