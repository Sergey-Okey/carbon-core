<template>
  <div class="admin-table-wrap">
    <p v-if="!rows.length" class="admin-table__empty">{{ emptyText }}</p>
    <table v-else class="admin-table">
      <thead>
        <tr>
          <th
            v-for="col in columns"
            :key="col.key"
            scope="col"
            :style="col.width ? { inlineSize: col.width } : undefined"
            :class="{ 'is-end': col.align === 'end' }"
          >
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row[rowKey])">
          <td
            v-for="col in columns"
            :key="col.key"
            :class="{ 'is-end': col.align === 'end', 'is-num': typeof row[col.key] === 'number' }"
          >
            <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]">
              {{ row[col.key] }}
            </slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
export type AdminColumn = {
  key: string
  label: string
  width?: string
  align?: 'start' | 'end'
}

withDefaults(
  defineProps<{
    columns: AdminColumn[]
    rows: Array<Record<string, unknown>>
    rowKey: string
    emptyText?: string
  }>(),
  { emptyText: 'Нет данных' }
)
</script>

<style scoped lang="scss">
.admin-table-wrap {
  inline-size: 100%;
  min-width: 0;
  overflow-x: auto;
}

.admin-table {
  inline-size: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.admin-table th {
  padding: var(--space-1) var(--space-2);
  border-block-end: 1px solid var(--ui-border-color);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-align: start;
  white-space: nowrap;
}

.admin-table td {
  padding: var(--space-2);
  border-block-end: 1px solid var(--ui-border-color);
  color: var(--color-text-secondary);
  text-align: start;
  white-space: nowrap;
}

.admin-table td.is-num {
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.admin-table th.is-end,
.admin-table td.is-end {
  text-align: end;
}

.admin-table__empty {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}
</style>
