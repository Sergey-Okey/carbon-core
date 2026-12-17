<template>
  <div ref="root" class="notification-center">
    <AppButton
      class="notification-trigger"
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
          class="notification-panel"
          role="dialog"
          tabindex="-1"
          :aria-modal="mobile || undefined"
          aria-labelledby="notification-panel-title"
          @click.stop
          @keydown.esc.stop.prevent="closeAndRestoreFocus"
          @keydown.tab="keepMobileFocus"
        >
          <header class="panel-head">
            <h3 id="notification-panel-title">Уведомления <span v-if="totalCount">{{ totalCount }}</span></h3>
            <AppButton
              variant="ghost"
              icon-only
              aria-label="Настроить уведомления"
              @click="openSettings"
            >
              <Settings :size="18" aria-hidden="true" />
            </AppButton>
            <AppButton variant="ghost" icon-only aria-label="Закрыть" @click="closeAndRestoreFocus">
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
            role="list"
            :aria-busy="historyLoading"
          >
            <article
              v-for="item in sortedHistory"
              :key="item.id"
              class="history-item"
              :class="[item.type, { unread: wasUnread(item) }]"
              role="listitem"
            >
              <span class="history-icon" aria-hidden="true">
                <TimiAvatar v-if="item.title?.startsWith('Тими · ')" :size="22" />
                <Bell v-else :size="17" />
              </span>
              <div class="history-copy">
                <button
                  type="button"
                  class="history-open"
                  @click="openDetail(item)"
                >
                  <span class="history-meta">
                    <span v-if="wasUnread(item)" class="indicator" aria-hidden="true" />
                    <time class="history-time" :datetime="item.createdAt">
                      {{ formatRelativeRu(item.createdAt) }}
                    </time>
                  </span>
                  <span class="history-title">{{ item.title || preview(item.message) }}</span>
                  <span v-if="item.title" class="history-message">{{ preview(item.message) }}</span>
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
                @click.stop="removeHistoryItem(item.id)"
              >
                <Trash2 :size="16" />
              </AppButton>
            </article>
          </div>

          <EmptyState
            v-else
            size="sm"
            :icon="BellOff"
            title="Уведомлений нет"
            description="Важные события и напоминания появятся здесь."
          />
          <footer v-if="totalCount" class="panel-foot">
            <AppButton class="panel-clear" variant="ghost" size="sm" @click="clearNotificationHistory">
              Очистить всё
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
      @close="selected = null"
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
            size="lg"
            type="button"
            variant="secondary"
            class="modal-actions__start"
            @click="dismissSelected"
          >
            Удалить
          </AppButton>
          <template v-if="selected.actionKind === 'accept-friend'">
            <AppButton
              size="lg"
              type="button"
              variant="secondary"
              :disabled="busyId === selected.actionId"
              @click="declineFromNotice(selected)"
            >
              Отклонить
            </AppButton>
            <AppButton
              size="lg"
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
            size="lg"
            type="button"
            variant="primary"
            :loading="busyId === selected.actionId"
            @click="openBoardFromNotice(selected)"
          >
            {{ selected.actionLabel || 'Открыть' }}
          </AppButton>
          <AppButton v-else size="lg" type="button" variant="primary" @click="selected = null">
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
import Settings from 'lucide-vue-next/dist/esm/icons/settings.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { useMediaQuery } from '@vueuse/core'
import {
  useNotification,
} from '~/composables/useNotification'
import { formatNotificationCountRu } from '~/utils/pluralRu'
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
  markAllRead,
  markRead,
  isCloudMode,
  applyUnreadSignal,
  push: pushNotification,
} = useNotification()
const friendsApi = useFriends()
const sharedSync = useSharedBoardSync()
const uiStore = useUIStore()
const mobile = useMediaQuery('(max-width: 767px)')
const settingsSection = useState('settings-section', () => 'appearance')
const unreadAtOpen = ref(new Set<string>())

function wasUnread(item: InboxNotification) {
  return item.read === false || unreadAtOpen.value.has(item.id)
}

function priority(item: InboxNotification) {
  const pending = item.actionKind === 'accept-friend' || item.actionKind === 'open-board'
  return Number(pending) * 2 + Number(wasUnread(item))
}

const sortedHistory = computed(() =>
  [...notificationHistory.value].sort((a, b) => priority(b) - priority(a))
)

function openSettings() {
  closeAndRestoreFocus()
  settingsSection.value = 'notifications'
  uiStore.setActiveNav('settings')
}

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

function clearNotificationHistory() {
  clearInbox()
  friendsApi.forgetSeenFriendRequests()
}

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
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
  return import.meta.client && window.matchMedia('(max-width: 767px)').matches
}

function syncBodyLock(locked: boolean) {
  if (!import.meta.client) return
  document.body.style.overflow = locked && isMobileViewport() ? 'hidden' : ''
}

async function togglePanel() {
  const next = !isOpen.value
  isOpen.value = next
  if (!next) return
  historyError.value = false
  const ok = await refreshHistory()
  historyError.value = ok === false
  if (ok === false || !isOpen.value) return
  unreadAtOpen.value = new Set(notificationHistory.value.filter(item => !item.read).map(item => item.id))
  markAllRead()
}

async function retryHistory() {
  if (historyLoading.value) return
  historyError.value = false
  const ok = await refreshHistory()
  historyError.value = ok === false
  if (ok === false || !isOpen.value) return
  unreadAtOpen.value = new Set(notificationHistory.value.filter(item => !item.read).map(item => item.id))
  markAllRead()
}

function closePanel() {
  isOpen.value = false
}

function closeAndRestoreFocus() {
  closePanel()
  nextTick(() => {
    root.value?.querySelector<HTMLElement>('.notification-trigger')?.focus()
  })
}

function preview(message: string) {
  return message.split('\n').find((line) => line.trim()) || message
}

function openDetail(item: InboxNotification) {
  markRead(item.id)
  selected.value = item
  closePanel()
}

function dismissSelected() {
  if (!selected.value) return
  removeHistoryItem(selected.value.id)
  selected.value = null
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
    if (selected.value?.id === item.id) selected.value = null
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
    if (selected.value?.id === item.id) selected.value = null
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
  if (!isOpen.value || isMobileViewport()) return
  const target = event.target as Node
  if (!root.value?.contains(target) && !panel.value?.contains(target)) {
    closePanel()
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isOpen.value) closeAndRestoreFocus()
}

watch([isOpen, mobile], ([open]) => {
  syncBodyLock(open)
  if (open) nextTick(() => panel.value?.focus({ preventScroll: true }))
  else unreadAtOpen.value.clear()
})

let stopPushSignal: (() => void) | null = null

function handlePushSignal(signal: PushNotificationSignal) {
  applyUnreadSignal(signal.unread)
  void refreshHistory()
  if (!signal.title && !signal.body) return
  pushNotification({
    type: 'info',
    title: signal.title || 'Напоминание',
    message: signal.body || signal.title || 'Новое уведомление',
    toast: true,
    important: true,
    category: 'system',
  })
}

function startPushSignal() {
  if (stopPushSignal || !pushSignalChannel || !isCloudMode()) return
  stopPushSignal = pushSignalChannel.onSignal(handlePushSignal)
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  startPushSignal()
  if (isCloudMode()) void refreshHistory()
  void seedReminderRules()
})

onBeforeUnmount(() => {
  syncBodyLock(false)
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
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
  color: var(--color-bg, var(--bg));
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  line-height: 1;
}

.sheet-backdrop {
  display: none;
}

.notification-panel {
  @include glass;
  position: fixed;
  inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  z-index: var(--z-dropdown);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  inline-size: min(360px, calc(100dvw - var(--space-6) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  max-block-size: min(520px, calc(100dvh - var(--overlay-offset-block) - env(safe-area-inset-bottom, 0px)));
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-2);
  color: var(--color-text-primary);
  box-shadow: none;
}

.panel-head {
  @include panel-head;
  display: flex;
  gap: var(--space-1);

  h3 {
    margin-inline-end: auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    span {
      font-size: var(--text-xs);
      color: var(--color-text-secondary);
    }
  }
}

.panel-foot {
  border-block-start: var(--ui-border);
  display: flex;
  justify-content: flex-end;
  padding: var(--space-1) var(--space-3);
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
  max-block-size: 360px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.history-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-2);
  padding: var(--space-3);
  border-bottom: var(--ui-border);

  &:last-child {
    border-bottom: none;
  }

  &.unread {
    background: color-mix(in srgb, var(--color-accent) 6%, transparent);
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
  color: var(--color-text-secondary);
  inline-size: var(--space-6);
  block-size: var(--space-6);
}

.indicator {
  width: var(--space-2);
  height: var(--space-2);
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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.history-title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.history-message {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  line-height: var(--leading-normal);
  overflow-wrap: anywhere;
  min-width: 0;
  @include text-clamp(2);
}

.history-time {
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

:deep(.empty-state) {
  margin-block: var(--space-2);
  margin-inline: 0;
  border: none;
  box-shadow: none;
  background: transparent;
}

.notification-panel-enter-active,
.notification-panel-leave-active,
.sheet-backdrop-enter-active,
.sheet-backdrop-leave-active {
  transition:
    opacity var(--transition-emphasized),
    transform var(--transition-emphasized);
}

.notification-panel-enter-from,
.notification-panel-leave-to {
  opacity: 0;
  transform: translateY(-18px);
}

.sheet-backdrop-enter-from,
.sheet-backdrop-leave-to {
  opacity: 0;
}

@include mobile {
  .sheet-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-modal) - 1);
    margin: 0;
    padding: 0;
    border: none;
    background: color-mix(in srgb, var(--color-bg) 48%, transparent);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .notification-panel {
    inset-block-start: auto;
    inset-block-end: 0;
    inset-inline: 0;
    z-index: var(--z-modal);
    inline-size: auto;
    max-inline-size: none;
    max-block-size: min(78dvh, calc(100dvh - env(safe-area-inset-top, 0px)));
    box-sizing: border-box;
    padding-block-end: max(var(--space-2), env(safe-area-inset-bottom, 0px));
    padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
    border: var(--ui-border);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;

    :deep(button) {
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
    }
  }

  .notification-panel-enter-from,
  .notification-panel-leave-to {
    transform: translateY(var(--space-4));
  }

  .panel-head {
    min-height: var(--space-12);
  }

  .history-list {
    max-block-size: none;
    min-block-size: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .notification-panel-enter-active,
  .notification-panel-leave-active,
  .sheet-backdrop-enter-active,
  .sheet-backdrop-leave-active { transition: none; }
}
</style>
