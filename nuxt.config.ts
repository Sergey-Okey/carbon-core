
const cspPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "manifest-src 'self'",
  "img-src 'self' data: blob: https://mc.yandex.ru https://avatars.yandex.net https://upload.wikimedia.org",
  "media-src 'self' blob: https://upload.wikimedia.org",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://challenges.cloudflare.com https://mc.yandex.ru",
  "connect-src 'self' https://challenges.cloudflare.com https://mc.yandex.ru",
  "frame-src https://challenges.cloudflare.com https://mc.yandex.ru",
  "worker-src 'self' blob:",
].join('; ')

const cspHeader = process.env.NUXT_SECURITY_CSP_ENFORCE === '1'
  ? 'content-security-policy'
  : 'content-security-policy-report-only'

const appShellHeaders = {
  [cspHeader]: cspPolicy,
  'x-robots-tag': 'noindex, nofollow',
}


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
  hooks: {
    'nitro:build:before'(nitro: any) {
      const stamp = () => new Date().toISOString().slice(11, 23)
      const log = (name: string, extra = '') =>
        console.log(`[startup ${stamp()}] ${name}${extra ? ' ' + extra : ''}`)
      log('nitro:build:before')
      nitro.hooks.hook('rollup:before', (_nitro: any, config: any) => {
        log('nitro:rollup:before')
        const wrapPlugin = (plugin: any) => {
          if (!plugin || plugin.__timed) return plugin
          const timed = { ...plugin, __timed: true }
          for (const hookName of Object.keys(plugin)) {
            if (hookName === 'name' || typeof plugin[hookName] !== 'function') continue
            if (!/^(resolveId|load|transform|buildStart|buildEnd|generateBundle|renderStart|writeBundle)$/.test(hookName)) continue
            const fn = plugin[hookName]
            timed[hookName] = function (this: any, ...args: any[]) {
              const s = performance.now()
              const done = () => {
                const ms = performance.now() - s
                if (ms > 300) log(`rollup:${hookName}:${plugin.name}`, `${ms.toFixed(0)}ms`)
              }
              const res = fn.apply(this, args)
              if (res && typeof res.then === 'function') return res.finally(done)
              done()
              return res
            }
          }
          return timed
        }
        config.plugins = (config.plugins || []).map(wrapPlugin)
        config.plugins.push({
          name: 'startup-timing',
          buildStart() { log('rollup buildStart') },
          buildEnd() { log('rollup buildEnd') },
          renderStart() { log('rollup renderStart') },
          generateBundle() { log('rollup generateBundle') },
          writeBundle() { log('rollup writeBundle') },
        })
        log('rollup plugins', `count=${config.plugins.length} input=${JSON.stringify(config.input)}`)
      })
      nitro.hooks.hook('compiled', () => log('nitro:compiled'))
    },
    'build:done'() {
      console.log(`[startup ${new Date().toISOString().slice(11, 23)}] build:done`)
    },
  },
  devServer: { host: 'localhost', port: 3000 },
  experimental: { appManifest: false, viteEnvironmentApi: true, payloadExtraction: false },
  components: [
    { path: '~/components', pathPrefix: false },
  ],
  modules: [
    '@pinia/nuxt',
    '@vueuse/nuxt',
    '@vueuse/motion',
    'v-gsap-nuxt',
    'nuxt-lenis',
  ],
  css: ['~/assets/styles/fonts.scss', '~/assets/styles/reset.scss', '~/assets/styles/global.scss', '~/assets/styles/slots.scss'],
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
    subscriptionOwnerAccountId: '',
    robokassaHostedEnabled: '',
    robokassaHostedCheckoutUrl: '',
    robokassaHostedKnownPlanIds: '',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpUser: process.env.SMTP_USER || '',
    smtpPassword: process.env.SMTP_PASSWORD || '',
    smtpFrom: process.env.SMTP_FROM || '',
    smtpApiKey: process.env.SMTP_API_KEY || '',
    smtpApiUrl: process.env.SMTP_API_URL || 'https://api.smtp.bz/v1/smtp/send',
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || '',
    public: {
      platformCourseEnabled: '1', // Approved onboarding; set NUXT_PUBLIC_PLATFORM_COURSE_ENABLED=0 to pause new onboarding.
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
    '/': {
      ssr: true,
      prerender: true,
      headers: {
        [cspHeader]: cspPolicy,
      },
    },
    '/onboarding': { redirect: { to: '/', statusCode: 301 } },
    '/roadmap': { ssr: true, prerender: true },
    '/support': { ssr: true, prerender: true },
    '/privacy': { ssr: true, prerender: true },
    '/terms': { ssr: true, prerender: true },
    '/subscription': { ssr: true, prerender: true },

    '/app': { headers: appShellHeaders },
    '/promo-motion': { headers: appShellHeaders },
    '/profile': { headers: appShellHeaders },
    '/auth': { headers: appShellHeaders },
    '/register': { headers: appShellHeaders },
    '/admin': { headers: appShellHeaders },
    '/errordocs/**': { headers: appShellHeaders },
  },
  vite: {
    
    
    server: {
      watch: {
        ignored: [
          '**/*.tmpdir/**',
          '**/.build-temp/**',
          '**/test-results/**',
          '**/.tasks/**',
          '**/.codex/**',
          '**/.agents/**',
          '**/exports/**',
          '**/.git/**',
          '**/.nuxt/**',
          '**/.output/**',
        ],
      },
    },
    optimizeDeps: {
      include: [
        '@vue-flow/core',
        '@vue-flow/background',
        'dagre',
        'pinia-plugin-persistedstate',
        'uuid',
      ],
      exclude: [
        'lucide-vue-next',
        '@tabler/icons-vue',
        '@phosphor-icons/vue',
      ],
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData:
            '@use "~/assets/styles/mixins.scss" as *;',
        },
      },
    },
  },
  typescript: { strict: true, typeCheck: false },
  ssr: true,
  spaLoadingTemplate: true,
  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'COF Board — цели, задачи, привычки и календарь',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        {
          name: 'description',
          content:
            'COF Board помогает управлять задачами, привычками, целями и календарём.',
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
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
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
