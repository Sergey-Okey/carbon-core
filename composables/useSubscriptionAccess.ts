import { computed, watch } from 'vue'
import { useEventListener } from '@vueuse/core'

type SubscriptionEntitlement = { active: boolean; expiresAt: string; permanent?: boolean; checkoutAvailable?: boolean }
type SubscriptionCheck = {
  account: string
  pending: boolean
  checkedAt: number
  failed: boolean
  entitlement: SubscriptionEntitlement | null
}

const CHECK_TTL = 60_000
const freshState = (account = ''): SubscriptionCheck => ({
  account, pending: false, checkedAt: 0, failed: false, entitlement: null,
})

export function useSubscriptionAccess() {
  const auth = useAuthStore()
  const check = useState<SubscriptionCheck>('paid-feature-entitlement', freshState)
  const publicOffer = useState('public-subscription-offer', () => ({ pending: false, checkedAt: 0, available: false }))
  const account = computed(() => auth.isAuthenticated ? auth.currentUser?.id ?? '' : '')
  const matches = computed(() => Boolean(account.value && check.value.account === account.value))
  const pending = computed(() => Boolean(account.value && (!matches.value || check.value.pending)))
  const checkFailed = computed(() => matches.value && check.value.failed)
  const entitlement = computed(() => matches.value ? check.value.entitlement : null)
  const hasAccess = computed(() => entitlement.value?.active === true &&
    (entitlement.value.permanent === true || Date.parse(entitlement.value.expiresAt) > Date.now()))

  async function refresh(force = false) {
    if (!import.meta.client) return
    const id = account.value
    if (!id) {
      if (check.value.account) check.value = freshState()
      if (publicOffer.value.pending || (!force && Date.now() - publicOffer.value.checkedAt < CHECK_TTL)) return
      publicOffer.value.pending = true
      try {
        const result = await $fetch<{ checkoutAvailable: boolean }>('/api/subscription/offer')
        publicOffer.value.available = result.checkoutAvailable === true
      } catch {
        publicOffer.value.available = false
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
      const result = await $fetch<SubscriptionEntitlement>('/api/subscription/status')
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
    useEventListener(window, 'focus', () => { void refresh() })
  }

  const checkoutAvailable = computed(() => account.value ? !pending.value && !checkFailed.value && entitlement.value?.checkoutAvailable === true : !publicOffer.value.pending && publicOffer.value.available)
  return { hasAccess, pending, checkFailed, entitlement, checkoutAvailable, refresh }
}
