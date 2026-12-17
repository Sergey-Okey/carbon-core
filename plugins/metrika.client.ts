import { initYandexMetrika } from '~/utils/yandexMetrika'

import { trackFunnel } from '~/utils/onboardingFunnel'

export default defineNuxtPlugin(() => {
  const { consentStatus } = useAnalytics()

  if (consentStatus.value === 'granted') {
    initYandexMetrika()
    return
  }

  const stop = watch(consentStatus, (status) => {
    if (status !== 'granted') return
    initYandexMetrika()
    if (window.location.pathname === '/') trackFunnel('landing_view')
    stop()
  })
})
