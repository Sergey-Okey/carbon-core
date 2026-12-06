<template>
  <section :id="'admin-panel-system'" class="admin-section" aria-label="Система">
    <AdminPanel class="admin-span-5" title="Железо" subtitle="процесс, нагрузка, диск и бэкап">
      <AdminRowList :items="hardware" />
    </AdminPanel>

    <AdminPanel
      class="admin-span-7"
      title="Таблицы базы"
      :subtitle="tableSubtitle"
    >
      <AdminTable
        :columns="tableColumns"
        :rows="tables"
        row-key="name"
        empty-text="База не подключена или таблиц ещё нет"
      />
    </AdminPanel>

    <AdminPanel class="admin-span-5" title="Счётчики" subtitle="что лежит в базе">
      <AdminRowList :items="counters" />
    </AdminPanel>

    <AdminPanel class="admin-span-7" title="Сервисы" subtitle="что подключено и чем это видно">
      <AdminRowList :items="services" />
    </AdminPanel>

    <AdminPanel class="admin-span-6" title="Настройки .env" subtitle="что задано в окружении">
      <AdminTable :columns="settingColumns" :rows="settings" row-key="id">
        <template #cell-value="{ row, value }">
          <span :class="{ 'is-bad': !row.ok }">{{ value }}</span>
        </template>
      </AdminTable>
      <p class="admin-muted">
        Значения секретов здесь не показываются. Менять ключи можно только через .env на сервере,
        после изменения — перезапуск сервиса.
      </p>
    </AdminPanel>

    <AdminPanel class="admin-span-6" title="Инструкции" subtitle="что делать, если сломалось">
      <div class="admin-runbook">
        <details v-for="item in runbook" :key="item.title" class="admin-acc">
          <summary>{{ item.title }}</summary>
          <p>{{ item.text }}</p>
        </details>
      </div>
    </AdminPanel>
  </section>
</template>

<script setup lang="ts">
import type { HardwareRow, RowItem } from '~/composables/useAdminConsole'
import type { AdminColumn } from '~/components/admin/AdminTable.vue'

defineProps<{
  hardware: HardwareRow[]
  tables: Array<{ name: string; rows: number; mb: number }>
  tableSubtitle: string
  counters: RowItem[]
  services: RowItem[]
  settings: Array<{ id: string; label: string; value: string; ok: boolean }>
  runbook: Array<{ title: string; text: string }>
}>()

const tableColumns: AdminColumn[] = [
  { key: 'name', label: 'Таблица' },
  { key: 'rows', label: 'Строк', align: 'end' },
  { key: 'mb', label: 'Размер, МБ', align: 'end' },
]

const settingColumns: AdminColumn[] = [
  { key: 'label', label: 'Параметр' },
  { key: 'value', label: 'Значение', align: 'end' },
]
</script>

<style scoped lang="scss">
.admin-section {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--panel-gap);
  min-width: 0;
}

.admin-span-7,
.admin-span-6,
.admin-span-5 {
  min-width: 0;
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
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.is-bad {
  color: var(--color-error);
}

.admin-runbook {
  display: grid;
  gap: var(--space-2);
}

.admin-acc summary {
  cursor: pointer;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.admin-acc p {
  margin: var(--space-2) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

@media (max-width: 1100px) {
  .admin-section {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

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

  .admin-span-7,
  .admin-span-6,
  .admin-span-5 {
    grid-column: 1 / -1;
  }
}
</style>
