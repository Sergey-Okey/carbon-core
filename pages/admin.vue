<template>
  <div class="admin-page">
    <AdminBrowserFrame
      v-if="view === 'panel' && overview"
      :busy="busy"
      @refresh="refreshAll"
      @logout="logout"
    >
      <AdminTabs v-model="tab" :sections="sections" />

      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>

      <OverviewSection
        v-if="tab === 'overview'"
        :overview="overview"
        :uptime="uptimeLabel"
        :attention="attentionItems"
        :metrics="overviewMetrics"
        :stats="stats"
        :stats-state="statsState"
        :stats-error="statsError"
        :users="users"
        :recent="recentUsers"
        @open="openTab"
      />

      <PeopleSection
        v-else-if="tab === 'people'"
        :summary="userStripItems"
        :stats="stats"
        :stats-state="statsState"
        :stats-error="statsError"
        :providers="providerRows"
        :users="users"
      />

      <SystemSection
        v-else-if="tab === 'system'"
        :hardware="hardwareRows"
        :tables="tableRows"
        :table-subtitle="tableSubtitle"
        :counters="counterRows"
        :services="serviceRows"
        :settings="settingRows"
        :runbook="overview.runbook"
      />

      <QualitySection
        v-else-if="tab === 'quality'"
        :summary="seoStripItems"
        :seo-origin="seo?.origin ?? 'свой сайт'"
        :seo-state="seoState"
        :seo-error="seoError"
        :pages="seoRows"
        :tests-state="testsState"
        :tests-error="testsError"
        :status="testStatus"
        :run-line="testRunLine"
        :total-files="tests?.totalFiles ?? 0"
        :total-cases="tests?.totalCases ?? 0"
        :zones="tests?.zones ?? []"
        :newest-files="tests?.newestFiles ?? []"
      />

      <SecuritySection
        v-else-if="tab === 'security'"
        :summary="securityStripItems"
        :headers="headerRows"
        :state="securityState"
        :error="securityError"
        :checked-at="security ? formatAdminDate(security.checkedAt) : '—'"
      />
    </AdminBrowserFrame>

    <section v-else-if="view === 'loading'" class="admin-gate" aria-busy="true">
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
  </div>
</template>

<script setup lang="ts">
import { formatAdminDate, useAdminConsole } from '~/composables/useAdminConsole'
import OverviewSection from '~/components/admin/sections/OverviewSection.vue'
import PeopleSection from '~/components/admin/sections/PeopleSection.vue'
import SystemSection from '~/components/admin/sections/SystemSection.vue'
import QualitySection from '~/components/admin/sections/QualitySection.vue'
import SecuritySection from '~/components/admin/sections/SecuritySection.vue'

definePageMeta({ layout: 'admin' })
useSeoMeta({
  title: 'Админ-панель · COF Board',
  description: 'Защищённая панель управления COF Board.',
  robots: 'noindex, nofollow',
})

const {
  view,
  tab,
  busy,
  error,
  form,
  overview,
  users,
  stats,
  statsError,
  statsState,
  seo,
  seoRows,
  seoError,
  seoState,
  tests,
  testsError,
  testsState,
  security,
  securityError,
  securityState,
  sections,
  uptimeLabel,
  hardwareRows,
  userStripItems,
  overviewMetrics,
  attentionItems,
  recentUsers,
  providerRows,
  tableRows,
  tableSubtitle,
  counterRows,
  serviceRows,
  settingRows,
  seoStripItems,
  securityStripItems,
  headerRows,
  testStatus,
  testRunLine,
  refreshAll,
  submitLogin,
  submitSetup,
  logout,
  openTab,
} = useAdminConsole()
</script>

<style scoped lang="scss">
.admin-page {
  min-block-size: 100%;
  padding: var(--space-6) var(--space-4) calc(var(--space-16) + var(--space-6));
  background-color: var(--admin-surface);
  background-image:
    radial-gradient(circle at 1px 1px, var(--admin-grid-dot) 1px, transparent 0),
    radial-gradient(120% 70% at 62% -12%, color-mix(in srgb, var(--admin-glow) 26%, transparent), transparent 62%);
  background-size: 22px 22px, 100% 100%;
  background-attachment: fixed, fixed;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}

.admin-error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--text-sm);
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
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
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

@media (pointer: coarse), (max-width: 767px) {
  .admin-gate__card {
    padding: var(--space-4);
  }
}

@include mobile {
  .admin-page {
    padding: var(--space-4) var(--space-2);
  }
}
</style>
