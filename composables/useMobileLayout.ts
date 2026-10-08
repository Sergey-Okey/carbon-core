import { computed } from 'vue'
import { useSettingsStore } from '~/stores/settings.store'

export function useMobileLayout() {
  const settingsStore = useSettingsStore()

  const isMobile = computed(() => {
    if (!import.meta.client) return false
    return window.innerWidth < 768
  })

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
  }
}