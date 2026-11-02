// Загрузчик Яндекс.Метрики. Третий сетевой агент подключается только после
// явного «Разрешить» в баннере согласия: до этого здесь никто не вызывается —
// ни tag.js, ни cookies, ни preconnect (см. CSP в nuxt.config.ts).
// Счётчик регистрирует визиты; продуктовых событий в проекте больше нет —
// вызовов целей счётчика нет и здесь, намеренно.

// Идентификатор счётчика — публичное значение из админки Метрики, не секрет,
// поэтому константа в коде. Решение «константа vs env» оставлено за Цербером;
// если потребует env — меняется только эта строка и runtimeConfig.
export const YANDEX_METRIKA_ID = '111913443'

export const YANDEX_METRIKA_TAG_URL = `https://mc.yandex.ru/metrika/tag.js?id=${YANDEX_METRIKA_ID}`

// Очередь вызовов до загрузки tag.js: официальный stub копит arguments в `.a`
// и ставит метку времени `.l`, а tag.js разворачивает очередь в SDK.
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

// Идемпотентность: загрузка вызывается и при старте с уже принятым согласием,
// и в момент перехода pending/denied → granted (баннер, переключатель в
// настройках). Повтор не должен ни вставить второй <script>, ни сделать
// второй init — иначе Метрика задвоит визиты.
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

  // Флаги — как в историческом коде до 37c2f905; запрещённые исторические
  // опции (корзина, noscript-пиксель) не возвращаем. Init происходит только
  // на клиенте и только после согласия, поэтому ssr-флаг не ставим.
  window.ym(YANDEX_METRIKA_ID, 'init', {
    webvisor: true,
    clickmap: true,
    accurateTrackBounce: true,
    trackLinks: true,
  })
}
