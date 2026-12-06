<template>
  <section :id="'admin-panel-overview'" class="admin-section" aria-label="Обзор">
    <AdminPanel class="admin-span-7" title="Состояние сервера" :subtitle="`Node ${overview.server.node}`">
      <div class="admin-hero">
        <div class="admin-hero__status">
          <span class="admin-hero__dot" :class="overview.server.ok ? 'is-ok' : 'is-bad'" aria-hidden="true" />
          <strong class="admin-hero__state">{{ overview.server.ok ? 'Онлайн' : 'Не в сети' }}</strong>
          <p class="admin-hero__meta">
            uptime {{ uptime }} · Node {{ overview.server.node }} · {{ overview.server.platform }}
          </p>
          <p class="admin-hero__deploy">Деплой: {{ overview.server.deploy.line || 'нет записи' }}</p>
        </div>
        <div class="admin-hero__facts">
          <p class="admin-hero__facts-title">Что важно</p>
          <ul>
            <li><span>Проверка сервера</span><strong>{{ formatAdminDate(overview.server.time) }}</strong></li>
            <li><span>Платформа</span><strong>{{ overview.server.platform }}</strong></li>
            <li><span>Деплой</span><strong>{{ overview.server.deploy.line || 'нет записи' }}</strong></li>
          </ul>
        </div>
      </div>
    </AdminPanel>

    <AdminPanel class="admin-span-5" title="Требует внимания" subtitle="что проверить первым">
      <ul class="admin-attention">
        <li v-for="item in attention" :key="item.id">
          <button type="button" class="admin-attention__row" @click="emit('open', item.tab)">
            <span class="admin-attention__dot" :class="`is-${item.tone}`" aria-hidden="true" />
            <span class="admin-attention__copy">
              <strong>{{ item.title }}</strong>
              <span>{{ item.detail }}</span>
            </span>
            <span class="admin-attention__meta">
              <span class="admin-attention__badge" :class="`is-${item.tone}`">
                {{ attentionToneLabel(item.tone) }}
              </span>
              <span v-if="item.tab" class="admin-attention__action">Открыть</span>
            </span>
          </button>
        </li>
      </ul>
    </AdminPanel>

    <AdminStatsStrip class="admin-span-12" :items="metrics" :columns="4" />

    <AdminPanel
      class="admin-span-12"
      title="Активность за 30 дней"
      subtitle="у кого последняя синхронизация в этот день"
    >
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

    <AdminPanel
      class="admin-span-12"
      title="Последние регистрации"
      :subtitle="`последние ${recent.length} из ${users.length}`"
    >
      <AdminTable
        :columns="columns"
        :rows="recentRows"
        row-key="id"
        empty-text="Пока нет пользователей. Появятся после первой регистрации."
      />
      <template #footer>
        <AppButton variant="ghost" size="sm" type="button" @click="emit('open', 'people')">
          Все пользователи
        </AppButton>
      </template>
    </AdminPanel>
  </section>
</template>

<script setup lang="ts">
import {
  attentionToneLabel,
  formatAdminDate,
  type AdminState,
  type AdminUser,
  type AttentionItem,
  type Overview,
  type SummaryItem,
  type UserStats,
} from '~/composables/useAdminConsole'
import type { AdminColumn } from '~/components/admin/AdminTable.vue'

const props = defineProps<{
  overview: Overview
  uptime: string
  attention: AttentionItem[]
  metrics: SummaryItem[]
  stats: UserStats | null
  statsState: AdminState
  statsError: string
  users: AdminUser[]
  recent: AdminUser[]
}>()

const emit = defineEmits<{ (e: 'open', tab: AttentionItem['tab']): void }>()

const columns: AdminColumn[] = [
  { key: 'name', label: 'Имя' },
  { key: 'email', label: 'Email' },
  { key: 'provider', label: 'Провайдер' },
  { key: 'created', label: 'Создан' },
  { key: 'lastLogin', label: 'Последний вход' },
]

const recentRows = computed(() =>
  props.recent.map((user) => ({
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

.admin-span-12 {
  grid-column: span 12;
}

.admin-span-7 {
  grid-column: span 7;
}

.admin-span-5 {
  grid-column: span 5;
}

.admin-hero {
  display: grid;
  gap: var(--space-4);
  align-content: start;
}

.admin-hero__status {
  display: grid;
  gap: var(--space-2);
}

.admin-hero__dot {
  inline-size: 10px;
  block-size: 10px;
  border-radius: var(--radius-full);
  background: var(--color-text-muted);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--admin-glow) 18%, transparent);
}

.admin-hero__dot.is-ok {
  background: var(--color-success);
}

.admin-hero__dot.is-bad {
  background: var(--color-error);
}

.admin-hero__state {
  color: var(--color-text-primary);
  font-size: clamp(1.6rem, 2.6vw, 2.4rem);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: -0.02em;
}

.admin-hero__meta {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.admin-hero__deploy {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  overflow-wrap: break-word;
}

.admin-hero__facts {
  display: grid;
  gap: var(--space-2);
  padding-block-start: var(--space-3);
  border-block-start: 1px solid var(--ui-border-color);
}

.admin-hero__facts-title {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
}

.admin-hero__facts ul {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-hero__facts li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  font-size: var(--text-xs);
}

.admin-hero__facts span {
  color: var(--color-text-secondary);
}

.admin-hero__facts strong {
  min-width: 0;
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
  text-align: end;
  overflow-wrap: break-word;
}

.admin-attention {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-attention__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;
  inline-size: 100%;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
  transition: background var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--admin-glow) 10%, transparent);

    .admin-attention__action {
      color: var(--color-text-primary);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--admin-glow-strong);
    outline-offset: 2px;
  }
}

.admin-attention__dot {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  margin-block-start: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--color-text-muted);
}

.admin-attention__dot.is-bad {
  background: var(--color-error);
}

.admin-attention__dot.is-warn {
  background: var(--color-warning);
}

.admin-attention__dot.is-info {
  background: var(--admin-glow-strong);
}

.admin-attention__dot.is-ok {
  background: var(--color-success);
}

.admin-attention__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.admin-attention__copy strong {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  overflow-wrap: break-word;
}

.admin-attention__copy span {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-snug);
  overflow-wrap: break-word;
}

.admin-attention__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 0 auto;
}

.admin-attention__badge {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.admin-attention__badge.is-bad {
  background: color-mix(in srgb, var(--color-error) 14%, transparent);
  color: var(--color-error);
}

.admin-attention__badge.is-warn {
  background: color-mix(in srgb, var(--color-warning) 14%, transparent);
  color: var(--color-warning);
}

.admin-attention__badge.is-info {
  background: color-mix(in srgb, var(--admin-glow) 16%, transparent);
  color: var(--admin-badge-info-ink);
}

.admin-attention__badge.is-ok {
  background: color-mix(in srgb, var(--color-success) 14%, transparent);
  color: var(--color-success);
}

.admin-attention__action {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  white-space: nowrap;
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
  .admin-span-5 {
    grid-column: 1 / -1;
  }
}
</style>
