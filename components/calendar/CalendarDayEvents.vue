<template>
  <ul class="day-events">
    <li v-for="event in orderedEvents" :key="event.id">
      <CalendarItemCard
        :title="event.title"
        :time="event.time"
        kind="event"
        title-action
        :title-action-label="`Изменить событие «${event.title}»`"
        @open="emit('edit-event', event.id)"
        :details-id="`${headingId}-event-${event.id}-details`"
        :expanded="expandedId === event.id"
        :toggle-label="`${expandedId === event.id ? 'Свернуть' : 'Показать'} сведения о событии «${event.title}»`"
        @toggle-details="expandedId = expandedId === event.id ? null : event.id"
      >
        <template #actions>
          <AppButton type="button" size="md" variant="ghost" @click="emit('edit-event', event.id)">
            <Pencil :size="16" aria-hidden="true" />
            Изменить
          </AppButton>
          <AppButton
            type="button"
            size="md"
            variant="ghost"
            class="calendar-item-card__danger-action"
            @click="emit('delete-event', event.id)"
          >
            <Trash2 :size="16" aria-hidden="true" />
            Удалить событие
          </AppButton>
        </template>
      </CalendarItemCard>
    </li>
  </ul>
</template>

<script setup lang="ts">
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import type { CalendarEvent } from '~/types/calendarEvent.types'

const props = defineProps<{ dateKey: string; events: CalendarEvent[] }>()
const emit = defineEmits<{ 'edit-event': [id: string]; 'delete-event': [id: string] }>()
const headingId = useId()
const expandedId = ref<string | null>(null)
const orderedEvents = computed(() =>
  [...props.events].sort((a, b) => (a.time || '24:00').localeCompare(b.time || '24:00')),
)

watch(() => props.dateKey, () => {
  expandedId.value = null
})
</script>

<style scoped lang="scss">
.day-events {
  list-style: none;
  padding: 0;
  margin: 0;
}

.day-events > li + li {
  border-block-start: var(--ui-border);
}
</style>
