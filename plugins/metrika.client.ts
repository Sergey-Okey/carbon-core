import { initYandexMetrika } from '~/utils/yandexMetrika'

export default defineNuxtPlugin(() => {
  const { consentStatus } = useAnalytics()

  if (consentStatus.value === 'granted') {
    initYandexMetrika()
    return
  }

  const stop = watch(consentStatus, (status) => {
    if (status !== 'granted') return
    initYandexMetrika()
    stop()
  })
})
