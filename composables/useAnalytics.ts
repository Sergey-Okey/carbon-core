import { computed, readonly, ref } from 'vue'

// Consent layer for the Yandex.Metrika visit counter. Product events are gone:
// the counter registers visits only, and it loads exclusively after an
// explicit «Разрешить». See plugins/metrika.client.ts for the loader and
// utils/yandexMetrika.ts for what actually hits the network.
export type AnalyticsConsentStatus = 'granted' | 'denied' | 'pending'

// Своё решение храним отдельно: до «Разрешить» ни один сторонний скрипт не
// должен быть загружен, а значит статус не может жить в памяти счётчика.
export const ANALYTICS_CONSENT_KEY = 'cof-analytics-consent'

export function readAnalyticsConsent(): AnalyticsConsentStatus {
  if (!import.meta.client) return 'pending'
  try {
    const value = localStorage.getItem(ANALYTICS_CONSENT_KEY)
    return value === 'granted' || value === 'denied' ? value : 'pending'
  } catch {
    return 'pending'
  }
}

function writeAnalyticsConsent(status: 'granted' | 'denied') {
  try {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, status)
  } catch {
    // Приватный режим без storage: статус живёт до перезагрузки.
  }
}

// Снимаем cookie, которые Метрика поставила на этой машине. `_ym_uid`, `_ym_d`
// и `_ym_isad` не HttpOnly — document.cookie их видит и может обнулить.
// Куки ставятся и на хост, и на корневой домен, поэтому снимаем оба варианта,
// как это делает сам счётчик. Уже запущий на этой странице скрипт остановке
// не подлежит (API выгрузки у tag.js нет), но после отказа он не перезапустится:
// загрузка gate-ится статусом ниже и в плагине.
function clearMetrikaCookies() {
  if (!import.meta.client) return
  const expiring = 'path=/; max-age=0'
  const names = ['_ym_uid', '_ym_d', '_ym_isad', 'mdd']
  const domains = ['', `domain=.${location.hostname}; `, rootDomainCookieSuffix()]
  for (const name of names) {
    for (const domain of domains) {
      if (!domain) {
        document.cookie = `${name}=; ${expiring}`
      } else {
        document.cookie = `${name}=; ${domain}${expiring}`
      }
    }
  }
}

// Кука могла остаться от поддомена на корневом домене: снимаем и эту копию,
// иначе отказ на www не заденет cookie с domain=.cof-board.com. Для IP-адресов
// и одноlabel-ных хостов суффикс пустой.
function rootDomainCookieSuffix(): string {
  const labels = location.hostname.split('.')
  if (labels.length <= 2) return ''
  if (labels.every((part) => /^\d+$/.test(part))) return ''
  return `domain=.${labels.slice(-2).join('.')}; `
}

// Единственный статус согласия на приложение: читают баннер, настройки и
// загрузчик Метрики. Инициализируется из localStorage при старте клиента —
// перезагрузка с уже принятым решением не должна показывать баннер заново.
const consentStatus = ref<AnalyticsConsentStatus>('pending')
if (import.meta.client) {
  consentStatus.value = readAnalyticsConsent()
}

export function useAnalytics() {
  // `analyticsEnabled` больше не зависит от ключа окружения: выключить
  // аналитику значит убрать её из сборки, а не погасить переменную. Константа
  // остаётся знаменателем `v-if` в баннере и в строке настроек — интерфейс
  // завязан на неё, и без явного запроса её не убираем.
  const analyticsEnabled = computed(() => true)

  function isGranted(): boolean {
    return consentStatus.value === 'granted'
  }

  function acceptConsent() {
    writeAnalyticsConsent('granted')
    consentStatus.value = 'granted'
    // Сама загрузка счётчика — реакция на consentStatus в
    // plugins/metrika.client.ts; здесь только фиксируем решение.
  }

  function declineConsent() {
    writeAnalyticsConsent('denied')
    consentStatus.value = 'denied'
    clearMetrikaCookies()
  }

  return {
    analyticsEnabled,
    consentStatus: readonly(consentStatus),
    isGranted,
    acceptConsent,
    declineConsent,
  }
}
