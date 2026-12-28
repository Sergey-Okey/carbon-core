import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useAuthStore } from '~/stores/auth.store'
import { useAccessStore } from '~/stores/access.store'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'

export type TimiDemoQuota = { limit: 3; remaining: number | null; resetAt: number }

const QUOTA_REQUEST_TIMEOUT_MS = 8_000

function validQuota(value: unknown): value is TimiDemoQuota {
  if (!value || typeof value !== 'object') return false
  const quota = value as Partial<TimiDemoQuota>
  return quota.limit === 3 && typeof quota.resetAt === 'number' && Number.isFinite(quota.resetAt) && quota.resetAt >= 0 &&
    (quota.remaining === null ? quota.resetAt === 0 : typeof quota.remaining === 'number' && Number.isInteger(quota.remaining) && quota.remaining >= 0 && quota.remaining <= 3)
}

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

  async function refresh(force = false) {
    if (!active.value || (auth.authMode === 'cloud' && auth.isAuthenticated && auth.cloudSessionStatus !== 'verified')) return
    const owner = auth.authMode === 'cloud' ? auth.currentUser?.id : undefined
    if (request) {
      if (!force) return
      request.abort()
      request = undefined
    }
    const snapshot = revision
    const controller = new AbortController()
    request = controller
    // ofetch's timeout is not applied when a caller-supplied signal exists.
    // Bound the request slot independently, even if an abort takes time to settle.
    const deadline = setTimeout(() => {
      if (request !== controller) return
      request = undefined
      controller.abort()
      if (active.value && revision === snapshot) scheduleCheck(true)
    }, QUOTA_REQUEST_TIMEOUT_MS)
    try {
      const quota = await $fetch<TimiDemoQuota>('/api/ai/demo-quota', { headers: owner ? { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner } : undefined, signal: controller.signal, retry: 0 })
      if (!validQuota(quota)) throw new Error('Invalid quota response')
      if (!controller.signal.aborted && revision === snapshot && (!owner || (auth.currentUser?.id === owner && auth.cloudSessionStatus === 'verified'))) apply(quota)
    } catch {
      // An unknown quota is not a denial. The POST still enforces the limit.
      if (!controller.signal.aborted && revision === snapshot) scheduleCheck(true)
    } finally {
      clearTimeout(deadline)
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
      if (validQuota(quota) && active.value) {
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
