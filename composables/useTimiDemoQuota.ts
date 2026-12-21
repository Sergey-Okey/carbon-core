import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useAuthStore } from '~/stores/auth.store'
import { useAccessStore } from '~/stores/access.store'

export type TimiDemoQuota = { limit: 3; remaining: number; resetAt: number }

// One request and one reset timer per app, even with multiple card buttons and an open hub.
const useQuotaStore = defineStore('timi-demo-quota', () => {
  const auth = useAuthStore()
  const access = useAccessStore()
  const isDemo = computed(() => !auth.isAuthenticated && access.isDemo)
  const remaining = ref<number | null>(null)
  const exhausted = computed(() => isDemo.value && remaining.value === 0)
  let session = 0
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined

  function apply(quota: TimiDemoQuota) {
    revision++
    clearTimeout(timer)
    remaining.value = quota.remaining
    if (quota.resetAt > 0) {
      // Recheck with the server, including when a device clock is ahead.
      const delay = quota.resetAt - Date.now() + 100
      timer = setTimeout(refresh, delay > 0 ? Math.min(delay, 2_147_483_647) : 60_000)
    }
  }

  async function refresh() {
    if (!isDemo.value || request) return
    const snapshot = revision
    const controller = new AbortController()
    request = controller
    try {
      const quota = await $fetch<TimiDemoQuota>('/api/ai/demo-quota', { signal: controller.signal, retry: 0 })
      if (!controller.signal.aborted && revision === snapshot) apply(quota)
    } catch {
      // An unknown quota is not a denial. The POST still enforces the limit.
      if (!controller.signal.aborted && revision === snapshot) timer = setTimeout(refresh, 60_000)
    } finally {
      if (request === controller) request = undefined
    }
  }

  function reset() {
    session++
    request?.abort()
    request = undefined
    clearTimeout(timer)
    remaining.value = null
  }

  if (import.meta.client) {
    watch(isDemo, active => {
      reset()
      if (active) void refresh()
    }, { immediate: true, flush: 'sync' })
    onScopeDispose(reset)
  }

  function captureSession() {
    const owner = session
    return (quota?: TimiDemoQuota) => {
      if (owner !== session) return false
      if (quota && isDemo.value) apply(quota)
      return true
    }
  }

  return { isDemo, remaining, exhausted, captureSession }
})

export function useTimiDemoQuota() {
  const store = useQuotaStore()
  return { ...storeToRefs(store), captureSession: store.captureSession }
}
