import { initYandexMetrika, isAnalyticsPage, stopYandexMetrika, trackPublicMetrikaPage } from '~/utils/yandexMetrika'
import { flushRegistrationMilestone, trackFunnel } from '~/utils/onboardingFunnel'

export default defineNuxtPlugin(() => {
  const { consentStatus } = useAnalytics()

  function syncCounter() {
    if (consentStatus.value !== 'granted' || !isAnalyticsPage()) {
      stopYandexMetrika()
      return
    }
    initYandexMetrika()
    trackPublicMetrikaPage()
  }

  useRouter().afterEach((_to, _from, failure) => {
    if (failure) return
    syncCounter()
    flushRegistrationMilestone()
  })
  watch(consentStatus, (status, previous) => {
    syncCounter()
    if (status !== 'granted') flushRegistrationMilestone()
    if (previous && status === 'granted' && location.pathname === '/') trackFunnel('landing_view')
  }, { immediate: true, flush: 'sync' })
})
