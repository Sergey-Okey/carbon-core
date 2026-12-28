<template>
  <div ref="root" class="notification-center">
    <AppButton
      class="notification-trigger" data-tour="header-notifications"
      variant="ghost"
      icon-only
      :aria-label="triggerTitle"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      @click.stop="togglePanel"
    >
      <Bell :size="20" />
      <span v-if="unreadCount" class="badge" aria-hidden="true">
        {{ unreadCount > 9 ? '9+' : unreadCount }}
      </span>
    </AppButton>

    <Teleport to="body">
      <Transition name="sheet-backdrop">
        <button
          v-if="isOpen"
          type="button"
          class="sheet-backdrop"
          tabindex="-1"
          aria-label="Закрыть уведомления"
          @click="closeAndRestoreFocus"
        />
      </Transition>

      <Transition name="notification-panel">
        <section
          v-if="isOpen"
          ref="panel"
          class="notification-panel" :class="{ 'is-confirming': confirmingClear }"
          role="dialog"
          tabindex="-1"
          :aria-modal="mobile || undefined"
          aria-labelledby="notification-panel-title"
          @click.stop
          @keydown.esc.stop.prevent="closeAndRestoreFocus"
          @keydown.tab="keepMobileFocus"
        >
          <header class="panel-head">
            <div class="panel-title">
              <h3 id="notification-panel-title">Уведомления</h3>
              <span v-if="totalCount" class="panel-count">{{ totalCount }}</span>
            </div>
            <AppButton
              v-if="unreadCount"
              variant="ghost"
              icon-only
              aria-label="Прочитать всё"
              title="Прочитать всё"
              @click="markAllRead"
            >
              <CheckCheck :size="18" aria-hidden="true" />
            </AppButton>
            <AppButton
              variant="ghost"
              icon-only
              aria-label="Очистить уведомления"
              title="Очистить уведомления"
              :disabled="!totalCount || historyLoading || Boolean(busyId) || confirmingClear"
              @click="confirmClearHistory"
            >
              <PhBroom :size="18" aria-hidden="true" />
            </AppButton>
            <AppButton variant="ghost" icon-only aria-label="Закрыть" data-tour="notification-close" @click="closeAndRestoreFocus">
              <X :size="18" aria-hidden="true" />
            </AppButton>
          </header>

          <div
            v-if="historyLoading && !totalCount"
            class="panel-state panel-state--loading"
            role="status"
            aria-busy="true"
            aria-label="Загрузка уведомлений"
          >
            <div v-for="row in SKELETON_ROWS" :key="row" class="panel-state__row">
              <Skeleton variant="circle" size="sm" />
              <div class="panel-state__lines">
                <Skeleton variant="text" width="72%" />
                <Skeleton variant="text" size="sm" width="46%" />
              </div>
            </div>
          </div>

          <div
            v-else-if="historyError && !totalCount"
            class="panel-state panel-state--error"
            role="alert"
          >
            <AlertTriangle :size="20" aria-hidden="true" />
            <span class="panel-state__text">Не удалось загрузить уведомления</span>
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              :loading="historyLoading"
              :disabled="historyLoading"
              @click="retryHistory"
            >
              Повторить
            </AppButton>
          </div>

          <div
            v-else-if="totalCount"
            class="history-list"
            :aria-busy="historyLoading"
          >
            <section v-for="group in historyGroups" :key="group.key" class="history-group" role="list" :aria-label="group.label">
              <h4 class="history-group__heading">{{ group.label }}</h4>
              <article
                v-for="item in group.items"
              :key="item.id"
              class="history-item"
              :class="[item.type, { unread: !item.read }]"
              role="listitem"
            >
              <span class="history-icon" aria-hidden="true">
                <TimiAvatar v-if="item.title?.startsWith('Тими · ')" :size="24" />
                <PhUserPlus v-else-if="item.actionKind === 'accept-friend'" :size="22" weight="fill" />
                <PhStack v-else-if="item.actionKind === 'open-board'" :size="22" weight="fill" />
                <PhCheckCircle v-else-if="item.type === 'success'" :size="22" weight="fill" />
                <PhWarningCircle v-else-if="item.type === 'warning'" :size="22" weight="fill" />
                <PhXCircle v-else-if="item.type === 'error'" :size="22" weight="fill" />
                <PhBellRinging v-else-if="item.important" :size="22" weight="fill" />
                <PhInfo v-else :size="22" weight="fill" />
              </span>
              <div class="history-copy">
                <button
                  type="button"
                  class="history-open"
                  :aria-label="[item.read ? 'Прочитано' : 'Непрочитано', item.important ? 'Важное' : '', item.title || preview(item.message), item.title ? itemPreview(item) : '', formatRelativeRu(item.createdAt)].filter(Boolean).join('. ')"
                  @click="openDetail(item)"
                >
                  <span class="history-meta">
                    <span class="history-heading">
                      <span v-if="!item.read" class="indicator" aria-hidden="true" />
                      <span class="history-title">{{ item.title || preview(item.message) }}</span>
                    </span>
                    <time class="history-time" :datetime="item.createdAt">
                      {{ formatRelativeRu(item.createdAt) }}
                    </time>
                  </span>
                  <span v-if="item.title && itemPreview(item)" class="history-message">{{ itemPreview(item) }}</span>
                </button>
                <div
                  v-if="item.actionKind === 'accept-friend' || item.actionKind === 'open-board'"
                  class="history-actions"
                >
                  <template v-if="item.actionKind === 'accept-friend'">
                    <AppButton
                      type="button"
                      variant="primary"
                      size="sm"
                      :loading="busyId === item.actionId"
                      @click="acceptFromNotice(item)"
                    >
                      {{ item.actionLabel || 'Принять' }}
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      :disabled="busyId === item.actionId"
                      @click="declineFromNotice(item)"
                    >
                      Отклонить
                    </AppButton>
                  </template>
                  <AppButton
                    v-else
                    type="button"
                    variant="primary"
                    size="sm"
                    :loading="busyId === item.actionId"
                    @click="openBoardFromNotice(item)"
                  >
                    {{ item.actionLabel || 'Открыть' }}
                  </AppButton>
                </div>
              </div>
              <AppButton
                variant="ghost"
                icon-only
                aria-label="Удалить уведомление"
                @click.stop="removeFromHistory(item.id)"
              >
                <PhTrash :size="18" weight="fill" aria-hidden="true" />
              </AppButton>
              </article>
            </section>
          </div>

          <EmptyState
            v-else
            class="panel-empty"
            size="sm"
            :icon="BellOff"
            title="Уведомлений нет"
          />
          <footer class="notification-footer">
            <AppButton variant="ghost" size="sm" type="button" @click="emit('open-settings')">
              <PhGearSix :size="18" weight="fill" aria-hidden="true" /> Настройки уведомлений
            </AppButton>
          </footer>
        </section>
      </Transition>
    </Teleport>

    <AppModal
      v-if="selected"
      :title="selected.title || typeLabel(selected.type)"
      :kicker="categoryLabel(selected.category)"
      size="sm"
      @close="closeDetail"
    >
      <div class="notice-detail">
        <p class="notice-detail__body">{{ selected.detail || selected.message }}</p>
        <time v-if="selected.createdAt" class="notice-detail__time" :datetime="selected.createdAt">
          {{ formatRelativeRu(selected.createdAt) }}
        </time>
      </div>
      <template #footer>
        <div class="modal-actions">
          <AppButton
            size="md"
            type="button"
            variant="secondary"
            @click="dismissSelected"
          >
            Удалить
          </AppButton>
          <template v-if="selected.actionKind === 'accept-friend'">
            <AppButton
              size="md"
              type="button"
              variant="secondary"
              :disabled="busyId === selected.actionId"
              @click="declineFromNotice(selected)"
            >
              Отклонить
            </AppButton>
            <AppButton
              size="md"
              type="button"
              variant="primary"
              :loading="busyId === selected.actionId"
              @click="acceptFromNotice(selected)"
            >
              {{ selected.actionLabel || 'Принять' }}
            </AppButton>
          </template>
          <AppButton
            v-else-if="selected.actionKind === 'open-board'"
            size="md"
            type="button"
            variant="primary"
            :loading="busyId === selected.actionId"
            @click="openBoardFromNotice(selected)"
          >
            {{ selected.actionLabel || 'Открыть' }}
          </AppButton>
          <AppButton v-else size="md" type="button" variant="primary" @click="closeDetail">
            Понятно
          </AppButton>
        </div>
      </template>
    </AppModal>
  </div>
</template>

<script setup lang="ts">
import AlertTriangle from 'lucide-vue-next/dist/esm/icons/triangle-alert.js'
import Bell from 'lucide-vue-next/dist/esm/icons/bell.js'
import BellOff from 'lucide-vue-next/dist/esm/icons/bell-off.js'
import { PhBellRinging, PhBroom, PhCheckCircle, PhGearSix, PhInfo, PhStack, PhTrash, PhUserPlus, PhWarningCircle, PhXCircle } from '@phosphor-icons/vue'
import CheckCheck from 'lucide-vue-next/dist/esm/icons/check-check.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { useMediaQuery } from '@vueuse/core'
import {
  useNotification,
} from '~/composables/useNotification'
import { formatNotificationCountRu } from '~/utils/pluralRu'
import { groupInboxNotifications } from '~/utils/notificationGroups'
import { MOBILE_VIEWPORT_MEDIA, isMobileViewportNow } from '~/utils/mobileViewport'
import type {
  InboxNotification,
  NotificationCategory,
  NotificationType,
} from '~/types/notification.types'
import type { PushNotificationSignal } from '~/plugins/push.client'

type PushSignalChannel = {
  onSignal: (callback: (signal: PushNotificationSignal) => void) => () => void
}

const pushSignalChannel =
  (useNuxtApp() as unknown as { $pushChannel?: PushSignalChannel }).$pushChannel ?? null

const {
  notificationHistory,
  unreadCount,
  historyLoading,
  removeHistoryItem,
  clearNotificationHistory: clearInbox,
  refreshHistory,
  seedReminderRules,
  markAllRead: markAllReadHistory,
  markRead,
  isCloudMode,
  notificationOwnerKey,
} = useNotification()
const friendsApi = useFriends()
const sharedSync = useSharedBoardSync()
const uiStore = useUIStore()
const route = useRoute()
const router = useRouter()
const mobile = useMediaQuery(MOBILE_VIEWPORT_MEDIA)
const { confirm } = useConfirm()
const confirmingClear = ref(false)
const historyGroups = computed(() => groupInboxNotifications(notificationHistory.value))

function keepMobileFocus(event: KeyboardEvent) {
  if (!mobile.value || !panel.value) return
  const controls = panel.value.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (!first || !last) return
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

async function confirmClearHistory() {
  if (!totalCount.value || historyLoading.value || busyId.value || confirmingClear.value) return
  const owner = notificationOwnerKey()
  confirmingClear.value = true
  try {
    const approved = await confirm('Очистить историю уведомлений?', { confirmLabel: 'Очистить' })
    if (!approved || notificationOwnerKey() !== owner) return
    clearInbox()
  } finally {
    confirmingClear.value = false
    nextTick(() => panel.value?.querySelector<HTMLButtonElement>(
      totalCount.value ? '[aria-label="Очистить уведомления"]' : '[aria-label="Закрыть"]'
    )?.focus())
  }
}

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'open-settings'): void
}>()

const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})
const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const selected = ref<InboxNotification | null>(null)
const busyId = ref('')
const historyError = ref(false)
const totalCount = computed(() => notificationHistory.value.length)
const SKELETON_ROWS = 3

const triggerTitle = computed(() => {
  if (!unreadCount.value) {
    return totalCount.value
      ? `Уведомления · ${formatNotificationCountRu(totalCount.value)}`
      : 'Уведомления'
  }
  return `Уведомления · ${formatNotificationCountRu(unreadCount.value)} непрочит.`
})

function typeLabel(type: NotificationType) {
  switch (type) {
    case 'success':
      return 'Успех'
    case 'warning':
      return 'Внимание'
    case 'error':
      return 'Ошибка'
    default:
      return 'Инфо'
  }
}

function categoryLabel(category: NotificationCategory) {
  return category === 'user' ? 'Личные' : 'Система'
}

function formatRelativeRu(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffSec = Math.floor(diffMs / 1000)
  const diffMin = Math.floor(diffSec / 60)
  const diffHour = Math.floor(diffMin / 60)

  if (diffSec < 45) return 'только что'
  if (diffMin < 60) {
    return `${diffMin} ${pluralMin(diffMin)} назад`
  }

  const time = date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  })

  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startThat = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const dayDiff = Math.round((startToday.getTime() - startThat.getTime()) / 86400000)

  if (dayDiff === 0) return `сегодня ${time}`
  if (dayDiff === 1) return `вчера ${time}`
  if (diffHour < 48) return `${dayDiff} дн. назад`

  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function pluralMin(n: number) {
  const abs = Math.abs(n) % 100
  const n1 = abs % 10
  if (abs > 10 && abs < 20) return 'мин.'
  if (n1 === 1) return 'минуту'
  if (n1 > 1 && n1 < 5) return 'минуты'
  return 'минут'
}

function isMobileViewport() {
  return import.meta.client && isMobileViewportNow()
}

async function togglePanel() {
  const next = !isOpen.value
  isOpen.value = next
  if (!next) return
  historyError.value = false
  const ok = await refreshHistory()
  historyError.value = ok === false

}

async function retryHistory() {
  if (historyLoading.value) return
  historyError.value = false
  const ok = await refreshHistory()
  historyError.value = ok === false

}

function closePanel() {
  isOpen.value = false
}

function closeAndRestoreFocus() {
  closePanel()
  restoreTriggerFocus()
}

function restoreTriggerFocus() {
  nextTick(() => root.value?.querySelector<HTMLElement>('.notification-trigger')?.focus({ preventScroll: true }))
}
function markAllRead() {
  markAllReadHistory()
  nextTick(() => panel.value?.querySelector<HTMLElement>('[aria-label="Закрыть"]')?.focus({ preventScroll: true }))
}
function removeFromHistory(id: string) {
  removeHistoryItem(id)
  nextTick(() => (panel.value?.querySelector<HTMLElement>('.history-open') ?? panel.value?.querySelector<HTMLElement>('[aria-label="Закрыть"]'))?.focus({ preventScroll: true }))
}
function closeDetail() {
  selected.value = null
  restoreTriggerFocus()
}
function preview(message: string) {
  return message.split('\n').find((line) => line.trim()) || message
}

function itemPreview(item: InboxNotification) {
  const body = item.message.trim()
  const placeholder = body === 'Откройте уведомления, чтобы увидеть детали.'
  return placeholder ? (item.detail ? preview(item.detail) : '') : preview(body)
}

function openDetail(item: InboxNotification) {
  markRead(item.id)
  selected.value = item
  closePanel()
}

function dismissSelected() {
  if (!selected.value) return
  removeHistoryItem(selected.value.id)
  closeDetail()
}

async function acceptFromNotice(item: InboxNotification) {
  const friendshipId = item.actionId
  if (!friendshipId || busyId.value) return
  busyId.value = friendshipId
  try {
    const ok = await friendsApi.accept(friendshipId)
    if (!ok) return
    removeHistoryItem(item.id)
    await refreshHistory()
    if (selected.value?.id === item.id) closeDetail()
  } finally {
    busyId.value = ''
  }
}

async function declineFromNotice(item: InboxNotification) {
  const friendshipId = item.actionId
  if (!friendshipId || busyId.value) return
  busyId.value = friendshipId
  try {
    const ok = await friendsApi.remove(friendshipId)
    if (!ok) return
    removeHistoryItem(item.id)
    await refreshHistory()
    if (selected.value?.id === item.id) closeDetail()
  } finally {
    busyId.value = ''
  }
}

async function openBoardFromNotice(item: InboxNotification) {
  const boardId = item.actionId
  if (!boardId || busyId.value) return
  busyId.value = boardId
  try {
    const ok = await sharedSync.openSharedBoard(boardId)
    if (!ok) return
    uiStore.setActiveNav('board')
    removeHistoryItem(item.id)
    await refreshHistory()
    if (selected.value?.id === item.id) selected.value = null
    closePanel()
  } finally {
    busyId.value = ''
  }
}

function handleDocumentClick(event: MouseEvent) {
  if (!isOpen.value || isMobileViewport() || confirmingClear.value) return
  const target = event.target as Node
  if (!root.value?.contains(target) && !panel.value?.contains(target)) {
    closePanel()
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isOpen.value && !confirmingClear.value) closeAndRestoreFocus()
}

watch([isOpen, mobile], ([open]) => {
  if (open) nextTick(() => panel.value?.focus({ preventScroll: true }))
})

let stopPushSignal: (() => void) | null = null
let refreshTimer: ReturnType<typeof setInterval> | null = null

function handlePushOpen(event: MessageEvent) {
  if (event.data?.type === 'cof:open-notifications' && !isOpen.value) void togglePanel()
}

function consumePushOpen() {
  if (route.query.notifications !== '1') return
  const { notifications: _notifications, ...query } = route.query
  void router.replace({ query })
  if (!isOpen.value) void togglePanel()
}

function refreshVisibleInbox() {
  if (!document.hidden && isCloudMode()) void refreshHistory()
}

function handlePushSignal(_signal: PushNotificationSignal) {
  // The unbound browser push signal may belong to a prior session. Re-read the current account.
  void refreshHistory()
}

function startPushSignal() {
  if (stopPushSignal || !pushSignalChannel || !isCloudMode()) return
  stopPushSignal = pushSignalChannel.onSignal(handlePushSignal)
}

watch(notificationOwnerKey, () => {
  stopPushSignal?.()
  stopPushSignal = null
  if (isCloudMode()) { startPushSignal(); void refreshHistory(); void seedReminderRules() }
})

onMounted(() => {
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  startPushSignal()
  if (isCloudMode()) void refreshHistory()
  document.addEventListener('visibilitychange', refreshVisibleInbox)
  navigator.serviceWorker?.addEventListener('message', handlePushOpen)
  consumePushOpen()
  refreshTimer = setInterval(refreshVisibleInbox, 60_000)
  void seedReminderRules()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('visibilitychange', refreshVisibleInbox)
  navigator.serviceWorker?.removeEventListener('message', handlePushOpen)
  if (refreshTimer) clearInterval(refreshTimer)
  stopPushSignal?.()
  stopPushSignal = null
})
</script>

<style scoped lang="scss">
.notification-center {
  position: relative;
  display: inline-flex;
}

.notification-trigger {
  position: relative;
}

.badge {
  position: absolute;
  inset-block-start: -2px;
  inset-inline-end: -2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 16px;
  block-size: 16px;
  padding-inline: var(--space-1);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-accent);
  color: var(--color-accent-ink, var(--color-bg, var(--bg)));
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  line-height: 1;
}

.sheet-backdrop {
  display: none;
}

.notification-panel {
  @include ui-overlay-surface;
  // Rows occupy the list inset; the shell itself remains unpadded for its scrollport.
  @include nest-geometry(var(--radius-lg), var(--space-3), var(--ui-border-width));
  --ui-matte-filter: var(--header-sheet-filter);
  position: fixed;
  inset-block-start: var(--header-sheet-offset);
  inset-inline-end: var(--popover-safe-right);
  z-index: var(--z-dropdown);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  inline-size: min(360px, calc(100dvw - var(--popover-safe-left) - var(--popover-safe-right)));
  max-block-size: min(520px, max(0px, calc(100dvh - var(--header-sheet-offset) - var(--popover-safe-bottom))));
  overflow: hidden;

  &.is-confirming {
    z-index: calc(var(--z-modal) - 1);
  }
}

.panel-head {
  @include panel-head;
  display: flex;
  gap: var(--space-1);
  min-height: 0;
  padding: var(--space-2) var(--space-4);
  border-block-end: 0;

  h3 { font-size: var(--text-md); }

}

.panel-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-inline-end: auto;
  min-inline-size: 0;
}

.notification-footer {
  padding: var(--space-2) var(--space-3);
  border-block-start: var(--ui-border);
  :deep(.app-button) { width: 100%; justify-content: flex-start; }
}

.panel-count {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
}

.panel-state {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: var(--space-2);
  padding: var(--space-6);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  text-align: center;
}

.panel-state--error {
  color: var(--color-error);
}

.panel-state--loading {
  place-content: start stretch;
  justify-items: stretch;
  gap: var(--space-2);
  padding: var(--space-3);
  animation: panel-skeleton-fade var(--duration-normal) var(--ease-standard) both;
}

.panel-state__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) 0;
}

.panel-state__lines {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

@keyframes panel-skeleton-fade {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .panel-state--loading {
    animation: none;
  }

  .panel-state--loading :deep(.skeleton) {
    animation: none;
  }
}

.panel-state__text {
  max-inline-size: 100%;
  overflow-wrap: break-word;
}

.history-list {
  display: grid;
  align-content: start;
  min-block-size: 0;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-4);
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  @include hide-scrollbar;
}

.history-group {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
}

.history-group__heading {
  margin: 0;
  padding-inline: var(--space-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.history-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-2);
  padding: var(--space-3);
  @include nest-item;
  background: var(--color-surface-1);

  &.unread { background: var(--color-surface-2); }

  @media (hover: hover) and (pointer: fine) {
    &:has(.history-open:hover) { background: var(--color-surface-2); }
  }
}

.history-open {
  display: grid;
  gap: var(--space-1);
  inline-size: 100%;
  grid-template-columns: minmax(0, 1fr);
  min-block-size: var(--space-11);
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;

  &:focus-visible {
    @include focus-ring(var(--focus-ring-shadow), null);
  }
}

.history-icon {
  display: grid;
  place-items: center;
  color: var(--color-accent);
  inline-size: var(--space-9);
  block-size: var(--space-9);
}
.success .history-icon { color: var(--color-success); }
.warning .history-icon { color: var(--color-warning); }
.error .history-icon { color: var(--color-error); }

.indicator {
  flex: none;
  inline-size: var(--space-1);
  block-size: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--color-accent, var(--accent));
}

.success .indicator {
  background: var(--success);
}

.warning .indicator {
  background: var(--warning);
}

.error .indicator {
  background: var(--error);
}

.info .indicator {
  background: var(--color-accent, var(--accent));
}

.history-copy {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
}

.history-meta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: var(--space-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.history-heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-1);
  min-inline-size: 0;
}

.history-title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  min-width: 0;
  overflow-wrap: anywhere;
}

.history-message {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  overflow-wrap: anywhere;
  min-width: 0;
  @include text-clamp(2);
}

.history-time {
  white-space: nowrap;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.history-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-1);
}

.notice-detail {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.notice-detail__body {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  overflow-wrap: break-word;
  white-space: pre-line;
}

.notice-detail__time {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.notification-panel :deep(.panel-empty) {
  align-self: center;
  margin: 0;
  padding: var(--space-5) var(--space-4);
  border: none;
  box-shadow: none;
  background: transparent;
}

@include ui-surface-motion(notification-panel, 0 calc(-1 * var(--motion-offset-popover)));
@include ui-scrim-motion(sheet-backdrop);

@include mobile {
  .sheet-backdrop {
    display: block;
    position: fixed;
    inset: var(--header-sheet-offset) 0 0;
    z-index: calc(var(--z-modal) - 1);
    margin: 0;
    padding: 0;
    border: none;
    background: var(--header-sheet-scrim);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .notification-panel {
    --ui-motion-offset: 0 calc(-1 * var(--motion-offset-sheet));

    inset-block-start: var(--header-sheet-offset);
    inset-block-end: auto;
    inset-inline: var(--popover-safe-left) var(--popover-safe-right);
    z-index: var(--z-modal);
    inline-size: auto;
    max-inline-size: none;
    max-block-size: min(78dvh, max(0px, calc(100dvh - var(--header-sheet-offset) - var(--popover-safe-bottom))));
    box-sizing: border-box;
    padding: 0;
    border-radius: var(--radius-lg);
    transform-origin: top center;

    :deep(button) {
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
    }
  }

  .panel-head {
    min-height: var(--space-12);
    padding-inline: var(--space-3);

    h3 { font-size: var(--text-lg); }
  }

  .history-list {
    max-block-size: none;
    min-block-size: 0;
  }

  .history-item {
    gap: var(--space-2);
    padding: var(--space-3);
  }

  .history-meta {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 360px) {
  .notification-panel .panel-head h3 { font-size: var(--text-md); }
  .notification-panel .panel-count { display: none; }
}
</style>
