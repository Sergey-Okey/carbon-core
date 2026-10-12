/**
 * Turnstile needs its own host for the widget script, frame and calls; Yandex
 * Metrika is the only other third party in the app shell. Inline script and style
 * stay allowed because the SPA bootstraps through inline tags — enforce only after
 * checking the report-only traffic (`NUXT_SECURITY_CSP_ENFORCE=1`).
 */
const cspPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "manifest-src 'self'",
  "img-src 'self' data: blob: https://mc.yandex.ru",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://mc.yandex.ru",
  "connect-src 'self' https://challenges.cloudflare.com https://mc.yandex.ru",
  "frame-src https://challenges.cloudflare.com https://mc.yandex.ru",
  "worker-src 'self' blob:",
].join('; ')

const cspHeader = process.env.NUXT_SECURITY_CSP_ENFORCE === '1'
  ? 'content-security-policy'
  : 'content-security-policy-report-only'

/**
 * Two runtime modes, one switch.
 *
 * - `production` — всё как всегда: Postgres, sync, аккаунты, общие доски, платежи.
 * - `local` — простой дев-сервер: базы нет, поэтому ничего не ждёт остановленный
 *   Postgres, облачные ручки отвечают 503, приложение живёт на данных устройства.
 *
 * `nuxt dev` даёт `local`, если явно не выставлен COF_LOCAL_DB=1.
 * DATABASE_DISABLED=1 принудительно включает `local` где угодно.
 * Прод (`NODE_ENV=production`) этим не задевается: сборка на VPS выставляет
 * NODE_ENV=production и подхватывает DATABASE_URL из .env.
 *
 * Всё остальное — rate-limit, origin-guard, лимиты тела, CSP, session-guard —
 * работает одинаково в обоих режимах. Режим меняет только облако и базу.
 */
const useLocalDatabase = process.env.COF_LOCAL_DB === '1'
const runtimeMode: 'local' | 'production' =
  process.env.DATABASE_DISABLED === '1' ||
  (process.env.NODE_ENV === 'development' && !useLocalDatabase)
    ? 'local'
    : 'production'

export default defineNuxtConfig({
  compatibilityDate: '2026-04-08',
  devtools: { enabled: process.env.NUXT_DEVTOOLS === 'true' },
  telemetry: false,
  devServer: { host: '0.0.0.0', port: 3000 },
  experimental: { appManifest: false, viteEnvironmentApi: true },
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
  },
  vite: {
    // Редакторы и агентные инструменты пишут файлы через временный каталог рядом
    // с целевым: watcher ловит на нём EBUSY и роняет дев-сервер в перезапуск.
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
  ssr: false,
  spaLoadingTemplate: true,
  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'Core of Life',
      titleTemplate: '%s · COF',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        {
          name: 'description',
          content:
            'Core of Life помогает управлять задачами, привычками, целями и фокусом.',
        },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Core of Life' },
        { name: 'twitter:card', content: 'summary' },
        { name: 'theme-color', content: '#121212' },
      ],
      link: [
        /**
         * Метрика — единственный сторонний origin, и грузится она на каждой
         * странице. Подсказку ставим в статичный HTML: тег tag.js появляется
         * только после гидрации, так что соединение успевает прогреться.
         * Без `crossorigin`: tag.js и хит-запросы идут без CORS.
         */
        { rel: 'preconnect', href: 'https://mc.yandex.ru' },
        { rel: 'dns-prefetch', href: 'https://mc.yandex.ru' },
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
