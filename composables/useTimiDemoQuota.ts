import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useAuthStore } from '~/stores/auth.store'
import { useAccessStore } from '~/stores/access.store'

export type TimiDemoQuota = { limit: 3; remaining: number | null; resetAt: number }

// One request and one reset timer per app, even with multiple card buttons and an open hub.
const useQuotaStore = defineStore('timi-demo-quota', () => {
  const auth = useAuthStore()
  const access = useAccessStore()
  const isDemo = computed(() => !auth.isAuthenticated && access.isDemo)
  const active = computed(() => isDemo.value || auth.isAuthenticated)
  const remaining = ref<number | null>(null)
  const resetAt = ref(0)
  const limited = computed(() => isDemo.value || (auth.isAuthenticated && remaining.value !== null))
  const exhausted = computed(() => limited.value && remaining.value === 0)
  let session = 0
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let nextCheckAt = 0
  let request: AbortController | undefined

  function scheduleCheck(retry = false) {
    clearTimeout(timer)
    const now = Date.now()
    // Keep checking subscription changes, but never wait a whole minute past reset.
    // A stale deadline (e.g. device clock ahead) must not start a polling loop.
    const reset = resetAt.value > now ? resetAt.value + 100 : Infinity
    const poll = auth.isAuthenticated || retry || (resetAt.value > 0 && reset === Infinity)
    nextCheckAt = Math.min(reset, poll ? now + 60_000 : Infinity)
    if (Number.isFinite(nextCheckAt) && !document.hidden)
      timer = setTimeout(refresh, Math.min(nextCheckAt - now, 2_147_483_647))
  }

  function apply(quota: TimiDemoQuota) {
    revision++
    remaining.value = quota.remaining
    resetAt.value = quota.remaining === null ? 0 : quota.resetAt
    scheduleCheck()
  }

  function onVisibilityChange() {
    clearTimeout(timer)
    if (document.hidden || !nextCheckAt || !Number.isFinite(nextCheckAt) || request) return
    const delay = nextCheckAt - Date.now()
    if (delay <= 0) void refresh()
    else timer = setTimeout(refresh, Math.min(delay, 2_147_483_647))
  }

  async function refresh() {
    if (!active.value || request) return
    const snapshot = revision
    const controller = new AbortController()
    request = controller
    try {
      const quota = await $fetch<TimiDemoQuota>('/api/ai/demo-quota', { signal: controller.signal, retry: 0 })
      if (!controller.signal.aborted && revision === snapshot) apply(quota)
    } catch {
      // An unknown quota is not a denial. The POST still enforces the limit.
      if (!controller.signal.aborted && revision === snapshot) scheduleCheck(true)
    } finally {
      if (request === controller) request = undefined
    }
  }

  function reset() {
    session++
    request?.abort()
    request = undefined
    clearTimeout(timer)
    nextCheckAt = 0
    resetAt.value = 0
    remaining.value = null
  }

  if (import.meta.client) {
    // The hub may be unmounted while context loads. A signed-in account switch
    // invalidates its pending turn even when both accounts are outside the demo.
    watch([active, () => auth.currentUser?.id], ([active]) => {
      reset()
      if (active) void refresh()
    }, { immediate: true, flush: 'sync' })
    document.addEventListener('visibilitychange', onVisibilityChange)
    onScopeDispose(() => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      reset()
    })
  }

  function captureSession() {
    const owner = session
    return (quota?: TimiDemoQuota) => {
      if (owner !== session) return false
      if (quota && active.value) {
        request?.abort()
        request = undefined
        apply(quota)
      }
      return true
    }
  }

  return { isDemo, limited, remaining, resetAt, exhausted, captureSession, refresh }
})

export function useTimiDemoQuota() {
  const store = useQuotaStore()
  return { ...storeToRefs(store), captureSession: store.captureSession, refresh: store.refresh }
}
