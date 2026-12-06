<template>
  <section :id="'admin-panel-people'" class="admin-section" aria-label="Люди">
    <AdminStatsStrip class="admin-span-12" :items="summary" :columns="4" />

    <AdminPanel class="admin-span-6" title="Регистрации" subtitle="по дням за 30 дней">
      <p v-if="statsState === 'loading'" class="admin-muted">Считаю регистрации…</p>
      <AdminEmpty
        v-else-if="statsState === 'error'"
        title="Не удалось загрузить регистрации"
        :text="statsError"
      />
      <AdminLineChart
        v-else-if="stats?.signups.length"
        :series="stats.signups"
        label="Регистрации"
        unit="регистраций"
      />
      <p v-else class="admin-muted">Нет данных за период</p>
    </AdminPanel>

    <AdminPanel class="admin-span-6" title="Активность" subtitle="у кого последняя синхронизация в этот день">
      <p v-if="statsState === 'loading'" class="admin-muted">Считаю активность…</p>
      <AdminEmpty
        v-else-if="statsState === 'error'"
        title="Не удалось загрузить активность"
        :text="statsError"
      />
      <AdminLineChart
        v-else-if="stats?.activity.length"
        :series="stats.activity"
        label="Активность"
        unit="человек"
      />
      <p v-else class="admin-muted">Нет данных за период</p>
    </AdminPanel>

    <AdminPanel class="admin-span-5" title="Способы входа" subtitle="откуда приходят аккаунты">
      <AdminRowList v-if="providers.length" :items="providerItems" />
      <p v-else class="admin-muted">Нет данных</p>
    </AdminPanel>

    <AdminPanel
      class="admin-span-7"
      title="Записи"
      :subtitle="`${users.length} в выборке, последние 100`"
    >
      <AdminTable
        :columns="columns"
        :rows="userRows"
        row-key="id"
        empty-text="Пока нет пользователей. Появятся после первой регистрации."
      />
    </AdminPanel>
  </section>
</template>

<script setup lang="ts">
import {
  formatAdminDate,
  type AdminState,
  type AdminUser,
  type SummaryItem,
  type UserStats,
} from '~/composables/useAdminConsole'
import type { AdminColumn } from '~/components/admin/AdminTable.vue'

const props = defineProps<{
  summary: SummaryItem[]
  stats: UserStats | null
  statsState: AdminState
  statsError: string
  providers: Array<{ provider: string; count: number }>
  users: AdminUser[]
}>()

const columns: AdminColumn[] = [
  { key: 'name', label: 'Имя' },
  { key: 'email', label: 'Email' },
  { key: 'provider', label: 'Провайдер' },
  { key: 'created', label: 'Создан' },
  { key: 'lastLogin', label: 'Последний вход' },
]

const providerItems = computed(() =>
  props.providers.map((item) => ({
    id: item.provider,
    label: item.provider,
    value: item.count,
  }))
)

const userRows = computed(() =>
  props.users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    provider: user.provider,
    created: formatAdminDate(user.createdAt),
    lastLogin: user.lastLoginAt ? formatAdminDate(user.lastLoginAt) : '—',
  }))
)
</script>

<style scoped lang="scss">
.admin-section {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--panel-gap);
  min-width: 0;
}

.admin-span-12,
.admin-span-7,
.admin-span-6,
.admin-span-5 {
  min-width: 0;
}

.admin-span-12 {
  grid-column: span 12;
}

.admin-span-7 {
  grid-column: span 7;
}

.admin-span-6 {
  grid-column: span 6;
}

.admin-span-5 {
  grid-column: span 5;
}

.admin-muted {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

@media (max-width: 1100px) {
  .admin-section {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .admin-span-12,
  .admin-span-7,
  .admin-span-6,
  .admin-span-5 {
    grid-column: span 6;
  }
}

@include mobile {
  .admin-section {
    grid-template-columns: minmax(0, 1fr);
  }

  .admin-span-12,
  .admin-span-7,
  .admin-span-6,
  .admin-span-5 {
    grid-column: 1 / -1;
  }
}
</style>
