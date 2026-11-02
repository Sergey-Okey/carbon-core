
// Яндекс.Метрика (визиты, id 111913443) грузится на клиенте только после
// «Разрешить» в баннере согласия — plugins/metrika.client.ts. Разрешения в
// CSP ниже нужны для tag.js, beacon-запросов, watchdog-картинок и внутреннего
// iframe счётчика. Wildcard-ов нет: контрактный тест CSP их запрещает.
// Preconnect/dns-prefetch на mc.yandex.ru не ставим — любое соединение с
// счётчиком до согласия недопустимо.
const cspPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "manifest-src 'self'",
  // Аватары OAuth-входа через Яндекс: <img> с avatars.yandex.net/get-yapic/...
  // их формирует server/utils/oauth.ts; сетевых запросов к хосту нет.
  "img-src 'self' data: blob: https://mc.yandex.ru https://avatars.yandex.net",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  // Держим зеркалом prod-политики из deploy/nginx/snippets/cof-security-headers.conf:
  // 'wasm-unsafe-eval' blob: исторически добавлены под Метрику в prod (3a34fc5b),
  // расхождение ломает локальную проверку с NUXT_SECURITY_CSP_ENFORCE=1.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://challenges.cloudflare.com https://mc.yandex.ru",
  "connect-src 'self' https://challenges.cloudflare.com https://mc.yandex.ru",
  "frame-src https://challenges.cloudflare.com https://mc.yandex.ru",
  "worker-src 'self' blob:",
].join('; ')

const cspHeader = process.env.NUXT_SECURITY_CSP_ENFORCE === '1'
  ? 'content-security-policy'
  : 'content-security-policy-report-only'


const useLocalDatabase = process.env.COF_LOCAL_DB === '1'
const runtimeMode: 'local' | 'production' =
  process.env.DATABASE_DISABLED === '1' ||
  (process.env.NODE_ENV === 'development' && !useLocalDatabase)
    ? 'local'
    : 'production'

export default defineNuxtConfig({
  compatibilityDate: '2026-04-08',
  srcDir: '.',
  devtools: { enabled: process.env.NUXT_DEVTOOLS === 'true' },
  telemetry: false,
  devServer: { host: 'localhost', port: 3000 },
  // Payload инлайнится в HTML: клиент не запрашивает /<route>/_payload.json,
  // который иначе попадал под '/**': { ssr: false } и возвращал SPA-шелл HTML
  // вместо JSON (NUXT_E7002 на проде). Проверено в nuxt 4.6.2: loadPayload
  // возвращает null при payloadExtraction=false.
  experimental: { appManifest: false, viteEnvironmentApi: true, payloadExtraction: false },
  components: [
    { path: '~/components', pathPrefix: false },
  ],
  modules: ['@pinia/nuxt', '@vueuse/nuxt', '@vueuse/motion', 'v-gsap-nuxt', 'nuxt-lenis'],
  css: ['~/assets/styles/fonts.scss', '~/assets/styles/reset.scss', '~/assets/styles/global.scss'],
  runtimeConfig: {
    runtimeMode,
    databaseUrl: runtimeMode === 'local' ? '' : process.env.DATABASE_URL || '',
    authSessionSecret: process.env.AUTH_SESSION_SECRET || '',
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    yandexClientId: process.env.YANDEX_CLIENT_ID || '',
    yandexClientSecret: process.env.YANDEX_CLIENT_SECRET || '',
    robokassaPassword2: process.env.ROBOKASSA_PASSWORD_2 || '',
    robokassaHashAlgorithm: process.env.ROBOKASSA_HASH_ALGORITHM || 'md5',
    subscriptionDays: Number(process.env.SUBSCRIPTION_DAYS || 31),
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpUser: process.env.SMTP_USER || '',
    smtpPassword: process.env.SMTP_PASSWORD || '',
    smtpFrom: process.env.SMTP_FROM || '',
    smtpApiKey: process.env.SMTP_API_KEY || '',
    smtpApiUrl: process.env.SMTP_API_URL || 'https://api.smtp.bz/v1/smtp/send',
    aiEngine: process.env.AI_ENGINE || 'openai',
    openaiApiKey:
      process.env.NUXT_OPENAI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      '',
    openaiModel: process.env.OPENAI_MODEL || 'minimax/minimax-m2.7:free',
    openaiBaseUrl:
      process.env.OPENAI_BASE_URL ||
      process.env.OPENROUTER_PROXY_URL ||
      'https://openrouter.ai/api/v1',
    openrouterProxySecret: process.env.OPENROUTER_PROXY_SECRET || '',
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || '',
    public: {
      webAppUrl: process.env.NUXT_PUBLIC_WEB_APP_URL || '',
      turnstileSiteKey: process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY || '',
    },
  },
  routeRules: {
    '/**': {
      ssr: false,
      headers: {
        [cspHeader]: cspPolicy,
      },
    },
    '/api/**': {
      headers: {
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    },
    '/images/**': {
      headers: {
        'cache-control': 'public, max-age=86400',
      },
    },
    // Публичные страницы рендерятся на сервере и забираются в статик при
    // сборке: краулер видит текст и мета, а не пустой SPA-шелл. Приложение
    // (`/`) остаётся клиентским — там localStorage, доска и синхронизация.
    '/onboarding': { ssr: true, prerender: true },
    '/roadmap': { ssr: true, prerender: true },
    '/support': { ssr: true, prerender: true },
    '/privacy': { ssr: true, prerender: true },
    '/terms': { ssr: true, prerender: true },
  },
  vite: {
    
    
    server: {
      watch: {
        ignored: ['**/*.tmpdir/**', '**/.build-temp/**', '**/test-results/**'],
      },
    },
    optimizeDeps: {
      include: [
        '@vue-flow/core',
        '@vue-flow/background',
        'dagre',
        'lucide-vue-next',
        'pinia-plugin-persistedstate',
        'uuid',
      ],
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData:
            '@use "~/assets/styles/variables.scss" as *; @use "~/assets/styles/mixins.scss" as *;',
        },
      },
    },
  },
  typescript: { strict: true, typeCheck: false },
  // Глобальный флаг включает SSR-рендерер в сборке; режим конкретной страницы
  // задаёт `routeRules` ниже. Без этого `ssr: false` пререндер отдаёт пустой
  // `<div id="__nuxt">`, и краулер не видит ни текста, ни меты страницы.
  ssr: true,
  spaLoadingTemplate: true,
  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      // Фолбэк для маршрутов без собственного title (`/`, errordocs).
      // Функция-шаблон здесь невозможна: `app.head` сериализуется в конфиг,
      // а `titleTemplate`-функцию Nuxt принимает только из `useHead` —
      // она в app.vue, иначе бренд дублировался бы в заголовках страниц.
      title: 'COF Board — цели, задачи, привычки и фокус',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        {
          name: 'description',
          content:
            'COF Board помогает управлять задачами, привычками, целями и фокусом.',
        },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'COF Board' },
        { property: 'og:locale', content: 'ru_RU' },
        { property: 'og:url', content: 'https://cof-board.com/' },
        { property: 'og:image', content: 'https://cof-board.com/images/og/cof-board-1200x630.jpg' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        {
          property: 'og:image:alt',
          content: 'Доска целей COF Board: ветки, этапы и задачи на одном экране',
        },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:image', content: 'https://cof-board.com/images/og/cof-board-1200x630.jpg' },
        { name: 'theme-color', content: '#121212' },
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/app.ico' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
      script: [
        {
          innerHTML: `(() => {
try {
  const raw = localStorage.getItem('carbon-settings')
  if (!raw) return
  const settings = JSON.parse(raw)
  const root = document.documentElement
  const mode = settings.themeMode || settings.theme || 'dark'
  const minutes = (value) => {
    const parts = String(value || '00:00').split(':')
    return Number(parts[0] || 0) * 60 + Number(parts[1] || 0)
  }
  let theme = settings.theme || 'dark'
  if (mode === 'light' || mode === 'dark') theme = mode
  if (mode === 'system') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  if (mode === 'schedule') {
    const now = new Date()
    const current = now.getHours() * 60 + now.getMinutes()
    const light = minutes(settings.lightThemeFrom || '08:00')
    const dark = minutes(settings.darkThemeFrom || '20:00')
    theme = light < dark
      ? (current >= light && current < dark ? 'light' : 'dark')
      : (current >= light || current < dark ? 'light' : 'dark')
  }
  root.classList.toggle('light-theme', theme === 'light')
  root.classList.toggle('compact-ui', settings.uiDensity === 'compact')
  root.dataset.backgroundMode = settings.appBackgroundMode || 'default'
  root.dataset.backgroundIntensity = settings.backgroundIntensity || 'normal'
  if (settings.appBackgroundMode === 'image' && settings.customBackgroundImage) {
    root.style.setProperty('--custom-bg-image', 'url("' + settings.customBackgroundImage + '")')
  }
} catch {}
})()`,
        },
      ],
    },
  },
})
