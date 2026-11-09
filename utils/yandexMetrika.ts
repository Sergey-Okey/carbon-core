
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

export function isYandexMetrikaInitialized(): boolean {
  return initialized
}

export function initYandexMetrika(): void {
  if (!import.meta.client || initialized) return
  initialized = true

  if (!window.ym) {
    const queue: YmQueue = Object.assign(
      (...args: unknown[]) => {
        queue.a.push(args)
      },
      { a: [] as unknown[][], l: 1 * Date.now() }
    )
    window.ym = queue
  }

  if (!document.querySelector(`script[src="${YANDEX_METRIKA_TAG_URL}"]`)) {
    const script = document.createElement('script')
    script.async = true
    script.src = YANDEX_METRIKA_TAG_URL
    ;(document.head || document.documentElement).appendChild(script)
  }

  window.ym(YANDEX_METRIKA_ID, 'init', {
    webvisor: true,
    clickmap: true,
    accurateTrackBounce: true,
    trackLinks: true,
  })
}
