import { computed, readonly, ref } from 'vue'

export type AnalyticsConsentStatus = 'granted' | 'denied' | 'pending'

export const ANALYTICS_CONSENT_KEY = 'cof-analytics-consent'

const CONSENT_COOKIE_AGE = 60 * 60 * 24 * 365

function readConsentCookie(): AnalyticsConsentStatus {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${ANALYTICS_CONSENT_KEY}=([^;]*)`),
    )
    const value = match?.[1]
    return value === 'granted' || value === 'denied' ? value : 'pending'
  } catch {
    return 'pending'
  }
}

export function readAnalyticsConsent(): AnalyticsConsentStatus {
  if (!import.meta.client) return 'pending'
  try {
    const value = localStorage.getItem(ANALYTICS_CONSENT_KEY)
    if (value === 'granted' || value === 'denied') return value
  } catch {
    // Приватный режим Safari может запрещать localStorage: ниже cookie.
  }
  return readConsentCookie()
}

function writeAnalyticsConsent(status: 'granted' | 'denied') {
  try {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, status)
  } catch {
    // Ответ всё равно закрепляем cookie, иначе баннер вернётся.
  }
  try {
    document.cookie = `${ANALYTICS_CONSENT_KEY}=${status}; path=/; max-age=${CONSENT_COOKIE_AGE}; SameSite=Lax`
  } catch {
    // Cookie может быть запрещён: остаётся localStorage.
  }
}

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

function rootDomainCookieSuffix(): string {
  const labels = location.hostname.split('.')
  if (labels.length <= 2) return ''
  if (labels.every((part) => /^\d+$/.test(part))) return ''
  return `domain=.${labels.slice(-2).join('.')}; `
}

const consentStatus = ref<AnalyticsConsentStatus>('pending')
if (import.meta.client) {
  consentStatus.value = readAnalyticsConsent()
  // Выбор в другой вкладке не должен оставлять баннер в этой.
  window.addEventListener('storage', (event) => {
    if (event.key === ANALYTICS_CONSENT_KEY) {
      consentStatus.value = readAnalyticsConsent()
    }
  })
}

export function useAnalytics() {
  const analyticsEnabled = computed(() => true)

  function isGranted(): boolean {
    return consentStatus.value === 'granted'
  }

  function acceptConsent() {
    writeAnalyticsConsent('granted')
    consentStatus.value = 'granted'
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
