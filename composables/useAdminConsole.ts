import type { Component } from 'vue'
import FlaskConical from 'lucide-vue-next/dist/esm/icons/flask-conical.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import Server from 'lucide-vue-next/dist/esm/icons/server.js'
import ShieldCheck from 'lucide-vue-next/dist/esm/icons/shield-check.js'
import Users from 'lucide-vue-next/dist/esm/icons/users.js'

export type AdminView = 'loading' | 'auth' | 'setup' | 'panel'
export type AdminTab = 'overview' | 'people' | 'system' | 'quality' | 'security'
export type AdminTone = 'ok' | 'warn' | 'bad' | 'idle'
export type AdminState = 'loading' | 'error' | 'ready'

export type AdminSessionReply = {
  authenticated: boolean
  login: string | null
  setupRequired?: boolean
  setupEnabled?: boolean
}

export type Overview = {
  server: {
    ok: boolean
    uptimeSeconds: number
    node: string
    platform: string
    pid: number
    memoryRssMb: number
    memoryHeapMb: number
    databaseConfigured: boolean
    authConfigured: boolean
    databaseLatencyMs: number | null
    deploy: { ok: boolean; line: string | null }
    disk: { totalGb: number; freeGb: number; usedPercent: number | null } | null
    time: string
  }
  counts: {
    users: number
    syncStates: number
    notifications: number
    pushSubscriptions: number
    reminders: number
    admins: number
  }
  settings: {
    siteUrl: string
    version: string
    database: boolean
    auth: boolean
    setupTokenConfigured: boolean
    aiConfigured: boolean
    pushConfigured: boolean
    backupConfigured: boolean
    mailConfigured: boolean
    turnstileConfigured: boolean
  }
  infrastructure: {
    process: { loadavg: number[]; cpuCount: number; systemFreeGb: number; systemTotalGb: number }
    backups: {
      dir: string
      count: number
      latest: { name: string; sizeMb: number; at: string } | null
    } | null
    database: {
      totalMb: number
      tables: Array<{ name: string; rows: number; mb: number }>
    } | null
  }
  runbook: Array<{ title: string; text: string }>
}

export type AdminUser = {
  id: string
  email: string
  name: string
  provider: string
  createdAt: string
  lastLoginAt: string | null
}

export type UserStats = {
  days: number
  total: number
  verified: number
  new7: number
  new30: number
  active7: number
  byProvider: Array<{ provider: string; count: number }>
  signups: Array<{ date: string; count: number }>
  activity: Array<{ date: string; count: number }>
}

export type SeoPage = {
  path: string
  status: number
  bytes: number
  title: string
  description: string
  ogTitle: string
  ogImage: string
  canonical: string
  ok: boolean
}

export type SeoReport = {
  origin: string
  pages: SeoPage[]
  sitemap: { ok: boolean; urls: number; newest: string | null; oldest: string | null } | null
  robots: { ok: boolean; sitemapDeclared: boolean; disallowed: number } | null
  time: string
}

export type TestsReport = {
  available: boolean
  path: string
  generatedAt: string
  totalFiles: number
  totalCases: number
  oldest: string
  newest: string
  zones: Array<{ id: string; label: string; files: number; cases: number }>
  newestFiles: Array<{ path: string; cases: number; bytes: number; updated: string }>
  runs?: Array<{
    at: string
    ok: boolean
    tests: number
    pass: number
    fail: number
    skipped: number
    durationMs: number
  }>
}

export type SecurityReport = {
  accounts: {
    total: number
    unverified: number
    oauthOnly: number
    sessionsRevoked: number
    staleLogins: number
    neverLoggedIn: number
  }
  resets: { total: number; used: number; expired: number; last30: number } | null
  headers: Array<{ name: string; present: boolean; value: string }> | null
  checkedAt: string
}

export type SummaryItem = {
  id: string
  label: string
  value: string | number
  note?: string
  tone?: AdminTone
}

export type RowItem = {
  id: string
  label: string
  value: string | number
  note?: string
  tone?: AdminTone
  progress?: number
  action?: boolean
}

export type AttentionItem = {
  id: string
  tone: 'bad' | 'warn' | 'info' | 'ok'
  title: string
  detail: string
  tab: AdminTab | ''
}

export type HardwareRow = {
  id: string
  label: string
  value: string
  note: string
  tone: AdminTone
  progress?: number
}

export type AdminSectionItem = { id: AdminTab; label: string; icon: Component }

export const adminSections: AdminSectionItem[] = [
  { id: 'overview', label: 'Обзор', icon: LayoutGrid },
  { id: 'people', label: 'Люди', icon: Users },
  { id: 'system', label: 'Система', icon: Server },
  { id: 'quality', label: 'Качество', icon: FlaskConical },
  { id: 'security', label: 'Безопасность', icon: ShieldCheck },
]

const attentionLabels: Record<AttentionItem['tone'], string> = {
  bad: 'критично',
  warn: 'внимание',
  info: 'инфо',
  ok: 'норма',
}

export function attentionToneLabel(tone: AttentionItem['tone']): string {
  return attentionLabels[tone]
}

export function adminErrorText(value: unknown): string {
  const source = value as { data?: { statusMessage?: string }; statusMessage?: string; message?: string }
  return (
    source?.data?.statusMessage ||
    source?.statusMessage ||
    source?.message ||
    'Действие не выполнилось. Обновите страницу.'
  )
}

export function formatAdminDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
}

export function adminShare(part: number, total: number): number {
  if (!total) return 0
  return Math.round((part / total) * 100)
}

export function useAdminConsole() {
  const view = ref<AdminView>('loading')
  const tab = ref<AdminTab>('overview')
  const busy = ref(false)
  const error = ref('')
  const sessionLogin = ref('')
  const lastUpdatedAt = ref<Date | null>(null)
  const autoRefresh = ref(true)

  const overview = ref<Overview | null>(null)
  const users = ref<AdminUser[]>([])
  const stats = ref<UserStats | null>(null)
  const statsLoading = ref(false)
  const statsError = ref('')
  const seo = ref<SeoReport | null>(null)
  const seoLoading = ref(false)
  const seoError = ref('')
  const tests = ref<TestsReport | null>(null)
  const testsLoading = ref(false)
  const testsError = ref('')
  const security = ref<SecurityReport | null>(null)
  const securityLoading = ref(false)
  const securityError = ref('')

  const form = reactive({ login: 'serge', password: '', setupToken: '', confirm: '' })

  const uptimeLabel = computed(() => {
    const seconds = overview.value?.server.uptimeSeconds || 0
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    if (days) return `${days} д ${hours} ч`
    if (hours) return `${hours} ч ${minutes} мин`
    return `${minutes} мин`
  })

  function backupAgo(at: string): string {
    const time = new Date(at).getTime()
    if (Number.isNaN(time)) return 'есть'
    const hours = Math.floor((Date.now() - time) / 3600000)
    if (hours < 1) return 'меньше часа назад'
    if (hours < 48) return `${hours} ч назад`
    return formatAdminDate(at)
  }

  const statsState = computed<AdminState>(() => {
    if (statsLoading.value) return 'loading'
    if (statsError.value) return 'error'
    return 'ready'
  })

  const seoState = computed<AdminState>(() => {
    if (seoLoading.value) return 'loading'
    if (seoError.value) return 'error'
    return 'ready'
  })

  const securityState = computed<AdminState>(() => {
    if (securityLoading.value) return 'loading'
    if (securityError.value) return 'error'
    return 'ready'
  })

  const testsState = computed<'ready' | 'error' | 'empty'>(() => {
    if (testsError.value) return 'error'
    if (!tests.value?.available) return 'empty'
    return 'ready'
  })

  const hardwareRows = computed<HardwareRow[]>(() => {
    const data = overview.value
    if (!data) return []
    const process = data.infrastructure?.process
    const latest = data.infrastructure?.backups?.latest ?? null
    const disk = data.server.disk
    const load = process?.loadavg[0] ?? 0
    const cores = process?.cpuCount ?? 1
    const used = disk?.usedPercent ?? null
    const diskTone: AdminTone = used != null && used > 85 ? 'bad' : used != null && used > 70 ? 'warn' : 'ok'
    const backupAge = latest ? (Date.now() - new Date(latest.at).getTime()) / 3600000 : null
    const backupTone: AdminTone = !latest ? 'bad' : backupAge != null && backupAge > 48 ? 'warn' : 'ok'
    return [
      {
        id: 'process',
        label: 'Процесс',
        value: uptimeLabel.value,
        note: `pid ${data.server.pid}, ${data.server.platform}`,
        tone: data.server.ok ? 'ok' : 'bad',
      },
      {
        id: 'memory',
        label: 'Память',
        value: `${data.server.memoryRssMb} МБ`,
        note: `heap ${data.server.memoryHeapMb} МБ`,
        tone: data.server.memoryRssMb > 900 ? 'warn' : 'ok',
      },
      {
        id: 'load',
        label: 'Нагрузка',
        value: `${load} / ${cores}`,
        note: `ядер ${cores}`,
        tone: load > cores ? 'warn' : 'ok',
      },
      {
        id: 'disk',
        label: 'Диск',
        value: used != null ? `занято ${used}%` : '—',
        note: disk ? `свободно ${disk.freeGb} из ${disk.totalGb} ГБ` : 'нет данных',
        tone: diskTone,
        progress: used != null ? Math.min(100, Math.max(0, used)) : undefined,
      },
      {
        id: 'backup',
        label: 'Бэкап',
        value: latest ? backupAgo(latest.at) : 'Бэкапов нет',
        note: latest ? `${latest.name}, ${latest.sizeMb} МБ` : 'файлов нет',
        tone: backupTone,
      },
    ]
  })

  const userStripItems = computed<SummaryItem[]>(() => {
    const data = stats.value
    if (!data) return []
    return [
      {
        id: 'total',
        label: 'Всего аккаунтов',
        value: data.total,
        note: `подтвердили ${data.verified}`,
        tone: data.total > 0 ? 'ok' : 'idle',
      },
      {
        id: 'new7',
        label: 'Новые за 7 дней',
        value: data.new7,
        note: `за 30 дней ${data.new30}`,
        tone: data.new7 > 0 ? 'ok' : 'idle',
      },
      {
        id: 'active7',
        label: 'Активные за 7 дней',
        value: data.active7,
        note: `${adminShare(data.active7, data.total)}% от всех`,
        tone: data.active7 > 0 ? 'ok' : 'warn',
      },
      {
        id: 'verified',
        label: 'Подтвердили почту',
        value: data.verified,
        note: `${adminShare(data.verified, data.total)}% от всех`,
        tone: adminShare(data.verified, data.total) >= 50 ? 'ok' : 'warn',
      },
    ]
  })

  const overviewMetrics = computed<SummaryItem[]>(() => {
    const data = stats.value
    const counts = overview.value?.counts
    return [
      { id: 'users', label: 'Пользователи', value: data?.total ?? counts?.users ?? '—' },
      { id: 'active7', label: 'Активные 7д', value: data?.active7 ?? '—' },
      { id: 'new30', label: 'Новые 30д', value: data?.new30 ?? '—' },
      {
        id: 'unverified',
        label: 'Неподтверждённые',
        value: data ? Math.max(0, data.total - data.verified) : '—',
        tone: data && data.total > 0 && adminShare(data.total - data.verified, data.total) > 20 ? 'warn' : undefined,
      },
    ]
  })

  const attentionItems = computed<AttentionItem[]>(() => {
    const data = overview.value
    if (!data) return []
    const items: AttentionItem[] = []

    if (!data.server.ok) {
      items.push({
        id: 'server',
        tone: 'bad',
        title: 'Сервер не отвечает',
        detail: data.server.platform,
        tab: 'system',
      })
    }

    const usedPercent = data.server.disk?.usedPercent
    if (usedPercent != null && usedPercent > 85) {
      items.push({ id: 'disk', tone: 'bad', title: 'Диск почти полон', detail: `занято ${usedPercent}%`, tab: 'system' })
    } else if (usedPercent != null && usedPercent > 70) {
      items.push({ id: 'disk', tone: 'warn', title: 'Диск заполняется', detail: `занято ${usedPercent}%`, tab: 'system' })
    }

    const backup = data.infrastructure.backups?.latest ?? null
    if (!backup) {
      items.push({ id: 'backup', tone: 'warn', title: 'Бэкапов нет', detail: 'Резервные копии не найдены', tab: 'system' })
    } else {
      const age = Date.now() - new Date(backup.at).getTime()
      if (!Number.isFinite(age) || age > 48 * 3600 * 1000) {
        items.push({
          id: 'backup',
          tone: 'warn',
          title: 'Бэкап устарел',
          detail: `последний ${formatAdminDate(backup.at)}`,
          tab: 'system',
        })
      }
    }

    const statsData = stats.value
    if (statsData && statsData.total > 0) {
      const unverified = statsData.total - statsData.verified
      if (adminShare(unverified, statsData.total) > 20) {
        items.push({
          id: 'unverified',
          tone: 'info',
          title: 'Много неподтверждённых почт',
          detail: `${unverified} из ${statsData.total}`,
          tab: 'people',
        })
      }
    }

    const lastRun = tests.value?.runs?.[0]
    if (lastRun && !lastRun.ok) {
      items.push({ id: 'tests', tone: 'bad', title: 'Тесты красные', detail: `провалов ${lastRun.fail}`, tab: 'quality' })
    }

    const headers = security.value?.headers
    if (headers && headers.some((item) => !item.present)) {
      const missing = headers.filter((item) => !item.present).map((item) => item.name)
      items.push({
        id: 'headers',
        tone: 'warn',
        title: 'Не хватает заголовков безопасности',
        detail: missing.join(', '),
        tab: 'security',
      })
    }

    if (data.server.memoryRssMb > 900) {
      items.push({ id: 'memory', tone: 'warn', title: 'Память растёт', detail: `RSS ${data.server.memoryRssMb} МБ`, tab: 'system' })
    }

    if (!items.length) {
      items.push({ id: 'ok', tone: 'ok', title: 'Всё в норме', detail: 'Критичных отклонений нет', tab: '' })
    }

    return items
  })

  const recentUsers = computed(() => users.value.slice(0, 5))

  const providerRows = computed(() => stats.value?.byProvider ?? [])

  const tableRows = computed(() => overview.value?.infrastructure?.database?.tables ?? [])

  const tableState = computed<'ready' | 'empty'>(() => (tableRows.value.length ? 'ready' : 'empty'))

  const tableSubtitle = computed(() => {
    const database = overview.value?.infrastructure?.database
    if (!database) return 'база не подключена'
    return `${database.totalMb} МБ, ${database.tables.length} таблиц`
  })

  const counterRows = computed<RowItem[]>(() => {
    const counts = overview.value?.counts
    if (!counts) return []
    return [
      { id: 'users', label: 'Пользователи', value: counts.users },
      { id: 'sync', label: 'Синхронизации', value: counts.syncStates },
      { id: 'notify', label: 'Уведомления', value: counts.notifications },
      { id: 'push', label: 'Push-подписки', value: counts.pushSubscriptions },
      { id: 'reminders', label: 'Напоминания', value: counts.reminders },
      { id: 'admins', label: 'Админы', value: counts.admins },
    ]
  })

  const serviceRows = computed<RowItem[]>(() => {
    const settings = overview.value?.settings
    if (!settings) return []
    const row = (id: string, label: string, ok: boolean, okText: string, noText: string, note: string): RowItem => ({
      id,
      label,
      value: ok ? okText : noText,
      note,
      tone: ok ? 'ok' : 'warn',
    })
    return [
      row('db', 'PostgreSQL', settings.database, 'подключён', 'не настроен', 'аккаунты, задачи, синхронизация'),
      row('auth', 'Авторизация', settings.auth, 'работает', 'нет таблиц', 'пароль, OAuth, отзыв сессий'),
      row('mail', 'Почта', settings.mailConfigured, 'настроена', 'нет ключей', 'подтверждение адреса, сброс пароля'),
      row('turnstile', 'Turnstile', settings.turnstileConfigured, 'включён', 'выключен', 'проверка «не робот» на входе'),
      row('ai', 'AI', settings.aiConfigured, 'ключ есть', 'нет ключа', 'разбор цели на этапы'),
      row('push', 'Push', settings.pushConfigured, 'ключи есть', 'нет ключей', 'напоминания на устройства'),
      row('backup', 'Резервные копии', settings.backupConfigured, 'включены', 'выключены', 'копия базы по расписанию'),
      row('setup', 'Код установки', settings.setupTokenConfigured, 'задан', 'нет', 'ADMIN_SETUP_TOKEN на сервере'),
    ]
  })

  const settingRows = computed<Array<{ id: string; label: string; value: string; ok: boolean }>>(() => {
    const settings = overview.value?.settings
    if (!settings) return []
    return [
      { id: 'url', label: 'Адрес проекта', value: settings.siteUrl, ok: Boolean(settings.siteUrl) },
      { id: 'version', label: 'Версия', value: settings.version, ok: true },
      { id: 'db', label: 'PostgreSQL', value: settings.database ? 'настроена' : 'нет', ok: settings.database },
      { id: 'auth', label: 'Авторизация', value: settings.auth ? 'настроена' : 'нет', ok: settings.auth },
      { id: 'ai', label: 'AI-ключ', value: settings.aiConfigured ? 'настроен' : 'нет', ok: settings.aiConfigured },
      { id: 'push', label: 'Push-ключи', value: settings.pushConfigured ? 'настроены' : 'нет', ok: settings.pushConfigured },
      {
        id: 'backup',
        label: 'Резервные копии',
        value: settings.backupConfigured ? 'включены' : 'нет',
        ok: settings.backupConfigured,
      },
      {
        id: 'setup',
        label: 'Код установки админа',
        value: settings.setupTokenConfigured ? 'задан' : 'нет',
        ok: settings.setupTokenConfigured,
      },
    ]
  })

  const seoRows = computed(() => seo.value?.pages ?? [])

  const seoOkCount = computed(() => seoRows.value.filter((page) => page.ok).length)

  const seoStripItems = computed<SummaryItem[]>(() => {
    const report = seo.value
    if (!report) return []
    const total = report.pages.length
    const ok = seoOkCount.value
    const sitemap = report.sitemap
    const robots = report.robots
    const averageBytes = total
      ? Math.round(report.pages.reduce((sum, page) => sum + page.bytes, 0) / total / 1024)
      : 0
    return [
      {
        id: 'pages',
        label: 'Страницы',
        value: `${ok} из ${total}`,
        note: ok === total && total > 0 ? 'все с мета' : 'есть без мета',
        tone: ok === total && total > 0 ? 'ok' : 'warn',
      },
      {
        id: 'sitemap',
        label: 'Sitemap',
        value: sitemap ? sitemap.urls : '—',
        note: sitemap ? 'файл отдаётся' : 'файл недоступен',
        tone: sitemap ? 'ok' : 'bad',
      },
      {
        id: 'robots',
        label: 'Robots',
        value: robots ? (robots.ok ? 'Открыт' : 'Закрыт') : '—',
        note: robots?.sitemapDeclared ? 'sitemap указан' : 'запретов нет',
        tone: robots?.ok && robots.sitemapDeclared ? 'ok' : 'warn',
      },
      {
        id: 'weight',
        label: 'Вес HTML',
        value: `${averageBytes} КБ`,
        note: averageBytes > 120 ? 'много для первой загрузки' : 'в пределах нормы',
        tone: averageBytes > 120 ? 'warn' : 'ok',
      },
    ]
  })

  const securityStripItems = computed<SummaryItem[]>(() => {
    const report = security.value
    if (!report) return []
    const accounts = report.accounts
    const resets = report.resets
    const headers = report.headers ?? []
    const present = headers.filter((item) => item.present).length
    const unverifiedShare = accounts.total
      ? Math.round((accounts.unverified / accounts.total) * 100)
      : 0
    return [
      {
        id: 'verify',
        label: 'Почта не подтверждена',
        value: accounts.unverified,
        note: `из ${accounts.total} · ${unverifiedShare}%`,
        tone: unverifiedShare > 50 ? 'warn' : 'ok',
      },
      {
        id: 'sessions',
        label: 'Сессии отозваны',
        value: accounts.sessionsRevoked,
        note: `входов не было ${accounts.neverLoggedIn}`,
        tone: 'ok',
      },
      {
        id: 'resets',
        label: 'Сбросы пароля',
        value: resets?.last30 ?? 0,
        note: resets ? `использовано ${resets.used} из ${resets.total}` : 'нет таблицы',
        tone: 'idle',
      },
      {
        id: 'headers',
        label: 'Заголовки защиты',
        value: `${present} из ${headers.length || 6}`,
        note: headers.length && present === headers.length ? 'все на месте' : 'есть пробелы',
        tone: headers.length && present === headers.length ? 'ok' : 'warn',
      },
    ]
  })

  const headerRows = computed<RowItem[]>(() =>
    (security.value?.headers ?? []).map((row) => ({
      id: row.name,
      label: row.name,
      value: row.present ? 'есть' : 'нет',
      tone: row.present ? 'ok' : 'warn',
    }))
  )

  const testRun = computed(() => tests.value?.runs?.[0] ?? null)

  const testStatus = computed<{ text: string; tone: AdminTone }>(() => {
    const run = testRun.value
    if (!run) return { text: 'Прогонов не было', tone: 'idle' }
    return run.ok ? { text: 'Зелёный', tone: 'ok' } : { text: 'Красный', tone: 'bad' }
  })

  const testRunLine = computed(() => {
    const run = testRun.value
    if (!run) return ''
    return `пройдено ${run.pass} из ${run.tests} · ошибок ${run.fail} · пропущено ${run.skipped} · ${(run.durationMs / 1000).toFixed(1)} с`
  })

  async function loadStats() {
    if (statsLoading.value) return
    statsLoading.value = true
    statsError.value = ''
    try {
      stats.value = await $fetch<UserStats>('/api/admin/stats?days=30')
    } catch (value) {
      statsError.value = adminErrorText(value)
    } finally {
      statsLoading.value = false
    }
  }

  async function loadSeo() {
    if (seoLoading.value) return
    seoLoading.value = true
    seoError.value = ''
    try {
      seo.value = await $fetch<SeoReport>('/api/admin/seo')
    } catch (value) {
      seoError.value = adminErrorText(value)
    } finally {
      seoLoading.value = false
    }
  }

  async function loadTests() {
    if (testsLoading.value) return
    testsLoading.value = true
    testsError.value = ''
    try {
      tests.value = await $fetch<TestsReport>('/api/admin/tests')
    } catch (value) {
      testsError.value = adminErrorText(value)
    } finally {
      testsLoading.value = false
    }
  }

  async function loadSecurity() {
    if (securityLoading.value) return
    securityLoading.value = true
    securityError.value = ''
    try {
      security.value = await $fetch<SecurityReport>('/api/admin/security')
    } catch (value) {
      securityError.value = adminErrorText(value)
    } finally {
      securityLoading.value = false
    }
  }

  async function loadStatsSeo() {
    await Promise.all([loadStats(), loadSeo()])
  }

  async function loadPanel() {
    busy.value = true
    error.value = ''
    try {
      const [panel, people] = await Promise.all([
        $fetch<Overview>('/api/admin/overview'),
        $fetch<{ users: AdminUser[] }>('/api/admin/users?limit=100'),
      ])
      overview.value = panel
      users.value = people.users
      view.value = 'panel'
      lastUpdatedAt.value = new Date()
      void loadStatsSeo()
    } catch (value) {
      error.value = adminErrorText(value)
      view.value = 'auth'
    } finally {
      busy.value = false
    }
  }

  async function loadAll() {
    try {
      const reply = await $fetch<AdminSessionReply>('/api/admin/session')
      if (reply.authenticated) {
        sessionLogin.value = reply.login || ''
        await loadPanel()
        return
      }
      view.value = reply.setupRequired ? 'setup' : 'auth'
    } catch (value) {
      error.value = adminErrorText(value)
      view.value = 'auth'
    }
  }

  async function refreshAll() {
    busy.value = true
    error.value = ''
    try {
      const [panel, people] = await Promise.all([
        $fetch<Overview>('/api/admin/overview'),
        $fetch<{ users: AdminUser[] }>('/api/admin/users?limit=100'),
      ])
      overview.value = panel
      users.value = people.users
      lastUpdatedAt.value = new Date()
      if (stats.value) void loadStats()
    } catch (value) {
      error.value = adminErrorText(value)
    } finally {
      busy.value = false
    }
  }

  async function submitLogin() {
    busy.value = true
    error.value = ''
    try {
      await $fetch('/api/admin/login', { method: 'POST', body: { login: form.login, password: form.password } })
      form.password = ''
      await loadPanel()
    } catch (value) {
      error.value = adminErrorText(value)
    } finally {
      busy.value = false
    }
  }

  async function submitSetup() {
    error.value = ''
    if (form.password !== form.confirm) {
      error.value = 'Пароли не совпадают'
      return
    }
    busy.value = true
    try {
      await $fetch('/api/admin/setup', {
        method: 'POST',
        body: { login: form.login, password: form.password, setupToken: form.setupToken },
      })
      form.password = ''
      form.confirm = ''
      form.setupToken = ''
      await loadPanel()
    } catch (value) {
      error.value = adminErrorText(value)
    } finally {
      busy.value = false
    }
  }

  async function logout() {
    await $fetch('/api/admin/logout', { method: 'POST' }).catch(() => {})
    sessionLogin.value = ''
    overview.value = null
    users.value = []
    view.value = 'auth'
  }

  function openTab(value: AdminTab | '') {
    if (value) tab.value = value
  }

  watch(tab, (value) => {
    if (value === 'overview' || value === 'people') {
      if (!stats.value && !statsLoading.value) void loadStats()
    }
    if (value === 'quality') {
      if (!seo.value && !seoLoading.value) void loadSeo()
      if (!tests.value && !testsLoading.value) void loadTests()
    }
    if (value === 'security' && !security.value && !securityLoading.value) void loadSecurity()
  })

  const isVisible = ref(true)
  let timer: ReturnType<typeof setInterval> | null = null

  function autoRefreshAllowed(): boolean {
    const autoTab = tab.value === 'overview' || tab.value === 'people'
    return autoRefresh.value && isVisible.value && view.value === 'panel' && autoTab
  }

  function onVisibilityChange() {
    isVisible.value = document.visibilityState === 'visible'
    if (isVisible.value && autoRefreshAllowed()) void refreshAll()
  }

  onMounted(() => {
    void loadAll()
    document.addEventListener('visibilitychange', onVisibilityChange)
    timer = setInterval(() => {
      if (autoRefreshAllowed()) void refreshAll()
    }, 60_000)
  })

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    if (timer) clearInterval(timer)
  })

  return {
    view,
    tab,
    busy,
    error,
    sessionLogin,
    lastUpdatedAt,
    autoRefresh,
    overview,
    users,
    stats,
    statsLoading,
    statsError,
    seo,
    seoRows,
    seoLoading,
    seoError,
    tests,
    testsLoading,
    testsError,
    security,
    securityLoading,
    securityError,
    form,
    sections: adminSections,
    uptimeLabel,
    hardwareRows,
    userStripItems,
    overviewMetrics,
    attentionItems,
    recentUsers,
    providerRows,
    tableRows,
    tableState,
    tableSubtitle,
    counterRows,
    serviceRows,
    settingRows,
    seoStripItems,
    securityStripItems,
    headerRows,
    testRun,
    testStatus,
    testRunLine,
    statsState,
    seoState,
    testsState,
    securityState,
    loadAll,
    loadStatsSeo,
    refreshAll,
    submitLogin,
    submitSetup,
    logout,
    openTab,
  }
}
