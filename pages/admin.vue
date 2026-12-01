<template>
  <div class="admin-page">
    <div class="admin-shell">
      <header class="admin-head">
        <div>
          <p class="admin-kicker">Защищённый контур</p>
          <h1 class="admin-title">Админ-панель</h1>
        </div>
        <div v-if="view === 'panel'" class="admin-head-actions">
          <span class="admin-chip">{{ sessionLogin }}</span>
          <button class="admin-btn admin-btn--ghost" type="button" :disabled="busy" @click="refreshAll">
            Обновить
          </button>
          <button class="admin-btn admin-btn--ghost" type="button" :disabled="busy" @click="logout">
            Выйти
          </button>
        </div>
      </header>

      <section v-if="view === 'loading'" class="admin-card admin-card--center">
        <p class="admin-muted">Проверяю доступ…</p>
      </section>

      <section v-else-if="view === 'setup'" class="admin-card admin-card--auth">
        <h2 class="admin-card-title">Первый вход</h2>
        <p class="admin-muted">
          Код установки выдаётся один раз. После создания админа он больше не нужен, а вход —
          по логину и паролю.
        </p>
        <form class="admin-form" @submit.prevent="submitSetup">
          <label class="admin-label">
            Логин
            <input v-model="form.login" class="admin-input" type="text" autocomplete="username" maxlength="32" required />
          </label>
          <label class="admin-label">
            Код установки
            <input v-model="form.setupToken" class="admin-input" type="text" autocomplete="one-time-code" required />
          </label>
          <label class="admin-label">
            Новый пароль (не короче 12 символов)
            <input
              v-model="form.password"
              class="admin-input"
              type="password"
              autocomplete="new-password"
              minlength="12"
              required
            />
          </label>
          <label class="admin-label">
            Пароль ещё раз
            <input
              v-model="form.confirm"
              class="admin-input"
              type="password"
              autocomplete="new-password"
              minlength="12"
              required
            />
          </label>
          <button class="admin-btn admin-btn--primary" type="submit" :disabled="busy">
            {{ busy ? 'Создаю…' : 'Создать админа' }}
          </button>
        </form>
        <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      </section>

      <section v-else-if="view === 'auth'" class="admin-card admin-card--auth">
        <h2 class="admin-card-title">Вход</h2>
        <p class="admin-muted">Доступ только для владельца проекта.</p>
        <form class="admin-form" @submit.prevent="submitLogin">
          <label class="admin-label">
            Логин
            <input v-model="form.login" class="admin-input" type="text" autocomplete="username" required />
          </label>
          <label class="admin-label">
            Пароль
            <input
              v-model="form.password"
              class="admin-input"
              type="password"
              autocomplete="current-password"
              required
            />
          </label>
          <button class="admin-btn admin-btn--primary" type="submit" :disabled="busy">
            {{ busy ? 'Проверяю…' : 'Войти' }}
          </button>
        </form>
        <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      </section>

      <template v-else-if="view === 'panel' && overview">
        <nav class="admin-tabs" role="tablist" aria-label="Разделы админки">
          <button
            v-for="item in tabs"
            :id="`admin-tab-${item.id}`"
            :key="item.id"
            type="button"
            role="tab"
            class="admin-tab"
            :class="{ 'is-active': tab === item.id }"
            :aria-selected="tab === item.id"
            :aria-controls="`admin-panel-${item.id}`"
            @click="tab = item.id"
          >
            {{ item.label }}
          </button>
        </nav>

        <p v-if="error" class="admin-error" role="alert">{{ error }}</p>

        <section
          v-if="tab === 'overview'"
          id="admin-panel-overview"
          role="tabpanel"
          aria-labelledby="admin-tab-overview"
          class="admin-grid"
        >
          <article class="admin-card admin-stat">
            <span class="admin-stat-label">Сервер</span>
            <strong class="admin-stat-value" :class="{ 'is-bad': !overview.server.ok }">
              {{ overview.server.ok ? 'Онлайн' : 'Проблема' }}
            </strong>
            <span class="admin-muted">Uptime {{ uptimeLabel }}</span>
          </article>
          <article class="admin-card admin-stat">
            <span class="admin-stat-label">Деплой</span>
            <strong class="admin-stat-value" :class="{ 'is-bad': !overview.server.deploy.ok }">
              {{ overview.server.deploy.ok ? 'Успешен' : 'Нет отметки' }}
            </strong>
            <span class="admin-muted admin-ellipsis">{{ overview.server.deploy.line || 'лог недоступен' }}</span>
          </article>
          <article class="admin-card admin-stat">
            <span class="admin-stat-label">База данных</span>
            <strong class="admin-stat-value">{{ overview.server.databaseLatencyMs ?? '—' }} мс</strong>
            <span class="admin-muted">{{ overview.settings.database ? 'подключена' : 'не настроена' }}</span>
          </article>
          <article class="admin-card admin-stat">
            <span class="admin-stat-label">Пользователи</span>
            <strong class="admin-stat-value">{{ overview.counts.users }}</strong>
            <span class="admin-muted">записей в базе</span>
          </article>
          <article class="admin-card admin-stat">
            <span class="admin-stat-label">Диск</span>
            <strong class="admin-stat-value">
              {{ overview.server.disk ? `${overview.server.disk.freeGb} ГБ` : '—' }}
            </strong>
            <span class="admin-muted">
              {{ overview.server.disk ? `свободно из ${overview.server.disk.totalGb} ГБ` : 'нет данных' }}
            </span>
          </article>
          <article class="admin-card admin-stat">
            <span class="admin-stat-label">Память</span>
            <strong class="admin-stat-value">{{ overview.server.memoryRssMb }} МБ</strong>
            <span class="admin-muted">Node {{ overview.server.node }}</span>
          </article>

          <article class="admin-card admin-wide">
            <h2 class="admin-card-title">Что важно</h2>
            <ul class="admin-list">
              <li>Проверка сервера: {{ overview.server.time }}</li>
              <li>Платформа: {{ overview.server.platform }}</li>
              <li>Деплой: {{ overview.server.deploy.line || 'нет записи' }}</li>
              <li>AI: {{ overview.settings.aiConfigured ? 'настроен' : 'нет ключа' }}</li>
              <li>Push: {{ overview.settings.pushConfigured ? 'настроен' : 'нет ключей' }}</li>
            </ul>
          </article>
        </section>

        <section
          v-else-if="tab === 'users'"
          id="admin-panel-users"
          role="tabpanel"
          aria-labelledby="admin-tab-users"
          class="admin-card"
        >
          <div class="admin-card-head">
            <h2 class="admin-card-title">Пользователи</h2>
            <span class="admin-muted">{{ users.length }} записей</span>
          </div>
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
        </section>

        <section
          v-else-if="tab === 'data'"
          id="admin-panel-data"
          role="tabpanel"
          aria-labelledby="admin-tab-data"
          class="admin-grid"
        >
          <article v-for="row in dataRows" :key="row.label" class="admin-card admin-stat">
            <span class="admin-stat-label">{{ row.label }}</span>
            <strong class="admin-stat-value">{{ row.value }}</strong>
          </article>
        </section>

        <section
          v-else-if="tab === 'settings'"
          id="admin-panel-settings"
          role="tabpanel"
          aria-labelledby="admin-tab-settings"
          class="admin-card"
        >
          <h2 class="admin-card-title">Настройки проекта</h2>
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
        </section>

        <section
          v-else-if="tab === 'runbook'"
          id="admin-panel-runbook"
          role="tabpanel"
          aria-labelledby="admin-tab-runbook"
          class="admin-runbook"
        >
          <details v-for="item in overview.runbook" :key="item.title" class="admin-card admin-acc">
            <summary>{{ item.title }}</summary>
            <p>{{ item.text }}</p>
          </details>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useSeoMeta({
  title: 'Админ-панель · Core of Life',
  description: 'Защищённая панель управления Core of Life.',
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

const view = ref<'loading' | 'auth' | 'setup' | 'panel'>('loading')
const tab = ref('overview')
const busy = ref(false)
const error = ref('')
const sessionLogin = ref('')
const overview = ref<Overview | null>(null)
const users = ref<AdminUser[]>([])
const form = reactive({ login: 'serge', password: '', setupToken: '', confirm: '' })

const tabs = [
  { id: 'overview', label: 'Обзор' },
  { id: 'users', label: 'Пользователи' },
  { id: 'data', label: 'Данные' },
  { id: 'settings', label: 'Настройки' },
  { id: 'runbook', label: 'Инструкции' },
]

const uptimeLabel = computed(() => {
  const seconds = overview.value?.server.uptimeSeconds || 0
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days) return `${days} д ${hours} ч`
  if (hours) return `${hours} ч ${minutes} мин`
  return `${minutes} мин`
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
  padding: var(--space-6) var(--space-4) var(--space-10);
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
  gap: var(--space-4);
}

.admin-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
}

.admin-kicker {
  margin: 0 0 var(--space-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.admin-title {
  margin: 0;
  font-size: var(--text-2xl);
  line-height: var(--leading-tight);
}

.admin-head-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.admin-chip {
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
}

.admin-card {
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 88%, transparent);
}

.admin-card--center,
.admin-card--auth {
  max-inline-size: 520px;
  margin: clamp(var(--space-8), 8vh, var(--space-12)) auto 0;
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

.admin-form {
  display: grid;
  gap: var(--space-3);
  margin-block-start: var(--space-4);
}

.admin-label {
  display: grid;
  gap: var(--space-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.admin-input {
  inline-size: 100%;
  min-block-size: var(--control-height-sm);
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
}

.admin-input:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}

.admin-btn {
  min-block-size: var(--control-height-sm);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-full);
  border: var(--ui-border);
  background: var(--color-surface-2);
  color: var(--color-text-primary);
  font: inherit;
  cursor: pointer;
}

.admin-btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.admin-btn--primary {
  border-color: transparent;
  background: var(--color-accent);
  color: var(--color-accent-ink, var(--color-bg));
  font-weight: var(--weight-semibold);
}

.admin-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.admin-error {
  margin-block-start: var(--space-3);
  color: var(--color-error);
}

.admin-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.admin-tab {
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  cursor: pointer;
}

.admin-tab:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.admin-tab.is-active {
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
  border-color: color-mix(in srgb, var(--color-accent) 50%, transparent);
  color: var(--color-text-primary);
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
  .admin-btn,
  .admin-tab {
    min-block-size: var(--touch-target);
  }

  .admin-input {
    font-size: 16px;
  }
}

@media (max-width: 640px) {
  .admin-page {
    padding: var(--space-4) var(--space-3) var(--space-8);
  }

  .admin-head-actions {
    inline-size: 100%;
    justify-content: flex-start;
    flex-wrap: wrap;
  }
}
</style>
