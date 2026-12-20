import assert from 'node:assert/strict'
import { access, readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const SITE = 'https://cof-board.com'

const INDEXABLE_PAGES = {
  'pages/roadmap.vue': {
    path: '/roadmap',
    title: 'План развития',
    description: 'Путь COF Board: доски, привычки, календарь, аналитика, облако и совместная работа.',
  },
  'pages/index.vue': {
    path: '/',
    title: 'COF Board — цели и задачи на доске',
    description:
      'Опишите цель одной фразой — COF Board разложит её на этапы и задачи. Доска, привычки, календарь и аналитика. Демо без регистрации.',
  },
  'pages/privacy.vue': {
    path: '/privacy',
    title: 'Политика конфиденциальности',
    description: 'Обработка, хранение, экспорт и удаление данных в COF Board по 152-ФЗ.',
  },
  'pages/terms.vue': {
    path: '/terms',
    title: 'Условия использования, оферта и возврат',
    description:
      'Публичная оферта COF Board, правила оплаты подписки, условия возврата, безопасность аккаунта и обработка данных пользователя.',
  },
  'pages/support.vue': {
    path: '/support',
    title: 'Поддержка',
    description: 'Помощь с COF Board, аккаунтом и запросами по данным.',
  },
  'pages/subscription.vue': {
    path: '/subscription',
    title: 'Тарифы и подписка',
    description: 'Бесплатный тариф и полный доступ COF Board.',
  },
}

const publicRoutes = Object.values(INDEXABLE_PAGES).map((page) => page.path)

const NOINDEX_PAGES = {
  'pages/app.vue': {
    path: '/app',
    title: 'Приложение COF Board',
    description: 'Личное пространство COF Board.',
  },
  'pages/profile.vue': {
    path: '/profile',
    title: 'Профиль',
    description: 'Профиль и прогресс пользователя COF Board.',
  },
}

const AUTH_NOINDEX_PAGES = {
  'pages/auth.vue': {
    path: '/auth',
    title: 'Вход',
    description: 'Вход в личное пространство COF Board.',
  },
  'pages/register.vue': {
    path: '/register',
    title: 'Регистрация',
    description: 'Создание профиля COF Board.',
  },
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function extractLocs(sitemap) {
  return [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort()
}

test('приложение отдаёт X-Robots-Tag, а публичные страницы — нет', async () => {
  const config = await read('nuxt.config.ts')

  assert.match(
    config,
    /appShellHeaders = \{[\s\S]{0,200}'x-robots-tag':\s*'noindex, nofollow'/,
    'запрет индексации собран в один объект заголовков'
  )

  for (const route of ['/app', '/promo-motion', '/profile', '/auth', '/register', '/admin', '/errordocs/**']) {
    assert.match(
      config,
      new RegExp(`'${route.replace(/\//g, '\\/').replace(/\*\*/g, '\\*\\*')}': \\{ headers: appShellHeaders \\}`),
      `${route} должен отдавать X-Robots-Tag`
    )
  }

  const appShellBlock = config.slice(config.indexOf('appShellHeaders ='))
  for (const route of publicRoutes) {
    assert.equal(
      appShellBlock.includes(`'${route}': { headers: appShellHeaders }`),
      false,
      `${route} не должен закрываться от индексации`
    )
  }
})

test('robots.txt allows crawling and points to the production sitemap', async () => {
  const robots = await read('public/robots.txt')
  assert.match(robots, /User-agent:\s*\*/)
  assert.match(robots, /Allow:\s*\//)
  assert.match(robots, new RegExp(`Sitemap:\\s*${escapeRegExp(`${SITE}/sitemap.xml`)}`))
  assert.equal(/^Disallow:\s*\/\s*$/m.test(robots), false)
  assert.doesNotMatch(robots, /localhost|127\.0\.0\.1/)
  assert.doesNotMatch(robots, /^Host:/im)
})

test('robots.txt closes service routes but keeps every indexable page open', async () => {
  const robots = await read('public/robots.txt')
  for (const closed of ['/api/', '/profile', '/auth', '/register', '/errordocs/']) {
    assert.match(
      robots,
      new RegExp(`^Disallow:\\s*${escapeRegExp(closed)}\\s*$`, 'm'),
      `${closed} must be disallowed`
    )
  }

  for (const page of Object.values(INDEXABLE_PAGES)) {
    assert.equal(
      new RegExp(`^Disallow:\\s*${escapeRegExp(page.path)}\\s*$`, 'm').test(robots),
      false,
      `${page.path} must stay crawlable`
    )
  }
})

test('sitemap lists only HTTPS indexable marketing and trust URLs', async () => {
  const sitemap = await read('public/sitemap.xml')
  assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/)
  assert.doesNotMatch(sitemap, /localhost|127\.0\.0\.1/)
  assert.doesNotMatch(sitemap, /<loc>http:\/\//)

  const locs = extractLocs(sitemap)
  const expected = Object.values(INDEXABLE_PAGES)
    .map((page) => `${SITE}${page.path}`)
    .sort()

  assert.deepEqual(locs, expected)

  const lastmods = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1])
  assert.equal(lastmods.length, locs.length)
  for (const stamp of lastmods) {
    assert.match(stamp, /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(Number.isNaN(Date.parse(stamp)), false, `${stamp} is not a date`)
  }

  for (const banned of [`${SITE}/app`, `${SITE}/auth`, `${SITE}/register`, `${SITE}/profile`]) {
    assert.equal(locs.includes(banned), false, `${banned} must stay out of sitemap`)
  }
})

test('favicon, apple-ready icons, and PWA manifest assets exist and are wired', async () => {
  for (const file of ['public/app.ico', 'public/favicon.svg', 'public/site.webmanifest']) {
    await access(join(root, file))
  }

  const favicon = await read('public/favicon.svg')
  assert.match(favicon, /^<svg[\s>]/i)

  const manifest = JSON.parse(await read('public/site.webmanifest'))
  assert.equal(manifest.name, 'COF Board')
  assert.equal(manifest.short_name, 'COF')
  assert.equal(manifest.start_url, '/app')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.theme_color, '#121212')
  assert.equal(manifest.background_color, '#121212')
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2)
  assert.match(manifest.description || '', /задач|привычк|цел/i)

  const config = await read('nuxt.config.ts')
  assert.match(config, /href: '\/app\.ico'/)
  assert.match(config, /href: '\/favicon\.svg'/)
  assert.match(config, /href: '\/site\.webmanifest'/)
})

test('nuxt app.head sets Russian lang, titles, description, social cards, and theme', async () => {
  const config = await read('nuxt.config.ts')
  assert.match(config, /htmlAttrs:\s*\{\s*lang:\s*'ru'\s*\}/)
  assert.match(config, /title:\s*'COF Board — цели, задачи, привычки и календарь'/)
  assert.match(config, /charset:\s*'utf-8'/)
  assert.match(config, /viewport-fit=cover/)
  assert.match(config, /COF Board помогает управлять задачами/)
  assert.match(config, /property: 'og:type',\s*content: 'website'/)
  assert.match(config, /property: 'og:site_name',\s*content: 'COF Board'/)
  assert.match(config, /property: 'og:locale',\s*content: 'ru_RU'/)
  assert.match(config, /property: 'og:url',\s*content: 'https:\/\/cof-board\.com\/'/)
  assert.match(
    config,
    /property: 'og:image',\s*content: 'https:\/\/cof-board\.com\/images\/og\/cof-board-1200x630\.jpg'/
  )
  assert.match(config, /property: 'og:image:width',\s*content: '1200'/)
  assert.match(config, /property: 'og:image:height',\s*content: '630'/)
  assert.match(config, /property: 'og:image:alt'/)
  assert.match(config, /name: 'twitter:card',\s*content: 'summary_large_image'/)
  assert.match(
    config,
    /name: 'twitter:image',\s*content: 'https:\/\/cof-board\.com\/images\/og\/cof-board-1200x630\.jpg'/
  )
  assert.match(config, /name: 'theme-color',\s*content: '#121212'/)
})

test('app.vue never doubles the brand in a page title', async () => {
  const app = await read('app.vue')
  const config = await read('nuxt.config.ts')
  assert.match(app, /useHead\(\{[\s\S]{0,400}?titleTemplate:\s*\(title\)\s*=>/)
  assert.match(app, /\/cof board\|core of life\/i\.test\(title\)/)
  assert.doesNotMatch(config, /^\s*titleTemplate:/m)
})

test('public pages render exactly one brand in the title', async () => {
  const withBrand = (title) =>
    /cof board|core of life/i.test(title) ? title : `${title} · COF Board`

  for (const [file, meta] of Object.entries(INDEXABLE_PAGES)) {
    const source = await read(file)
    const [, title] = source.match(/title:\s*'([^']+)'/) ?? []
    assert.ok(title, `${file} must declare a title`)

    const rendered = withBrand(title)
    const brandHits = (rendered.match(/cof board|core of life/gi) ?? []).length
    assert.equal(brandHits, 1, `${file} renders "${rendered}" with ${brandHits} brands`)
    assert.equal(/\bCOF\b.*\bCOF\b/i.test(rendered), false, `${file} doubles the brand`)
    assert.equal(meta.title, title, `${file} title drifted from the contract`)
  }
})

test('у публичных страниц есть canonical, у приложения — нет', async () => {
  const app = await read('app.vue')

  assert.match(
    app,
    /PUBLIC_ROUTES = new Set\(\['\/', '\/roadmap', '\/support', '\/privacy', '\/terms', '\/subscription'\]\)/,
    'canonical выдаётся только публичным маршрутам'
  )
  assert.match(app, /rel: 'canonical'/, 'canonical присутствует в разметке')
  assert.match(app, /const SITE_URL = 'https:\/\/cof-board\.com'/, 'canonical ведёт на канонический хост')

  const listMatch = app.match(/PUBLIC_ROUTES = new Set\(\[([^\]]+)\]\)/)
  assert.ok(listMatch, 'список публичных маршрутов не найден')
  const listed = listMatch[1].split(',').map((item) => item.trim().replace(/^'|'$/g, ''))
  assert.deepEqual(
    listed.sort(),
    [...publicRoutes].sort(),
    'canonical должны получать все публичные маршруты'
  )
})

test('the public routes are SSR-rendered and prerendered, the app stays SPA', async () => {
  const config = await read('nuxt.config.ts')
  assert.match(config, /^\s*ssr:\s*true,\s*$/m)
  assert.match(config, /'\/\*\*':\s*\{\s*ssr:\s*false,/)

  for (const route of publicRoutes) {
    const start = config.indexOf(`'${route}':`)
    const nextRule = config.indexOf("\n    '/", start + route.length + 4)
    const rule = config.slice(start, nextRule === -1 ? undefined : nextRule)
    assert.match(rule, /ssr:\s*true/, `${route} must be SSR`)
    assert.match(rule, /prerender:\s*true/, `${route} must be prerendered`)
  }

  for (const route of ['/profile', '/auth', '/register']) {
    assert.equal(config.includes(`'${route}': { ssr: true`), false, `${route} must stay SPA`)
  }

  assert.match(config, /'\/onboarding': \{ redirect: \{ to: '\/', statusCode: 301 \} \}/)
})

test('og:image exists on disk and is a 1200x630 JPEG', async () => {
  const file = join(root, 'public/images/og/cof-board-1200x630.jpg')
  const bytes = await readFile(file)
  assert.ok(bytes.length < 300 * 1024, `og:image weighs ${bytes.length} bytes`)
  assert.equal(bytes[0], 0xff)
  assert.equal(bytes[1], 0xd8)

  let offset = 2
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3]
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6]
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8]
      assert.equal(width, 1200)
      assert.equal(height, 630)
      return
    }
    offset += 2 + size
  }
  assert.fail('og:image has no JPEG start-of-frame marker')
})

test('indexable public pages declare title, description, and index,follow', async () => {
  for (const [file, meta] of Object.entries(INDEXABLE_PAGES)) {
    const source = await read(file)
    assert.match(source, /useSeoMeta\(\{/, `${file} missing useSeoMeta`)
    assert.match(
      source,
      new RegExp(`title:\\s*'${escapeRegExp(meta.title)}'`),
      `${file} title`
    )
    assert.match(source, new RegExp(escapeRegExp(meta.description)), `${file} description`)
    assert.match(source, /robots:\s*'index, follow'/, `${file} robots`)
    assert.match(source, /ogTitle:\s*'[^']+'/s, `${file} og:title`)
    assert.match(source, /ogDescription:\s*['"`][^'"]+/s, `${file} og:description`)
    assert.match(
      source,
      new RegExp(`ogUrl:\\s*'${escapeRegExp(`${SITE}${meta.path}`)}'`),
      `${file} ogUrl`
    )
  }
})

test('public internal links do not use rel=nofollow', async () => {
  for (const file of Object.keys(INDEXABLE_PAGES)) {
    const source = await read(file)
    assert.doesNotMatch(
      source,
      /<(?:NuxtLink|a)\b[^>]*\brel=["'][^"']*\bnofollow\b/i,
      `${file} must pass internal link signals`
    )
  }
})

test('app and profile pages stay noindex with title and description', async () => {
  for (const [file, meta] of Object.entries(NOINDEX_PAGES)) {
    const source = await read(file)
    assert.match(source, /useSeoMeta\(\{/, `${file} missing useSeoMeta`)
    assert.match(
      source,
      new RegExp(`title:\\s*'${escapeRegExp(meta.title)}'`),
      `${file} title`
    )
    assert.match(source, new RegExp(escapeRegExp(meta.description)), `${file} description`)
    assert.match(source, /robots:\s*'noindex, nofollow'/, `${file} robots`)
  }
})

test('auth routes keep noindex and share metadata for the active sign-in mode', async () => {
  for (const [file, meta] of Object.entries(AUTH_NOINDEX_PAGES)) {
    const source = await read(file)
    assert.match(source, /<AuthPanel mode="auto"\s*\/>/, `${meta.path} shares auth mode`)
    const head = source.match(/useSeoMeta\(\{([\s\S]*?)\}\)/)?.[1] ?? ''
    assert.match(head, /robots:\s*'noindex, nofollow'/, `${meta.path} robots`)
    assert.doesNotMatch(head, /(?:title|description)\s*:/, `${meta.path} must not override active-mode metadata`)
  }

  const auth = await read('components/auth/AuthPanel.vue')
  const head = auth.match(/useSeoMeta\(\{([\s\S]*?)\}\)/)?.[1] ?? ''
  const login = AUTH_NOINDEX_PAGES['pages/auth.vue']
  const register = AUTH_NOINDEX_PAGES['pages/register.vue']
  for (const field of ['title', 'description']) {
    assert.match(head, new RegExp(
      `${field}:\\s*\\(\\)\\s*=>\\s*isRegister\\.value\\s*\\?\\s*'${escapeRegExp(register[field])}'\\s*:\\s*'${escapeRegExp(login[field])}'`
    ), `auth ${field} follows the effective mode`)
  }
  assert.match(auth, /isRegister = computed\(\(\) => effectiveMode\.value === 'register'\)/)
  assert.match(auth, /return getQueryMode\(\) \?\?/)
  assert.match(auth, /const value = route\.query\.mode\s+return value === 'register' \|\| value === 'login' \? value : null/)
})

test('onboarding ships Open Graph tags and SoftwareApplication JSON-LD', async () => {
  const onboarding = await read('pages/index.vue')
  assert.match(onboarding, /ogTitle:\s*'COF Board — от цели до плана'/)
  assert.match(onboarding, /ogDescription:\s*'[^']*Собирайте цель, этапы и задачи на доске/)
  assert.doesNotMatch(onboarding, /желани/, 'SEO-копия не возвращается к «желанию»')
  assert.match(onboarding, /ogType:\s*'website'/)
  assert.match(onboarding, /twitterCard:\s*'summary_large_image'/)
  assert.match(onboarding, /ogUrl:\s*'https:\/\/cof-board\.com\/'/)
  assert.match(onboarding, /type:\s*'application\/ld\+json'/)
  assert.match(onboarding, /SoftwareApplication/)
  assert.match(onboarding, /ProductivityApplication/)
  assert.match(onboarding, /operatingSystem:\s*'Web'/)
  assert.match(onboarding, /@context': 'https:\/\/schema\.org'/)
})

test('yandex metrika is present (verification meta, counter id, CSP host) and posthog is gone', async () => {
  const app = await read('app.vue')
  const config = await read('nuxt.config.ts')
  const loader = await read('utils/yandexMetrika.ts')

  assert.match(app, /name: 'yandex-verification'/)
  assert.match(app, /14510841d1302b8d/)
  assert.doesNotMatch(app, /mc\.yandex\.ru|tag\.js/)

  assert.match(config, /https:\/\/mc\.yandex\.ru/)
  assert.match(loader, /YANDEX_METRIKA_ID = '111913443'/)
  assert.match(loader, /https:\/\/mc\.yandex\.ru\/metrika\/tag\.js\?id=/)

  for (const source of [app, config, loader]) {
    assert.doesNotMatch(source, /posthog/i)
  }
})

test('every top-level page declares useSeoMeta and errordocs stay noindex', async () => {
  const pageFiles = (await readdir(join(root, 'pages')))
    .filter((name) => name.endsWith('.vue'))
    .map((name) => `pages/${name}`)

  assert.deepEqual(
    pageFiles.sort(),
    [
      'pages/admin.vue',
      'pages/app.vue',
      'pages/auth.vue',
      'pages/index.vue',
      'pages/privacy.vue',
      'pages/profile.vue',
      'pages/promo-motion.vue',
      'pages/register.vue',
      'pages/roadmap.vue',
      'pages/subscription.vue',
      'pages/support.vue',
      'pages/terms.vue',
    ].sort()
  )

  for (const file of pageFiles) {
    const source = await read(file)
    assert.match(source, /useSeoMeta\(\{/, `${file} must declare SEO meta`)
  }


  assert.match(await read('pages/admin.vue'), /robots:\s*'noindex, nofollow'/)

  const errorDocs = (await readdir(join(root, 'pages/errordocs')))
    .filter((name) => name.endsWith('.vue'))
    .map((name) => `pages/errordocs/${name}`)

  assert.ok(errorDocs.length >= 6)
  for (const file of errorDocs) {
    const source = await read(file)
    assert.match(source, /useSeoMeta\(\{/, `${file} missing useSeoMeta`)
    assert.match(source, /robots:\s*'noindex, nofollow'/, `${file} must be noindex`)
  }
})

test('sitemap paths are a subset of indexable page routes', async () => {
  const sitemap = await read('public/sitemap.xml')
  const locs = extractLocs(sitemap)
  const indexablePaths = new Set(Object.values(INDEXABLE_PAGES).map((page) => page.path))

  for (const loc of locs) {
    assert.ok(loc.startsWith(SITE), `${loc} must use production origin`)
    const path = loc.slice(SITE.length) || '/'
    assert.ok(indexablePaths.has(path), `${path} is in sitemap but not marked indexable`)
  }
})

test('middleware public allowlist covers SEO trust and auth entry routes', async () => {
  const middleware = await read('middleware/entry.global.ts')
  for (const route of [...publicRoutes, '/auth', '/register']) {
    assert.match(middleware, new RegExp(escapeRegExp(route)))
  }
})

test('admin SEO report covers exactly the indexable routes', async () => {
  const report = await read('server/api/admin/seo.get.ts')
  const routes = report.match(/const ROUTES = \[([^\]]+)\] as const/)?.[1]
  assert.ok(routes)
  assert.deepEqual(routes.split(',').map((item) => item.trim().slice(1, -1)).sort(), [...publicRoutes].sort())
})
