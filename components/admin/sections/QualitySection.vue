<template>
  <section :id="'admin-panel-quality'" class="admin-section" aria-label="Качество">
    <AdminStatsStrip class="admin-span-12" :items="summary" :columns="4" />

    <AdminPanel
      class="admin-span-7"
      title="Страницы сайта"
      :subtitle="seoOrigin"
    >
      <p v-if="seoState === 'loading'" class="admin-muted">Проверяю страницы…</p>
      <AdminEmpty v-else-if="seoState === 'error'" title="Страницы не проверились" :text="seoError" />
      <AdminTable
        v-else
        :columns="pageColumns"
        :rows="pageRows"
        row-key="path"
        empty-text="Страниц не нашлось"
      >
        <template #cell-status="{ value }">
          <span :class="{ 'is-bad': Number(value) !== 200 }">{{ value || '—' }}</span>
        </template>
        <template #cell-title="{ row }">
          <span :class="{ 'is-bad': !row.titleOk }">{{ row.title }}</span>
        </template>
        <template #cell-description="{ row }">
          <span :class="{ 'is-bad': !row.descriptionOk }">{{ row.description }}</span>
        </template>
        <template #cell-og="{ row }">
          <span :class="{ 'is-bad': !row.ogOk }">{{ row.og }}</span>
        </template>
      </AdminTable>
    </AdminPanel>

    <AdminPanel
      class="admin-span-5"
      title="Тесты и инвентарь"
      :subtitle="statusNote"
      :tone="status.tone"
    >
      <p v-if="testsState === 'error'" class="admin-muted">{{ testsError }}</p>
      <AdminEmpty
        v-else-if="testsState === 'empty'"
        title="Манифест не собран"
        text="Соберите список тестов: npm run tests:manifest"
      />
      <template v-else>
        <p class="admin-testrun__status" :class="`is-${status.tone}`">
          <span class="admin-testrun__dot" aria-hidden="true" />
          {{ status.text }}
        </p>
        <p v-if="runLine" class="admin-testrun__line">{{ runLine }}</p>
        <p class="admin-testrun__line">Инвентарь: файлов {{ totalFiles }} · найдено объявлений тестов {{ totalCases }}</p>

        <div class="admin-testrun__block">
          <p class="admin-subhead">Зоны инвентаря</p>
          <AdminRowList :items="zoneItems" />
        </div>

        <div class="admin-testrun__block">
          <p class="admin-subhead">Свежие правки</p>
          <AdminRowList :items="fileItems" />
        </div>
      </template>
    </AdminPanel>
  </section>
</template>

<script setup lang="ts">
import type { AdminTone, SeoPage, SummaryItem } from '~/composables/useAdminConsole'
import type { AdminColumn } from '~/components/admin/AdminTable.vue'

const props = defineProps<{
  summary: SummaryItem[]
  seoOrigin: string
  seoState: 'loading' | 'error' | 'ready'
  seoError: string
  pages: SeoPage[]
  testsState: 'ready' | 'error' | 'empty'
  testsError: string
  status: { text: string; tone: AdminTone }
  runLine: string
  totalFiles: number
  totalCases: number
  zones: Array<{ id: string; label: string; files: number; cases: number }>
  newestFiles: Array<{ path: string; cases: number; bytes: number; updated: string }>
}>()

const pageColumns: AdminColumn[] = [
  { key: 'path', label: 'Адрес' },
  { key: 'status', label: 'Код', align: 'end' },
  { key: 'title', label: 'Заголовок, симв.', align: 'end' },
  { key: 'description', label: 'Описание, симв.', align: 'end' },
  { key: 'og', label: 'OG-картинка' },
  { key: 'kb', label: 'КБ', align: 'end' },
]

const pageRows = computed(() =>
  props.pages.map((page) => ({
    path: page.path,
    status: page.status,
    title: page.title ? page.title.length : '—',
    titleOk: Boolean(page.title),
    description: page.description ? page.description.length : '—',
    descriptionOk: Boolean(page.description),
    og: page.ogImage ? 'есть' : 'нет',
    ogOk: Boolean(page.ogImage),
    kb: Math.round(page.bytes / 1024),
  }))
)

const zoneItems = computed(() =>
  props.zones.map((zone) => ({
    id: zone.id,
    label: zone.label,
    value: `${zone.files} файлов / ${zone.cases} объявлений`,
  }))
)

const fileItems = computed(() =>
  props.newestFiles.map((file) => ({
    id: file.path,
    label: file.path,
    value: file.updated,
  }))
)

const statusNote = computed(() => {
  if (props.testsState === 'empty') return 'история Node-прогонов этой машины'
  return 'последний Node-прогон · отдельно от инвентаря'
})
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

.is-bad {
  color: var(--color-error);
}

.admin-testrun__status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  overflow-wrap: break-word;
}

.admin-testrun__status.is-ok {
  color: var(--color-success);
}

.admin-testrun__status.is-bad {
  color: var(--color-error);
}

.admin-testrun__status.is-idle {
  color: var(--color-text-muted);
}

.admin-testrun__dot {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: currentcolor;
}

.admin-testrun__line {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-snug);
}

.admin-testrun__block {
  display: grid;
  gap: var(--space-1);
  padding-block-start: var(--space-3);
  border-block-start: 1px solid var(--ui-border-color);
}

.admin-subhead {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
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
