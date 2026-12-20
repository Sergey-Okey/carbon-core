import { computed, readonly, ref } from 'vue'

export type AnalyticsConsentStatus = 'granted' | 'denied' | 'pending'

export const ANALYTICS_CONSENT_KEY = 'cof-analytics-consent'

const CONSENT_COOKIE_AGE = 60 * 60 * 24 * 365
// The old banner did not disclose onboarding events. Only a fresh opt-in applies.
const CURRENT_GRANT = 'granted-v2'

function decodeConsent(value?: string | null): AnalyticsConsentStatus {
  if (value === CURRENT_GRANT) return 'granted'
  return value === 'denied' ? 'denied' : 'pending'
}

function readConsentCookie(): AnalyticsConsentStatus {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${ANALYTICS_CONSENT_KEY}=([^;]*)`),
    )
    return decodeConsent(match?.[1])
  } catch {
    return 'pending'
  }
}

export function readAnalyticsConsent(): AnalyticsConsentStatus {
  if (!import.meta.client) return 'pending'
  const cookie = readConsentCookie()
  try {
    const value = localStorage.getItem(ANALYTICS_CONSENT_KEY)
    // A failed storage write must not revive an earlier grant after revocation.
    if (cookie === 'denied' || value === 'denied') return 'denied'
    if (value !== null) return decodeConsent(value)
  } catch {
    // Cookie consent remains the fallback when browser storage is unavailable.
  }
  return cookie
}

function writeAnalyticsConsent(status: 'granted' | 'denied') {
  const value = status === 'granted' ? CURRENT_GRANT : status
  try {
    document.cookie = `${ANALYTICS_CONSENT_KEY}=${value}; path=/; max-age=${CONSENT_COOKIE_AGE}; SameSite=Lax`
  } catch {
    // Cookie restrictions must not prevent the user from declining analytics.
  }
  try {
    // Publish the storage event only once both copies are up to date.
    localStorage.setItem(ANALYTICS_CONSENT_KEY, value)
  } catch {
    // The consent cookie above keeps the choice available for this session.
  }
}

function clearMetrikaCookies() {
  if (!import.meta.client) return
  try {
    const names = new Set(['_ym_uid', '_ym_d', '_ym_isad', 'mdd'])
    for (const pair of document.cookie.split(';')) {
      const name = pair.trim().split('=')[0]
      if (name?.startsWith('_ym_')) names.add(name)
    }
    const domains = new Set(['', `domain=.${location.hostname}; `, rootDomainCookieSuffix()])
    for (const name of names) {
      for (const domain of domains) {
        document.cookie = `${name}=; ${domain}path=/; max-age=0`
      }
    }
  } catch {
    // Cookie access can be disabled independently of web storage.
  }
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('cof-activation:') || key.startsWith('_ym')) localStorage.removeItem(key)
    }
  } catch {
    // Storage restrictions must not prevent the counter from stopping.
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
  const refreshConsent = () => {
    const status = readAnalyticsConsent()
    if (status === consentStatus.value) return
    consentStatus.value = status
    if (status !== 'granted') clearMetrikaCookies()
  }
  window.addEventListener('storage', (event) => {
    if (event.key === ANALYTICS_CONSENT_KEY || event.key === null) refreshConsent()
  })
  window.addEventListener('pageshow', refreshConsent)
  window.addEventListener('focus', refreshConsent)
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
