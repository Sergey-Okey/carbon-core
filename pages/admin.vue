<template>
  <div class="admin-page">
    <div class="admin-shell">
      <AdminTopbar v-if="view === 'panel'" :login="sessionLogin" :busy="busy" @refresh="refreshAll"
        @logout="logout" />

      <section v-if="view === 'loading'" class="admin-gate" aria-busy="true">
        <div class="admin-gate__card">
          <AppSpinner size="md" label="Проверяю доступ" />
          <p class="admin-gate__muted">Проверяю доступ…</p>
        </div>
      </section>

      <section v-else-if="view === 'setup'" class="admin-gate">
        <div class="admin-gate__card">
          <header class="admin-gate__head">
            <img class="admin-gate__mark" src="/favicon.svg" alt="" aria-hidden="true" />
            <div>
              <p class="admin-gate__kicker">Первый вход</p>
              <h1 class="admin-gate__title">Создайте владельца</h1>
            </div>
          </header>
          <p class="admin-gate__muted">
            Код установки выдаётся один раз и лежит в переменной окружения на сервере. После создания админа
            вход идёт только по логину и паролю.
          </p>
          <form class="admin-gate__form" @submit.prevent="submitSetup">
            <AppFormField label="Логин" for-id="admin-setup-login">
              <AppInput id="admin-setup-login" v-model="form.login" autocomplete="username" :maxlength="32"
                placeholder="serge" required />
            </AppFormField>
            <AppFormField label="Код установки" for-id="admin-setup-token">
              <AppInput id="admin-setup-token" v-model="form.setupToken" autocomplete="one-time-code"
                placeholder="код из .env" required />
            </AppFormField>
            <AppFormField label="Новый пароль" for-id="admin-setup-password" hint="Не короче 12 символов">
              <AppInput id="admin-setup-password" v-model="form.password" type="password"
                autocomplete="new-password" placeholder="Придумайте пароль" required />
            </AppFormField>
            <AppFormField label="Пароль ещё раз" for-id="admin-setup-confirm">
              <AppInput id="admin-setup-confirm" v-model="form.confirm" type="password"
                autocomplete="new-password" placeholder="Повторите пароль" required />
            </AppFormField>
            <AppButton type="submit" variant="primary" class="admin-gate__submit" :loading="busy"
              :disabled="busy">
              {{ busy ? 'Создаю…' : 'Создать админа' }}
            </AppButton>
          </form>
          <p v-if="error" class="admin-gate__error" role="alert">{{ error }}</p>
        </div>
      </section>

      <section v-else-if="view === 'auth'" class="admin-gate">
        <div class="admin-gate__card">
          <header class="admin-gate__head">
            <img class="admin-gate__mark" src="/favicon.svg" alt="" aria-hidden="true" />
            <div>
              <p class="admin-gate__kicker">Защищённый контур</p>
              <h1 class="admin-gate__title">Центр управления</h1>
            </div>
          </header>
          <p class="admin-gate__muted">Доступ только для владельца проекта.</p>
          <form class="admin-gate__form" @submit.prevent="submitLogin">
            <AppFormField label="Логин" for-id="admin-login">
              <AppInput id="admin-login" v-model="form.login" autocomplete="username" placeholder="Логин"
                required />
            </AppFormField>
            <AppFormField label="Пароль" for-id="admin-password">
              <AppInput id="admin-password" v-model="form.password" type="password"
                autocomplete="current-password" placeholder="Пароль" required />
            </AppFormField>
            <AppButton type="submit" variant="primary" class="admin-gate__submit" :loading="busy"
              :disabled="busy">
              {{ busy ? 'Проверяю…' : 'Войти' }}
            </AppButton>
          </form>
          <p v-if="error" class="admin-gate__error" role="alert">{{ error }}</p>
          <p class="admin-gate__foot">Пароль хранится хэшем. Восстановление — только сменой на сервере.</p>
        </div>
      </section>

      <template v-else-if="view === 'panel' && overview">
        <p v-if="error" class="admin-error" role="alert">{{ error }}</p>

        <section
          v-if="tab === 'overview'"
          id="admin-panel-overview"
          role="tabpanel"
          aria-labelledby="admin-tab-overview"
          class="admin-bento"
        >
          <CardShell
            v-for="tile in statTiles"
            :key="tile.id"
            class="admin-bento__tile"
            :class="`is-${tile.tone}`"
            :title="tile.title"
            :subtitle="tile.subtitle"
            :icon="tile.icon"
          >
            <p class="admin-bento__value">{{ tile.value }}</p>
            <p class="admin-bento__note">{{ tile.note }}</p>
            <template #footer>
              <span class="admin-bento__hint">{{ tile.hint }}</span>
            </template>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Активность за 30 дней"
            subtitle="у кого последняя синхронизация в этот день"
            :icon="Activity"
            :state="statsState"
            :error-text="statsError"
            empty-text="Нет данных за период"
            loading-text="Считаю активность"
          >
            <AdminLineChart :series="stats?.activity ?? []" label="Активность" unit="человек" />
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Сервисы"
            subtitle="что подключено и чем это видно"
            :icon="Plug"
          >
            <ul class="admin-service-list">
              <li v-for="service in serviceRows" :key="service.label">
                <span class="admin-service-dot" :class="`is-${service.tone}`" aria-hidden="true" />
                <span class="admin-service-label">{{ service.label }}</span>
                <strong class="admin-service-value">{{ service.value }}</strong>
              </li>
            </ul>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Что важно"
            subtitle="свежие отметки и платформа"
            :icon="Info"
          >
            <ul class="admin-list">
              <li>Проверка сервера: {{ overview.server.time }}</li>
              <li>Платформа: {{ overview.server.platform }}</li>
              <li>Деплой: {{ overview.server.deploy.line || 'нет записи' }}</li>
            </ul>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'infrastructure'"
          id="admin-panel-infrastructure"
          role="tabpanel"
          aria-labelledby="admin-tab-infrastructure"
          class="admin-bento"
        >
          <CardShell
            v-for="tile in infraTiles"
            :key="tile.id"
            class="admin-bento__tile"
            :class="`is-${tile.tone}`"
            :title="tile.title"
            :subtitle="tile.subtitle"
            :icon="tile.icon"
          >
            <p class="admin-bento__value">{{ tile.value }}</p>
            <p class="admin-bento__note">{{ tile.note }}</p>
            <template #footer>
              <span class="admin-bento__hint">{{ tile.hint }}</span>
            </template>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Таблицы базы"
            :subtitle="tableSubtitle"
            :icon="Database"
            :state="tableState"
            empty-text="База не подключена или таблиц ещё нет"
          >
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Таблица</th>
                    <th scope="col">Строк</th>
                    <th scope="col">Размер</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in tableRows" :key="row.name">
                    <td>{{ row.name }}</td>
                    <td>{{ row.rows }}</td>
                    <td>{{ row.mb }} МБ</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Счётчики"
            subtitle="что лежит в базе"
            :icon="Info"
          >
            <ul class="admin-stat-grid">
              <li v-for="row in dataRows" :key="row.label">
                <span class="admin-stat-label">{{ row.label }}</span>
                <strong class="admin-stat-value">{{ row.value }}</strong>
              </li>
            </ul>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'services'"
          id="admin-panel-services"
          role="tabpanel"
          aria-labelledby="admin-tab-services"
          class="admin-bento"
        >
          <CardShell
            v-for="card in serviceCards"
            :key="card.label"
            class="admin-bento__tile"
            :class="`is-${card.tone}`"
            :title="card.label"
            :subtitle="card.hint"
            :icon="card.icon"
          >
            <p class="admin-bento__value">{{ card.value }}</p>
            <p class="admin-bento__note">{{ card.note }}</p>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'seo'"
          id="admin-panel-seo"
          role="tabpanel"
          aria-labelledby="admin-tab-seo"
          class="admin-bento admin-bento--quartet"
        >
          <CardShell
            v-for="tile in seoTiles"
            :key="tile.id"
            class="admin-bento__tile"
            :class="`is-${tile.tone}`"
            :title="tile.title"
            :subtitle="tile.subtitle"
            :icon="tile.icon"
          >
            <p class="admin-bento__value">{{ tile.value }}</p>
            <p class="admin-bento__note">{{ tile.note }}</p>
            <template #footer>
              <span class="admin-bento__hint">{{ tile.hint }}</span>
            </template>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Страницы"
            :subtitle="seo?.origin ?? 'свой сайт'"
            :icon="Search"
            :state="seoState"
            :error-text="seoError"
            empty-text="Страниц не нашлось"
            loading-text="Проверяю страницы"
          >
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Адрес</th>
                    <th scope="col">Код</th>
                    <th scope="col">Заголовок, симв.</th>
                    <th scope="col">Описание, симв.</th>
                    <th scope="col">OG-картинка</th>
                    <th scope="col">КБ</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="page in seoRows" :key="page.path">
                    <td>{{ page.path }}</td>
                    <td :class="{ 'is-bad': page.status !== 200 }">{{ page.status || '—' }}</td>
                    <td :class="{ 'is-bad': !page.title }">{{ page.title ? page.title.length : '—' }}</td>
                    <td :class="{ 'is-bad': !page.description }">
                      {{ page.description ? page.description.length : '—' }}
                    </td>
                    <td :class="{ 'is-bad': !page.ogImage }">{{ page.ogImage ? 'есть' : 'нет' }}</td>
                    <td>{{ Math.round(page.bytes / 1024) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'tests'"
          id="admin-panel-tests"
          role="tabpanel"
          aria-labelledby="admin-tab-tests"
          class="admin-bento admin-bento--quartet"
        >
          <CardShell
            v-for="tile in testTiles"
            :key="tile.id"
            class="admin-bento__tile"
            :class="`is-${tile.tone}`"
            :title="tile.title"
            :subtitle="tile.subtitle"
            :icon="tile.icon"
          >
            <p class="admin-bento__value">{{ tile.value }}</p>
            <p class="admin-bento__note">{{ tile.note }}</p>
            <template #footer>
              <span class="admin-bento__hint">{{ tile.hint }}</span>
            </template>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Зоны"
            subtitle="файлы и случаи"
            :icon="Layers"
            :state="testsState"
            :error-text="testsError"
            empty-text="Манифест не собран — npm run tests:manifest"
          >
            <ul class="admin-service-list">
              <li v-for="zone in tests?.zones ?? []" :key="zone.id">
                <span class="admin-service-dot is-ok" aria-hidden="true" />
                <span class="admin-service-label">{{ zone.label }}</span>
                <strong class="admin-service-value">{{ zone.files }} / {{ zone.cases }}</strong>
              </li>
            </ul>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Прогоны"
            subtitle="история этой машины"
            :icon="PlayCircle"
            :state="testsState"
            :error-text="testsError"
            empty-text="Прогонов ещё не было — npm run tests:run"
          >
            <ul class="admin-service-list">
              <li v-for="run in testRuns" :key="run.at">
                <span class="admin-service-dot" :class="run.ok ? 'is-ok' : 'is-bad'" aria-hidden="true" />
                <span class="admin-service-label">{{ formatDate(run.at) }}</span>
                <strong class="admin-service-value">
                  {{ run.pass }}/{{ run.tests }} · {{ (run.durationMs / 1000).toFixed(1) }} с
                </strong>
              </li>
            </ul>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Свежие правки"
            subtitle="последние изменения в тестах"
            :icon="ClipboardList"
            :state="testsState"
            :error-text="testsError"
            empty-text="Манифест не собран"
          >
            <ul class="admin-service-list">
              <li v-for="file in tests?.newestFiles ?? []" :key="file.path">
                <span class="admin-service-dot is-ok" aria-hidden="true" />
                <span class="admin-service-label">{{ file.path }}</span>
                <strong class="admin-service-value">{{ file.updated }}</strong>
              </li>
            </ul>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'security'"
          id="admin-panel-security"
          role="tabpanel"
          aria-labelledby="admin-tab-security"
          class="admin-bento admin-bento--quartet"
        >
          <CardShell
            v-for="tile in securityTiles"
            :key="tile.id"
            class="admin-bento__tile"
            :class="`is-${tile.tone}`"
            :title="tile.title"
            :subtitle="tile.subtitle"
            :icon="tile.icon"
          >
            <p class="admin-bento__value">{{ tile.value }}</p>
            <p class="admin-bento__note">{{ tile.note }}</p>
            <template #footer>
              <span class="admin-bento__hint">{{ tile.hint }}</span>
            </template>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Заголовки ответа"
            subtitle="что сайт говорит браузеру"
            :icon="ShieldCheck"
            :state="securityState"
            :error-text="securityError"
            empty-text="Сайт не ответил на проверку"
            loading-text="Снимаю заголовки"
          >
            <ul class="admin-service-list">
              <li v-for="row in headerRows" :key="row.name">
                <span class="admin-service-dot" :class="row.present ? 'is-ok' : 'is-warn'" aria-hidden="true" />
                <span class="admin-service-label">{{ row.name }}</span>
                <strong class="admin-service-value">{{ row.present ? 'есть' : 'нет' }}</strong>
              </li>
            </ul>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Что ещё смотреть"
            subtitle="вне панели"
            :icon="Info"
          >
            <ul class="admin-list">
              <li>fail2ban и логи входов — на сервере, в панель не отдаются намеренно</li>
              <li>Второй фактор для админки — не нужен по решению владельца</li>
              <li>Аудит действий в панели — не ведётся</li>
              <li>Проверка выполнена: {{ security ? formatDate(security.checkedAt) : '—' }}</li>
            </ul>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'users'"
          id="admin-panel-users"
          role="tabpanel"
          aria-labelledby="admin-tab-users"
          class="admin-bento admin-bento--quartet"
        >
          <CardShell
            v-for="tile in userTiles"
            :key="tile.id"
            class="admin-bento__tile"
            :class="`is-${tile.tone}`"
            :title="tile.title"
            :subtitle="tile.subtitle"
            :icon="tile.icon"
          >
            <p class="admin-bento__value">{{ tile.value }}</p>
            <p class="admin-bento__note">{{ tile.note }}</p>
            <template #footer>
              <span class="admin-bento__hint">{{ tile.hint }}</span>
            </template>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Регистрации"
            subtitle="по дням за 30 дней"
            :icon="Users"
            :state="statsState"
            :error-text="statsError"
            empty-text="Нет данных за период"
            loading-text="Считаю регистрации"
          >
            <AdminLineChart :series="stats?.signups ?? []" label="Регистрации" unit="регистраций" />
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--half"
            title="Активность"
            subtitle="у кого последняя синхронизация в этот день"
            :icon="Activity"
            :state="statsState"
            :error-text="statsError"
            empty-text="Нет данных за период"
            loading-text="Считаю активность"
          >
            <AdminLineChart :series="stats?.activity ?? []" label="Активность" unit="человек" />
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Способы входа"
            subtitle="откуда приходят аккаунты"
            :icon="KeyRound"
          >
            <ul class="admin-service-list">
              <li v-for="item in providerRows" :key="item.provider">
                <span class="admin-service-dot is-ok" aria-hidden="true" />
                <span class="admin-service-label">{{ item.provider }}</span>
                <strong class="admin-service-value">{{ item.count }}</strong>
              </li>
              <li v-if="!providerRows.length">
                <span class="admin-service-dot" aria-hidden="true" />
                <span class="admin-service-label">Нет данных</span>
              </li>
            </ul>
          </CardShell>

          <CardShell
            class="admin-bento__tile admin-bento__tile--wide"
            title="Записи"
            :subtitle="`${users.length} в выборке, последние 100`"
            :icon="Users"
          >
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Имя</th>
                    <th scope="col">Email</th>
                    <th scope="col">Провайдер</th>
                    <th scope="col">Создан</th>
                    <th scope="col">Последний вход</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="user in users" :key="user.id">
                    <td>{{ user.name }}</td>
                    <td>{{ user.email }}</td>
                    <td>{{ user.provider }}</td>
                    <td>{{ formatDate(user.createdAt) }}</td>
                    <td>{{ user.lastLoginAt ? formatDate(user.lastLoginAt) : '—' }}</td>
                  </tr>
                  <tr v-if="!users.length">
                    <td colspan="5" class="admin-muted">Пока нет пользователей. Появятся после первой регистрации.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardShell>
        </section>

        <section
          v-else-if="tab === 'settings'"
          id="admin-panel-settings"
          role="tabpanel"
          aria-labelledby="admin-tab-settings"
          class="admin-bento admin-bento--split"
        >
          <CardShell
            class="admin-bento__tile"
            title="Настройки проекта"
            subtitle="что задано в .env"
            :icon="Settings"
          >
            <ul class="admin-settings">
              <li v-for="row in settingRows" :key="row.label">
                <span>{{ row.label }}</span>
                <strong :class="{ 'is-bad': !row.ok }">{{ row.value }}</strong>
              </li>
            </ul>
            <p class="admin-muted">
              Значения секретов здесь не показываются. Менять ключи можно только через .env на сервере,
              после изменения — перезапуск сервиса.
            </p>
          </CardShell>

          <CardShell
            class="admin-bento__tile"
            title="Инструкции"
            subtitle="что делать, если сломалось"
            :icon="LifeBuoy"
          >
            <div class="admin-runbook">
              <details v-for="item in overview.runbook" :key="item.title" class="admin-acc">
                <summary>{{ item.title }}</summary>
                <p>{{ item.text }}</p>
              </details>
            </div>
          </CardShell>
        </section>
      </template>

      <AdminNavIsland v-if="view === 'panel'" v-model="tab" :sections="sections" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import {
  Activity,
  Archive,
  Bell,
  Bot,
  ClipboardList,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  HardDrive,
  Info,
  KeyRound,
  LayoutGrid,
  Layers,
  LifeBuoy,
  Mail,
  Map,
  MemoryStick,
  Plug,
  PlayCircle,
  RefreshCw,
  Rocket,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-vue-next'

definePageMeta({ layout: 'admin' })
useSeoMeta({
  title: 'Админ-панель · COF Board',
  description: 'Защищённая панель управления COF Board.',
  robots: 'noindex, nofollow',
})

type AdminSessionReply = {
  authenticated: boolean
  login: string | null
  setupRequired?: boolean
  setupEnabled?: boolean
}

type Overview = {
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

type AdminUser = {
  id: string
  email: string
  name: string
  provider: string
  createdAt: string
  lastLoginAt: string | null
}

type UserStats = {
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

type SeoPage = {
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

type SeoReport = {
  origin: string
  pages: SeoPage[]
  sitemap: { ok: boolean; urls: number; newest: string | null; oldest: string | null } | null
  robots: { ok: boolean; sitemapDeclared: boolean; disallowed: number } | null
  time: string
}

type TestsReport = {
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

type SecurityReport = {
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

const view = ref<'loading' | 'auth' | 'setup' | 'panel'>('loading')
const tab = ref('overview')
const busy = ref(false)
const error = ref('')
const sessionLogin = ref('')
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

const sections = [
  { id: 'overview', label: 'Обзор', icon: LayoutGrid },
  { id: 'infrastructure', label: 'Инфраструктура', icon: Server },
  { id: 'services', label: 'Сервисы', icon: Plug },
  { id: 'seo', label: 'SEO', icon: Search },
  { id: 'tests', label: 'Тесты', icon: FlaskConical },
  { id: 'security', label: 'Безопасность', icon: ShieldCheck },
  { id: 'users', label: 'Пользователи', icon: Users },
  { id: 'settings', label: 'Настройки', icon: Settings },
]

type Tone = 'ok' | 'warn' | 'bad' | 'idle'

type StatTile = {
  id: string
  title: string
  subtitle: string
  icon: Component
  value: string | number
  hint: string
  note: string
  tone: Tone
}

const uptimeLabel = computed(() => {
  const seconds = overview.value?.server.uptimeSeconds || 0
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days) return `${days} д ${hours} ч`
  if (hours) return `${hours} ч ${minutes} мин`
  return `${minutes} мин`
})

const infraTiles = computed<StatTile[]>(() => {
  const data = overview.value
  if (!data) return []
  const infra = data.infrastructure
  const backups = infra?.backups ?? null
  const database = infra?.database ?? null
  const load = infra?.process.loadavg[0] ?? 0
  const cores = infra?.process.cpuCount ?? 1
  return [
    {
      id: 'process',
      title: 'Процесс',
      subtitle: `Node ${data.server.node}`,
      icon: Server,
      value: uptimeLabel.value,
      hint: `pid ${data.server.pid}`,
      note: data.server.platform,
      tone: data.server.ok ? 'ok' : 'bad',
    },
    {
      id: 'memory',
      title: 'Память процесса',
      subtitle: 'RSS и heap',
      icon: MemoryStick,
      value: `${data.server.memoryRssMb} МБ`,
      hint: `heap ${data.server.memoryHeapMb} МБ`,
      note: data.server.memoryRssMb > 900 ? 'близко к потолку' : 'в пределах нормы',
      tone: data.server.memoryRssMb > 900 ? 'warn' : 'ok',
    },
    {
      id: 'system',
      title: 'Система',
      subtitle: `${cores} ядер`,
      icon: Cpu,
      value: `${infra?.process.systemFreeGb ?? '—'} ГБ`,
      hint: `свободно из ${infra?.process.systemTotalGb ?? '—'} ГБ`,
      note: `нагрузка ${load}`,
      tone: load > cores ? 'warn' : 'ok',
    },
    {
      id: 'disk',
      title: 'Диск',
      subtitle: data.server.disk ? `из ${data.server.disk.totalGb} ГБ` : 'нет данных',
      icon: HardDrive,
      value: data.server.disk ? `${data.server.disk.freeGb} ГБ` : '—',
      hint: data.server.disk?.usedPercent != null ? `занято ${data.server.disk.usedPercent}%` : 'свободно',
      note: (data.server.disk?.usedPercent ?? 0) > 85 ? 'места мало' : 'места хватает',
      tone: (data.server.disk?.usedPercent ?? 0) > 85 ? 'bad' : 'ok',
    },
    {
      id: 'backups',
      title: 'Резервные копии',
      subtitle: backups?.dir ?? 'каталог недоступен',
      icon: Archive,
      value: backups ? `${backups.count}` : '—',
      hint: backups?.latest ? `последняя ${backups.latest.sizeMb} МБ` : 'файлов нет',
      note: backups?.latest ? formatDate(backups.latest.at) : 'нет отметки времени',
      tone: backups?.latest ? 'ok' : 'warn',
    },
    {
      id: 'database',
      title: 'База данных',
      subtitle: database ? 'объём на диске' : 'нет данных',
      icon: Database,
      value: database ? `${database.totalMb} МБ` : '—',
      hint: 'суммарно по базе',
      note: database ? `таблиц в срезе: ${database.tables.length}` : 'нет соединения',
      tone: database ? 'ok' : 'idle',
    },
  ]
})

const userTiles = computed<StatTile[]>(() => {
  const data = stats.value
  if (!data) return []
  return [
    {
      id: 'total',
      title: 'Всего аккаунтов',
      subtitle: 'в базе',
      icon: Users,
      value: data.total,
      hint: `подтвердили почту: ${data.verified}`,
      note: `способов входа: ${data.byProvider.length}`,
      tone: data.total > 0 ? 'ok' : 'idle',
    },
    {
      id: 'new7',
      title: 'Новые за 7 дней',
      subtitle: 'регистрации',
      icon: UserPlus,
      value: data.new7,
      hint: `за 30 дней: ${data.new30}`,
      note: data.new7 > 0 ? 'рост идёт' : 'новых нет',
      tone: data.new7 > 0 ? 'ok' : 'idle',
    },
    {
      id: 'active7',
      title: 'Активные за 7 дней',
      subtitle: 'синхронизировали данные',
      icon: Activity,
      value: data.active7,
      hint: `доля от всех: ${shareLabel(data.active7, data.total)}%`,
      note: data.active7 > 0 ? 'продукт в работе' : 'тишина',
      tone: data.active7 > 0 ? 'ok' : 'warn',
    },
    {
      id: 'verified',
      title: 'Подтвердили почту',
      subtitle: 'доверие к аккаунту',
      icon: ShieldCheck,
      value: data.verified,
      hint: `доля: ${shareLabel(data.verified, data.total)}%`,
      note: 'без подтверждения нет восстановления',
      tone: shareLabel(data.verified, data.total) >= 50 ? 'ok' : 'warn',
    },
  ]
})

const testsState = computed<'ready' | 'error' | 'empty'>(() => {
  if (testsError.value) return 'error'
  if (!tests.value?.available) return 'empty'
  return 'ready'
})

const testRuns = computed(() => tests.value?.runs ?? [])

const testTiles = computed<StatTile[]>(() => {
  const report = tests.value
  if (!report?.available) return []
  const security = report.zones.find((zone) => zone.id === 'security')
  const last = report.runs?.[0]
  return [
    {
      id: 'last-run',
      title: 'Последний прогон',
      subtitle: last ? formatDate(last.at) : 'прогонов ещё не было',
      icon: PlayCircle,
      value: last ? (last.ok ? 'Зелёный' : 'Красный') : '—',
      hint: last ? `прошло ${last.pass} из ${last.tests}` : 'npm run tests:run',
      note: last ? `провалов: ${last.fail}, ${(last.durationMs / 1000).toFixed(1)} с` : 'история ведётся на этой машине',
      tone: !last ? 'idle' : last.ok ? 'ok' : 'bad',
    },
    {
      id: 'files',
      title: 'Файлы тестов',
      subtitle: 'в репозитории',
      icon: FlaskConical,
      value: report.totalFiles,
      hint: `случаев: ${report.totalCases}`,
      note: `самый свежий: ${report.newest}`,
      tone: report.totalFiles > 0 ? 'ok' : 'warn',
    },
    {
      id: 'zones',
      title: 'Зоны',
      subtitle: 'где что проверяется',
      icon: Layers,
      value: report.zones.length,
      hint: report.zones.map((zone) => zone.label.toLowerCase()).join(', '),
      note: 'файл попадает в одну зону, без двойного счёта',
      tone: 'ok',
    },
    {
      id: 'security',
      title: 'Безопасность',
      subtitle: 'security-контракты',
      icon: ShieldCheck,
      value: security?.cases ?? 0,
      hint: `файлов: ${security?.files ?? 0}`,
      note: 'лимиты, сессии, атаки',
      tone: 'ok',
    },
  ]
})

const securityState = computed<'loading' | 'error' | 'ready'>(() => {
  if (securityLoading.value) return 'loading'
  if (securityError.value) return 'error'
  return 'ready'
})

const headerRows = computed(() => security.value?.headers ?? [])

const securityTiles = computed<StatTile[]>(() => {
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
      title: 'Почта не подтверждена',
      subtitle: 'аккаунты без проверки адреса',
      icon: Mail,
      value: accounts.unverified,
      hint: `из ${accounts.total}`,
      note: `доля: ${unverifiedShare}%`,
      tone: unverifiedShare > 50 ? 'warn' : 'ok',
    },
    {
      id: 'sessions',
      title: 'Сессии отозваны',
      subtitle: 'обновляли доступ',
      icon: KeyRound,
      value: accounts.sessionsRevoked,
      hint: `входов не было: ${accounts.neverLoggedIn}`,
      note: 'смена пароля поднимает версию сессии',
      tone: 'ok',
    },
    {
      id: 'resets',
      title: 'Сбросы пароля',
      subtitle: 'запросы ссылки',
      icon: RefreshCw,
      value: resets?.last30 ?? 0,
      hint: resets ? `использовано: ${resets.used} из ${resets.total}` : 'нет таблицы',
      note: resets ? `истекли без использования: ${resets.expired}` : 'нет данных',
      tone: 'idle',
    },
    {
      id: 'headers',
      title: 'Заголовки защиты',
      subtitle: 'ответ сайта',
      icon: ShieldCheck,
      value: `${present} из ${headers.length || 6}`,
      hint: headers.length ? 'CSP, HSTS, nosniff, referrer' : 'сайт не ответил',
      note: present === headers.length && headers.length ? 'все на месте' : 'есть пробелы',
      tone: headers.length && present === headers.length ? 'ok' : 'warn',
    },
  ]
})

const seoRows = computed(() => seo.value?.pages ?? [])

const seoOkCount = computed(() => seoRows.value.filter((page) => page.ok).length)

const seoState = computed<'loading' | 'error' | 'ready'>(() => {
  if (seoLoading.value) return 'loading'
  if (seoError.value) return 'error'
  return 'ready'
})

const seoTiles = computed<StatTile[]>(() => {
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
      title: 'Страницы',
      subtitle: 'заголовок и описание в HTML',
      icon: Search,
      value: `${ok} из ${total}`,
      hint: 'с мета и ответом 200',
      note: ok === total ? 'все страницы в порядке' : 'есть страницы без мета',
      tone: ok === total && total > 0 ? 'ok' : 'warn',
    },
    {
      id: 'sitemap',
      title: 'Sitemap',
      subtitle: 'карта сайта',
      icon: Map,
      value: sitemap ? sitemap.urls : '—',
      hint: sitemap?.newest ? `последняя отметка ${sitemap.newest}` : 'url в карте',
      note: sitemap ? 'файл отдаётся' : 'файл недоступен',
      tone: sitemap ? 'ok' : 'bad',
    },
    {
      id: 'robots',
      title: 'Robots',
      subtitle: 'правила обхода',
      icon: Bot,
      value: robots ? (robots.ok ? 'Открыт' : 'Закрыт') : '—',
      hint: robots ? `запретов: ${robots.disallowed}` : 'файл недоступен',
      note: robots?.sitemapDeclared ? 'sitemap указан в robots' : 'sitemap не указан',
      tone: robots?.ok && robots.sitemapDeclared ? 'ok' : 'warn',
    },
    {
      id: 'weight',
      title: 'Вес HTML',
      subtitle: 'среднее по страницам',
      icon: FileText,
      value: `${averageBytes} КБ`,
      hint: 'отдаётся сервером',
      note: averageBytes > 120 ? 'много для первой загрузки' : 'в пределах нормы',
      tone: averageBytes > 120 ? 'warn' : 'ok',
    },
  ]
})

const providerRows = computed(() => stats.value?.byProvider ?? [])

const statsState = computed<'loading' | 'error' | 'ready'>(() => {
  if (statsLoading.value) return 'loading'
  if (statsError.value) return 'error'
  return 'ready'
})

function shareLabel(part: number, total: number): number {
  if (!total) return 0
  return Math.round((part / total) * 100)
}

const tableRows = computed(() => overview.value?.infrastructure?.database?.tables ?? [])

const tableState = computed<'ready' | 'empty'>(() => (tableRows.value.length ? 'ready' : 'empty'))

const tableSubtitle = computed(() => {
  const database = overview.value?.infrastructure?.database
  if (!database) return 'база не подключена'
  return `${database.totalMb} МБ, ${database.tables.length} таблиц`
})

const serviceCards = computed(() => {
  const settings = overview.value?.settings
  if (!settings) return []
  const card = (
    label: string,
    hint: string,
    ok: boolean,
    okText: string,
    noText: string,
    note: string,
    icon: Component
  ) => ({
    label,
    hint,
    value: ok ? okText : noText,
    note,
    tone: (ok ? 'ok' : 'warn') as Tone,
    icon,
  })
  return [
    card('PostgreSQL', 'основное хранилище', settings.database, 'подключён', 'не настроен', 'аккаунты, задачи, синхронизация', Database),
    card('Авторизация', 'вход и сессии', settings.auth, 'работает', 'нет таблиц', 'пароль, OAuth, отзыв сессий', ShieldCheck),
    card('Почта', 'письма аккаунтов', settings.mailConfigured, 'настроена', 'нет ключей', 'подтверждение адреса, сброс пароля', Mail),
    card('Turnstile', 'защита форм', settings.turnstileConfigured, 'включён', 'выключен', 'проверка «не робот» на входе', ShieldCheck),
    card('AI', 'ассистент Timi', settings.aiConfigured, 'ключ есть', 'нет ключа', 'разбор цели на этапы', Sparkles),
    card('Push', 'уведомления', settings.pushConfigured, 'ключи есть', 'нет ключей', 'напоминания на устройства', Bell),
    card('Резервные копии', 'выгрузка базы', settings.backupConfigured, 'включены', 'выключены', 'копия базы по расписанию', Archive),
    card('Код установки', 'первый вход в админку', settings.setupTokenConfigured, 'задан', 'нет', 'ADMIN_SETUP_TOKEN на сервере', KeyRound),
  ]
})

const statTiles = computed<StatTile[]>(() => {
  const data = overview.value
  if (!data) return []
  const disk = data.server.disk
  const latency = data.server.databaseLatencyMs
  return [
    {
      id: 'server',
      title: 'Сервер',
      subtitle: `Node ${data.server.node}`,
      icon: Server,
      value: data.server.ok ? 'Онлайн' : 'Проблема',
      hint: `uptime ${uptimeLabel.value}`,
      note: data.server.platform,
      tone: data.server.ok ? 'ok' : 'bad',
    },
    {
      id: 'deploy',
      title: 'Деплой',
      subtitle: 'ветка stable',
      icon: Rocket,
      value: data.server.deploy.ok ? 'Успешен' : 'Нет отметки',
      hint: data.server.deploy.line ? 'последняя запись в логе' : 'лог недоступен',
      note: data.server.deploy.line || 'нет записи',
      tone: data.server.deploy.ok ? 'ok' : 'warn',
    },
    {
      id: 'db',
      title: 'База данных',
      subtitle: data.settings.database ? 'PostgreSQL подключён' : 'не настроена',
      icon: Database,
      value: latency === null ? '—' : `${latency} мс`,
      hint: 'отклик запроса',
      note: latency === null ? 'проверка не прошла' : latency > 250 ? 'медленнее обычного' : 'в норме',
      tone: latency === null ? 'bad' : latency > 250 ? 'warn' : 'ok',
    },
    {
      id: 'users',
      title: 'Пользователи',
      subtitle: 'записей в базе',
      icon: Users,
      value: data.counts.users,
      hint: `админов ${data.counts.admins}`,
      note: `синхронизации ${data.counts.syncStates}`,
      tone: data.counts.users > 0 ? 'ok' : 'idle',
    },
    {
      id: 'disk',
      title: 'Диск',
      subtitle: disk ? `из ${disk.totalGb} ГБ` : 'нет данных',
      icon: HardDrive,
      value: disk ? `${disk.freeGb} ГБ` : '—',
      hint: disk?.usedPercent != null ? `занято ${disk.usedPercent}%` : 'свободно',
      note: disk && disk.usedPercent != null && disk.usedPercent > 85 ? 'места мало' : 'места хватает',
      tone: !disk ? 'idle' : (disk.usedPercent ?? 0) > 85 ? 'bad' : 'ok',
    },
    {
      id: 'memory',
      title: 'Память',
      subtitle: 'процесс приложения',
      icon: MemoryStick,
      value: `${data.server.memoryRssMb} МБ`,
      hint: `heap ${data.server.memoryHeapMb} МБ`,
      note: `pid ${data.server.pid}`,
      tone: 'idle',
    },
  ]
})

const serviceRows = computed(() => {
  const settings = overview.value?.settings
  if (!settings) return []
  const row = (label: string, ok: boolean, okText: string, noText: string) => ({
    label,
    value: ok ? okText : noText,
    tone: (ok ? 'ok' : 'idle') as Tone,
  })
  return [
    row('PostgreSQL', settings.database, 'подключён', 'не настроен'),
    row('Авторизация', settings.auth, 'работает', 'нет таблиц'),
    row('Почта', settings.mailConfigured, 'настроена', 'нет ключей'),
    row('Turnstile', settings.turnstileConfigured, 'включён', 'выключен'),
    row('AI', settings.aiConfigured, 'ключ есть', 'нет ключа'),
    row('Push', settings.pushConfigured, 'ключи есть', 'нет ключей'),
    row('Резервные копии', settings.backupConfigured, 'включены', 'выключены'),
    row('Код установки админа', settings.setupTokenConfigured, 'задан', 'нет'),
  ]
})

const dataRows = computed(() => {
  const counts = overview.value?.counts
  if (!counts) return []
  return [
    { label: 'Пользователи', value: counts.users },
    { label: 'Синхронизации', value: counts.syncStates },
    { label: 'Уведомления', value: counts.notifications },
    { label: 'Push-подписки', value: counts.pushSubscriptions },
    { label: 'Напоминания', value: counts.reminders },
    { label: 'Админы', value: counts.admins },
  ]
})

const settingRows = computed(() => {
  const settings = overview.value?.settings
  if (!settings) return []
  return [
    { label: 'Адрес проекта', value: settings.siteUrl, ok: Boolean(settings.siteUrl) },
    { label: 'Версия', value: settings.version, ok: true },
    { label: 'PostgreSQL', value: settings.database ? 'настроена' : 'нет', ok: settings.database },
    { label: 'Авторизация', value: settings.auth ? 'настроена' : 'нет', ok: settings.auth },
    { label: 'AI-ключ', value: settings.aiConfigured ? 'настроен' : 'нет', ok: settings.aiConfigured },
    { label: 'Push-ключи', value: settings.pushConfigured ? 'настроены' : 'нет', ok: settings.pushConfigured },
    { label: 'Резервные копии', value: settings.backupConfigured ? 'включены' : 'нет', ok: settings.backupConfigured },
    {
      label: 'Код установки админа',
      value: settings.setupTokenConfigured ? 'задан' : 'нет',
      ok: settings.setupTokenConfigured,
    },
  ]
})

function errorText(value: unknown): string {
  const source = value as { data?: { statusMessage?: string }; statusMessage?: string; message?: string }
  return source?.data?.statusMessage || source?.statusMessage || source?.message || 'Действие не выполнилось. Обновите страницу.'
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
}

async function refreshSession() {
  try {
    const reply = await $fetch<AdminSessionReply>('/api/admin/session')
    if (reply.authenticated) {
      sessionLogin.value = reply.login || ''
      await loadPanel()
      return
    }
    view.value = reply.setupRequired ? 'setup' : 'auth'
  } catch (value) {
    error.value = errorText(value)
    view.value = 'auth'
  }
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
    // Обзор открывается первым: график активности тянем сразу, не ждём клика.
    void loadStats()
  } catch (value) {
    error.value = errorText(value)
    view.value = 'auth'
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
    error.value = errorText(value)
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
    error.value = errorText(value)
  } finally {
    busy.value = false
  }
}

async function loadStats() {
  if (statsLoading.value) return
  statsLoading.value = true
  statsError.value = ''
  try {
    stats.value = await $fetch<UserStats>('/api/admin/stats?days=30')
  } catch (value) {
    statsError.value = errorText(value)
  } finally {
    statsLoading.value = false
  }
}

watch(tab, (value) => {
  if ((value === 'users' || value === 'overview') && !stats.value && !statsLoading.value) void loadStats()
  if (value === 'seo' && !seo.value && !seoLoading.value) void loadSeo()
  if (value === 'tests' && !tests.value && !testsLoading.value) void loadTests()
  if (value === 'security' && !security.value && !securityLoading.value) void loadSecurity()
})

async function loadSeo() {
  if (seoLoading.value) return
  seoLoading.value = true
  seoError.value = ''
  try {
    seo.value = await $fetch<SeoReport>('/api/admin/seo')
  } catch (value) {
    seoError.value = errorText(value)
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
    testsError.value = errorText(value)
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
    securityError.value = errorText(value)
  } finally {
    securityLoading.value = false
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
    if (stats.value) void loadStats()
  } catch (value) {
    error.value = errorText(value)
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

onMounted(refreshSession)
</script>

<style scoped lang="scss">
.admin-page {
  min-block-size: 100%;
  // Нижний остров навигации не должен накрывать последнюю карточку.
  padding: var(--space-6) var(--space-4) calc(var(--space-16) + var(--space-6));
  background:
    radial-gradient(circle at 15% 0%, color-mix(in srgb, var(--color-accent) 10%, transparent), transparent 42%),
    var(--color-bg);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}

.admin-shell {
  inline-size: min(1120px, 100%);
  margin-inline: auto;
  display: grid;
  // Сетка не даёт детям сжаться ниже min-content: длинная строка в плитке
  // растягивала всю страницу шире экрана. Пусть сжимаются сами.
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
}

.admin-gate {
  display: grid;
  place-items: center;
  min-block-size: 70dvh;
}

.admin-gate__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  inline-size: min(420px, 100%);
  padding: var(--space-6);
  border: var(--ui-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-md);
}

.admin-gate__head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.admin-gate__mark {
  inline-size: var(--space-11);
  block-size: var(--space-11);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
}

.admin-gate__kicker {
  margin: 0 0 var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.admin-gate__title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
}

.admin-gate__muted {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.admin-gate__form {
  display: grid;
  gap: var(--space-4);
}

.admin-gate__submit {
  inline-size: 100%;
}

.admin-gate__error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--text-sm);
}

.admin-gate__foot {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  line-height: var(--leading-normal);
}

.admin-card {
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 88%, transparent);
}

.admin-card-title {
  margin: 0 0 var(--space-2);
  font-size: var(--text-lg);
}

.admin-card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  margin-block-end: var(--space-2);
}

.admin-muted {
  color: var(--color-text-secondary);
  line-height: var(--leading-normal);
}

.admin-error {
  margin-block-start: var(--space-3);
  color: var(--color-error);
}

.admin-bento {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--panel-gap);
  align-items: stretch;
  min-width: 0;
}

.admin-bento__tile {
  min-width: 0;
}

// В плитках админки заголовок может переноситься: обрезка в две буквы
// («Àêòèâíûå çà 7 ä…») убивает смысл, а места в карточке хватает.
.admin-bento__tile :deep(.card-shell__copy h2) {
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
}

.admin-bento__value {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.admin-bento__hint {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.admin-bento__tile--wide {
  grid-column: 1 / -1;
}

.admin-bento--quartet {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.admin-bento__tile--half {
  grid-column: span 2;
}

@media (max-width: 1100px) {
  .admin-bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .admin-bento,
  .admin-bento--quartet {
    grid-template-columns: minmax(0, 1fr);
  }

  .admin-bento__tile--half {
    grid-column: span 1;
  }
}

.admin-bento__note {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-snug);
}

.admin-bento__tile.is-ok {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--success) 22%, transparent);
}

.admin-bento__tile.is-warn {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--warning) 30%, transparent);
}

.admin-bento__tile.is-bad {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--error) 34%, transparent);
}

.admin-service-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-service-list li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
}

.admin-service-dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-text-muted);
}

.admin-service-dot.is-ok {
  background: var(--success);
}

.admin-service-dot.is-warn {
  background: var(--warning);
}

.admin-service-dot.is-bad {
  background: var(--error);
}

.admin-service-label {
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-service-value {
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.admin-table td.is-bad {
  color: var(--color-error);
}

.admin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: var(--space-3);
}

.admin-wide {
  grid-column: 1 / -1;
}

.admin-stat {
  display: grid;
  gap: var(--space-1);
}

.admin-stat-label {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.admin-stat-value {
  font-size: var(--text-xl);
  line-height: var(--leading-tight);
}

.admin-stat-value.is-bad,
.is-bad {
  color: var(--color-error);
}

.admin-list,
.admin-settings {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-inline-start: var(--space-4);
}

.admin-settings {
  padding: 0;
  list-style: none;
}

.admin-settings li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  padding-block: var(--space-2);
  border-block-end: var(--ui-border);
}

.admin-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-stat-grid li {
  display: grid;
  gap: var(--space-1);
}

.admin-table-wrap {
  overflow-x: auto;
}

.admin-table {
  inline-size: 100%;
  border-collapse: collapse;
  font-size: var(--text-xs);
}

.admin-table th,
.admin-table td {
  padding: var(--space-2);
  border-block-end: var(--ui-border);
  text-align: start;
  white-space: nowrap;
}

.admin-table th {
  color: var(--color-text-secondary);
  font-weight: var(--weight-medium);
}

.admin-runbook {
  display: grid;
  gap: var(--space-2);
}

.admin-acc summary {
  cursor: pointer;
  font-weight: var(--weight-semibold);
}

.admin-acc p {
  margin: var(--space-2) 0 0;
  color: var(--color-text-secondary);
  line-height: var(--leading-normal);
}

.admin-ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (pointer: coarse), (max-width: 767px) {
  .admin-gate__card {
    padding: var(--space-4);
  }
}

@media (max-width: 640px) {
  .admin-page {
    padding: var(--space-4) var(--space-3) var(--space-8);
  }
}
</style>
