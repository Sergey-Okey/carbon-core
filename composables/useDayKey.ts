import { ref } from 'vue'
import { getLocalDateKey } from '~/utils/analyticsMath'

const dayKey = ref(getLocalDateKey(new Date()))

let midnightTimer: ReturnType<typeof setTimeout> | null = null

function refreshDayKey() {
  const next = getLocalDateKey(new Date())
  if (dayKey.value !== next) dayKey.value = next
}

function scheduleMidnightRefresh() {
  if (midnightTimer) clearTimeout(midnightTimer)
  const now = new Date()
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  midnightTimer = setTimeout(() => {
    refreshDayKey()
    scheduleMidnightRefresh()
  }, nextMidnight.getTime() - now.getTime() + 100)
}

if (import.meta.client) {
  scheduleMidnightRefresh()
  document.addEventListener('visibilitychange', refreshDayKey)
  window.addEventListener('focus', refreshDayKey)
}

export function useDayKey() {
  return dayKey
}