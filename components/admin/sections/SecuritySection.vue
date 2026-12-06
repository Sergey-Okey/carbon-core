<template>
  <section :id="'admin-panel-security'" class="admin-section" aria-label="Безопасность">
    <AdminStatsStrip class="admin-span-12" :items="summary" :columns="4" />

    <AdminPanel class="admin-span-7" title="Заголовки ответа" subtitle="что сайт говорит браузеру">
      <p v-if="state === 'loading'" class="admin-muted">Снимаю заголовки…</p>
      <AdminEmpty v-else-if="state === 'error'" title="Сайт не ответил на проверку" :text="error" />
      <AdminRowList v-else-if="headers.length" :items="headers" />
      <p v-else class="admin-muted">Сайт не ответил на проверку</p>
    </AdminPanel>

    <AdminPanel class="admin-span-5" title="Что ещё смотреть" subtitle="вне панели">
      <ul class="admin-list">
        <li>fail2ban и логи входов — на сервере, в панель не отдаются намеренно</li>
        <li>Второй фактор для админки — не нужен по решению владельца</li>
        <li>Аудит действий в панели — не ведётся</li>
        <li>Проверка выполнена: {{ checkedAt }}</li>
      </ul>
    </AdminPanel>
  </section>
</template>

<script setup lang="ts">
import type { AdminState, RowItem, SummaryItem } from '~/composables/useAdminConsole'

defineProps<{
  summary: SummaryItem[]
  headers: RowItem[]
  state: AdminState
  error: string
  checkedAt: string
}>()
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

.admin-muted {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.admin-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-inline-start: var(--space-4);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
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
