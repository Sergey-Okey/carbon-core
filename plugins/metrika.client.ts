import { initYandexMetrika } from '~/utils/yandexMetrika'

// Метрика грузится ровно по согласию «granted»:
//  · при старте клиента, если решение уже принято в прошлый визит;
//  · в момент перехода pending/denied → granted (кнопка «Разрешить» или
//    переключатель «Веб-аналитика» в настройках).
// Идемпотентность гарантирует сам initYandexMetrika: повторный вызов
// не вставляет script и не повторяет init.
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
