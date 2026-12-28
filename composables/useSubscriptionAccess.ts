import { computed, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'

type SubscriptionEntitlement = { accountId: string; active: boolean; expiresAt: string; permanent?: boolean; checkoutAvailable?: boolean; checkoutRequiresVerifiedEmail?: boolean; checkoutUrl?: string }
type SubscriptionCheck = {
  account: string
  pending: boolean
  checkedAt: number
  failed: boolean
  entitlement: SubscriptionEntitlement | null
}

const CHECK_TTL = 60_000
const CHECK_FETCH_OPTIONS = { retry: 0, timeout: 8_000 }
function validSubscriptionEntitlement(value: unknown, accountId: string): value is SubscriptionEntitlement {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const result = value as Partial<SubscriptionEntitlement>
  if (result.accountId !== accountId || typeof result.active !== 'boolean' || typeof result.expiresAt !== 'string') return false
  const expiresAt = Date.parse(result.expiresAt)
  if (result.expiresAt && !Number.isFinite(expiresAt)) return false
  if (result.active && result.permanent !== true && !Number.isFinite(expiresAt)) return false
  if (result.permanent === true && !result.active) return false
  return (result.permanent === undefined || typeof result.permanent === 'boolean') &&
    (result.checkoutAvailable === undefined || typeof result.checkoutAvailable === 'boolean') &&
    (result.checkoutRequiresVerifiedEmail === undefined || typeof result.checkoutRequiresVerifiedEmail === 'boolean') &&
    (result.checkoutUrl === undefined || typeof result.checkoutUrl === 'string')
}
const freshState = (account = ''): SubscriptionCheck => ({
  account, pending: false, checkedAt: 0, failed: false, entitlement: null,
})

export function useSubscriptionAccess() {
  const auth = useAuthStore()
  const check = useState<SubscriptionCheck>('paid-feature-entitlement', freshState)
  const publicOffer = useState('public-subscription-offer', () => ({ pending: false, checkedAt: 0, available: false, failed: false }))
  const account = computed(() => auth.isAuthenticated ? auth.currentUser?.id ?? '' : '')
  const matches = computed(() => Boolean(account.value && check.value.account === account.value))
  const pending = computed(() => Boolean(account.value && (!matches.value || check.value.pending)))
  const checkFailed = computed(() => matches.value && check.value.failed)
  const entitlement = computed(() => matches.value ? check.value.entitlement : null)
  const offerPending = computed(() => !account.value && (publicOffer.value.pending || !publicOffer.value.checkedAt))
  const offerFailed = computed(() => !account.value && !offerPending.value && publicOffer.value.failed)
  // Date.now() alone is not reactive, so an open tab otherwise keeps a
  // cached true value beyond expiry. Recheck after expiry and on focus.
  const now = ref(Date.now())
  const hasAccess = computed(() => !checkFailed.value && entitlement.value?.active === true &&
    (entitlement.value.permanent === true || Date.parse(entitlement.value.expiresAt) > now.value))

  async function refresh(force = false) {
    if (!import.meta.client) return
    now.value = Date.now()
    const id = account.value
    if (!id) {
      if (check.value.account) check.value = freshState()
      if (publicOffer.value.pending || (!force && Date.now() - publicOffer.value.checkedAt < CHECK_TTL)) return
      publicOffer.value.pending = true
      try {
        const result = await $fetch<{ checkoutAvailable: boolean }>('/api/subscription/offer', CHECK_FETCH_OPTIONS)
        if (typeof result?.checkoutAvailable !== 'boolean') throw new Error('Invalid public offer status')
        publicOffer.value.available = result.checkoutAvailable
        publicOffer.value.failed = false
      } catch {
        publicOffer.value.available = false
        publicOffer.value.failed = true
      } finally {
        publicOffer.value.pending = false
        publicOffer.value.checkedAt = Date.now()
      }
      return
    }
    if (!matches.value) check.value = freshState(id)
    if (check.value.pending || (!force && Date.now() - check.value.checkedAt < CHECK_TTL)) return
    const request = check.value
    request.pending = true
    try {
      const result = await $fetch<SubscriptionEntitlement>('/api/subscription/status', CHECK_FETCH_OPTIONS)
      if (!validSubscriptionEntitlement(result, id)) throw new Error('Invalid or mismatched subscription status')
      if (account.value === id && check.value === request) {
        request.entitlement = result
        request.failed = false
      }
    } catch {
      if (account.value === id && check.value === request) request.failed = true
    } finally {
      if (check.value === request) {
        request.pending = false
        request.checkedAt = Date.now()
      }
    }
  }

  if (import.meta.client) {
    watch(account, () => { void refresh() }, { immediate: true })
    watch(entitlement, (snapshot, _, onCleanup) => {
      now.value = Date.now()
      const expiresAt = snapshot?.active && !snapshot.permanent ? Date.parse(snapshot.expiresAt) : NaN
      if (!Number.isFinite(expiresAt) || expiresAt <= now.value) return
      let timer: number
      function schedule() {
        const remaining = expiresAt - Date.now()
        if (remaining > 0) {
          timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647))
          return
        }
        now.value = Date.now()
        void refresh(true)
      }
      schedule()
      onCleanup(() => window.clearTimeout(timer))
    }, { immediate: true })
    useEventListener(window, 'focus', () => { void refresh() })
  }

  const checkoutAvailable = computed(() => account.value ? !pending.value && !checkFailed.value && entitlement.value?.checkoutAvailable === true && typeof entitlement.value.checkoutUrl === 'string' && Boolean(entitlement.value.checkoutUrl) : !offerPending.value && !offerFailed.value && publicOffer.value.available)
  return { hasAccess, pending, checkFailed, entitlement, offerPending, offerFailed, checkoutAvailable, refresh }
}
