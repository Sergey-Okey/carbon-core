
export const YANDEX_METRIKA_ID = '111913443'

export const YANDEX_METRIKA_TAG_URL = `https://mc.yandex.ru/metrika/tag.js?id=${YANDEX_METRIKA_ID}`

type YmQueue = {
  a: unknown[][]
  l: number
  (...args: unknown[]): void
}

declare global {
  interface Window {
    ym?: YmQueue
  }
}

let initialized = false
let lastPagePath: string | undefined
let pendingQueue: YmQueue | undefined

// Never load on invitations, auth callbacks or URLs carrying arbitrary values.
const allowedPaths = new Set(['/', '/app', '/privacy', '/support', '/terms', '/roadmap'])

// Public campaign vocabulary only. Free-form labels, search terms and click IDs
// may identify a person. Add new non-personal campaign names here before launch.
const campaignLabels = new Map([
  ['utm_source', new Set(['yandex', 'yandex_direct', 'vk', 'vk_ads', 'telegram', 'google', 'instagram', 'facebook', 'youtube'])],
  ['utm_medium', new Set(['cpc', 'cpm', 'ppc', 'paid', 'paid_social', 'social', 'display', 'referral', 'email'])],
  ['utm_campaign', new Set(['brand', 'launch', 'search', 'display', 'retargeting', 'cof', 'cof_board', 'onboarding'])],
  ['utm_content', new Set(['text', 'banner', 'video', 'post', 'story', 'carousel'])],
  ['utm_term', new Set(['cof', 'cof_board', 'planner', 'tasks', 'habits'])],
])

function isCampaignLanding(): boolean {
  if (location.pathname !== '/' || !location.search || location.hash) return false
  const seen = new Set<string>()
  for (const pair of location.search.slice(1).split('&')) {
    const [key, value, ...rest] = pair.split('=')
    if (!key || !value || rest.length || seen.has(key) || !campaignLabels.get(key)?.has(value)) return false
    seen.add(key)
  }
  return seen.has('utm_source')
}

function registrationPage(url: URL): boolean {
  if (url.hash || url.origin !== location.origin) return false
  if (url.pathname === '/register') return !url.search || url.search === '?mode=register'
  return url.pathname === '/auth' && url.search === '?mode=register&form=open'
}

export function isAnalyticsPage(): boolean {
  if (!import.meta.client || !allowedPaths.has(location.pathname)) return false
  if (location.search && !isCampaignLanding()) return false
  if (location.hash && !(location.pathname === '/privacy' && location.hash === '#analytics')) return false
  if (!document.referrer) return true
  try {
    const referrer = new URL(document.referrer)
    return registrationPage(referrer) || (allowedPaths.has(referrer.pathname) && !referrer.search && !referrer.hash)
  } catch {
    return false
  }
}

export function isYandexMetrikaInitialized(): boolean {
  return initialized && isAnalyticsPage()
}

export function initYandexMetrika(): void {
  if (!isAnalyticsPage() || initialized) return
  initialized = true

  if (!window.ym) {
    const queue: YmQueue = Object.assign(
      (...args: unknown[]) => {
        queue.a.push(args)
      },
      { a: [] as unknown[][], l: 1 * Date.now() }
    )
    pendingQueue = queue
    window.ym = queue
  }

  if (!document.querySelector(`script[src="${YANDEX_METRIKA_TAG_URL}"]`)) {
    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.src = YANDEX_METRIKA_TAG_URL
    script.onload = () => { pendingQueue = undefined }
    script.onerror = () => {
      stopYandexMetrika()
      script.remove()
    }
    ;(document.head || document.documentElement).appendChild(script)
  }

  window.ym(YANDEX_METRIKA_ID, 'init', {
    defer: true,
    webvisor: false,
    clickmap: false,
    accurateTrackBounce: false,
    trackLinks: false,
    sendTitle: false,
  })
  lastPagePath = location.pathname
  window.ym(YANDEX_METRIKA_ID, 'hit', location.origin + location.pathname, {
    referer: location.origin,
    title: 'COF Board',
  })
}

// Only public, allowlisted SPA transitions are counted. The existing app
// initialization/registration policy is untouched; no new private page hits.
export function trackPublicMetrikaPage(): void {
  if (!isYandexMetrikaInitialized() || !window.ym) return
  const path = location.pathname
  if (path === lastPagePath) return
  lastPagePath = path
  if (path === '/app') return
  window.ym(YANDEX_METRIKA_ID, 'hit', location.origin + path, {
    referer: location.origin,
    title: 'COF Board',
  })
}

export function stopYandexMetrika(): void {
  if (!initialized) return
  initialized = false
  lastPagePath = undefined
  if (pendingQueue) {
    // Revocation during a slow download must cancel the queued init, hit and goals.
    pendingQueue.a.length = 0
    return
  }
  window.ym?.(YANDEX_METRIKA_ID, 'destruct')
}
