<template>
  <section class="settings" aria-label="Настройки">
    <div v-if="accessStore.isDemo" class="demo-note">
      <div class="demo-note__copy">
        <strong>Демо-режим</strong>
        <span>Данные не синхронизируются с сервером</span>
      </div>
      <AppButton type="button" variant="secondary" size="sm" @click="exitDemoToRegister">
        Выйти из демо
      </AppButton>
    </div>
    <GlassCard variant="surface" no-padding class="settings-shell" :class="{ 'settings-shell--overview': isMobileSettings && !mobileDetail }">
      <aside v-if="!isMobileSettings" class="settings-sidebar">
        <nav class="settings-nav" aria-label="Разделы настроек">
          <div v-for="group in settingsGroups" :key="group.id" class="settings-nav__group">
            <AppButton v-for="item in group.items" :key="item.id" type="button" variant="ghost"
              class="settings-nav__item" :aria-current="section === item.id ? 'true' : undefined"
              :aria-controls="'settings-' + item.id" @click="selectSection(item.id)">
              <component :is="item.icon" :size="18" aria-hidden="true" />
              {{ item.label }}
            </AppButton>
          </div>
        </nav>
      </aside>

      <div v-if="!isMobileSettings" ref="compactNav" class="settings-compact-nav">
        <AppSelect :model-value="section" :options="sectionOptions" aria-label="Раздел настроек"
          @update:model-value="selectSection($event, true)" />
      </div>

      <nav v-if="isMobileSettings && !mobileDetail" ref="mobileOverview" class="settings-mobile-overview"
        aria-label="Настройки для телефона">
        <h2>Настройки</h2>
        <section v-for="group in mobileGroups" :key="group.id" class="settings-mobile-group"
          :aria-labelledby="'mobile-settings-' + group.id">
          <h3 :id="'mobile-settings-' + group.id">{{ group.label }}</h3>
          <GlassCard variant="surface" no-padding class="settings-mobile-list">
            <AppButton v-for="item in group.items" :key="item.id" type="button" variant="ghost"
              class="settings-mobile-item" :aria-controls="'settings-' + item.id"
              @click="selectSection(item.id)">
              <span class="settings-mobile-item__icon"><component :is="item.icon" :size="18" aria-hidden="true" /></span>
              <span class="settings-mobile-item__title">{{ item.label }}</span>
              <ChevronRight class="settings-mobile-item__chevron" :size="18" aria-hidden="true" />
            </AppButton>
          </GlassCard>
        </section>
      </nav>

      <div v-if="isMobileSettings && mobileDetail" class="settings-mobile-back">
        <AppButton type="button" variant="ghost" size="sm" @click="showMobileOverview">
          <ChevronLeft :size="18" aria-hidden="true" />
          Настройки
        </AppButton>
      </div>

      <article id="settings-appearance" v-show="showPane('appearance')" class="settings-pane"
        aria-labelledby="settings-appearance-title">
        <h2 id="settings-appearance-title" tabindex="-1">Оформление</h2>
        <p v-if="subscriptionPending" role="status">Проверяем подписку…</p>
        <template v-else-if="subscriptionFailed && !hasAppearanceAccess">
          <p role="alert">Не удалось проверить подписку.</p>
          <AppButton @click="refreshSubscription(true)">Повторить проверку</AppButton>
        </template>
        <SubscriptionFog v-else-if="!hasAppearanceAccess" feature="appearance" labelled-by="settings-appearance-title" />
        <div v-else>
          <AppSettingsRow label="Тема" layout="stack"
            :hint="settingsStore.themeMode === 'schedule' ? 'По расписанию' : 'Применяется сразу'">
            <AppChoiceCards label="Тема интерфейса" :options="themeOptions" :model-value="settingsStore.themeMode"
              @update:model-value="selectTheme">
              <template #preview="{ option }">
                <div class="theme-preview" :class="'theme-preview--' + option.value" aria-hidden="true">
                  <div v-for="scheme in themePreviews(option.value)" :key="scheme"
                    class="theme-preview__layer" :class="'theme-preview__layer--' + scheme">
                    <div class="theme-preview__window">
                      <div class="theme-preview__top"><i /><i /><i /></div>
                      <div class="theme-preview__rail"><i /><i /><i /></div>
                      <div class="theme-preview__board"><i /><i /><i /></div>
                    </div>
                  </div>
                </div>
              </template>
            </AppChoiceCards>
          </AppSettingsRow>

          <AppSettingsRow label="Акцент" layout="stack" :hint="accentLabel">
            <div class="accent-controls">
              <section class="accent-group" aria-label="Системные цвета">
                <p>Системные</p>
                <AppColorPicker :model-value="settingsStore.accentColor" :options="accentOptions"
                  label="Системные цвета" @update:model-value="setPresetAccent" />
              </section>
              <section class="accent-group" aria-label="Свои цвета">
                <p>Свои</p>
                <AppCustomColorPicker inline :model-value="settingsStore.accentColor" :active="isCustomAccent"
                  @update:model-value="setAccentColor" />
              </section>
            </div>
          </AppSettingsRow>

          <AppSettingsRow label="Иконка Тими" layout="responsive">
            <template #icon><TimiAvatar :size="28" /></template>
            <AppSegmentedControl :model-value="settingsStore.timiAvatarStyle" :options="timiAvatarOptions"
              label="Иконка Тими" @update:model-value="settingsStore.setTimiAvatarStyle" />
          </AppSettingsRow>
        </div>

        <footer v-if="hasAppearanceAccess && !subscriptionPending" class="settings-actions">
          <AppButton type="button" variant="secondary" @click="resetAppearance">
            <RotateCcw :size="16" aria-hidden="true" />
            Сбросить оформление
          </AppButton>
        </footer>
      </article>

      <article v-if="!isMobileSettings" id="settings-board" v-show="showPane('board')" class="settings-pane"
        aria-labelledby="settings-board-title">
        <h2 id="settings-board-title">Доска</h2>
        <section aria-labelledby="settings-board-display">
          <h3 id="settings-board-display">Вид и раскладка</h3>
          <AppSettingsRow label="Сетка на десктопе">
            <AppSwitch :model-value="settingsStore.boardShowGrid" aria-label="Сетка на десктопе"
              @update:model-value="settingsStore.setBoardShowGrid" />
          </AppSettingsRow>
          <AppSettingsRow label="Плотность авторасстановки" layout="responsive"
            hint="Расстояние между карточками после выравнивания">
            <AppSelect :model-value="settingsStore.boardLayoutDensity" :options="layoutOptions"
              aria-label="Плотность авторасстановки" @update:model-value="selectBoardDensity" />
          </AppSettingsRow>
        </section>

        <section aria-labelledby="settings-board-confirm">
          <h3 id="settings-board-confirm">Подтверждения на доске</h3>
          <AppSettingsRow label="Удаление связи">
            <AppSwitch :model-value="settingsStore.boardConfirmEdgeDelete" aria-label="Подтверждать удаление связи"
              @update:model-value="settingsStore.setBoardConfirmEdgeDelete" />
          </AppSettingsRow>
          <AppSettingsRow label="Удаление ветки">
            <AppSwitch :model-value="settingsStore.boardConfirmBranchDelete" aria-label="Подтверждать удаление ветки"
              @update:model-value="settingsStore.setBoardConfirmBranchDelete" />
          </AppSettingsRow>
        </section>
      </article>

      <article id="settings-tags" v-show="showPane('tags')" class="settings-pane"
        aria-labelledby="settings-tags-title">
        <TagManager>
          <template #heading>
            <h2 id="settings-tags-title" tabindex="-1">Теги</h2>
            <AppBadge v-if="tagsAsideLabel" size="sm">{{ tagsAsideLabel }}</AppBadge>
          </template>
        </TagManager>
      </article>

      <article id="settings-notifications" v-show="showPane('notifications')" class="settings-pane"
        aria-labelledby="settings-notifications-title">
        <h2 id="settings-notifications-title">Уведомления</h2>
        <section ref="notificationGroup" class="notification-group" tabindex="-1" aria-label="Настройки уведомлений">
          <AppSettingsRow label="Получать уведомления" :hint="notificationStatus">
            <AppSwitch :model-value="notificationsOn" aria-label="Уведомления" :disabled="pushBusy"
              @update:model-value="toggleNotifications" />
          </AppSettingsRow>
          <AppSettingsRow label="Время показа сообщений" layout="responsive">
            <AppSelect :model-value="String(settingsStore.toastDuration)" :options="toastOptions"
              aria-label="Время показа сообщений" @update:model-value="settingsStore.setToastDuration(Number($event))" />
          </AppSettingsRow>
        </section>
        <section v-if="cloudMode" aria-labelledby="timi-schedule">
          <h3 id="timi-schedule">Напоминания Тими</h3>
          <p class="timi-schedule-note">Только важные события и личные напоминания. План дня — если есть открытые задачи. Поддержку Тими можно настроить в чате.</p>
        </section>
      </article>

      <article id="settings-prefs" v-show="showPane('prefs')" class="settings-pane"
        aria-labelledby="settings-prefs-title">
        <h2 id="settings-prefs-title" tabindex="-1">Поведение</h2>
        <AppSettingsRow v-if="courseEnabled" label="Обучение" layout="responsive" hint="Бесплатный курс в учебном пространстве">
          <AppButton type="button" variant="secondary" data-testid="platform-course-entry" @click="platformCourse.open()">{{ platformCourse.settingsLabel }}</AppButton>
        </AppSettingsRow>
        <section aria-labelledby="settings-group-feedback">
          <h3 id="settings-group-feedback">Интерфейс и отклик</h3>
          <AppSettingsRow label="Анимации">
            <AppSwitch :model-value="settingsStore.animationsEnabled" aria-label="Анимации"
              @update:model-value="settingsStore.setAnimationsEnabled" />
          </AppSettingsRow>
          <AppSettingsRow label="Звуки действий" hint="Громкость зависит от системы">
            <AppSwitch :model-value="settingsStore.soundEnabled" aria-label="Звуки действий"
              @update:model-value="toggleSounds" />
          </AppSettingsRow>
          <AppSettingsRow label="Вибрация">
            <AppSwitch :model-value="settingsStore.hapticsEnabled" aria-label="Вибрация"
              @update:model-value="toggleHaptics" />
          </AppSettingsRow>
        </section>

        <section aria-labelledby="settings-group-ui">
          <h3 id="settings-group-ui">Подтверждения</h3>
          <AppSettingsRow label="Сброс данных" hint="Спрашивать перед сбросом">
            <AppSwitch :model-value="settingsStore.confirmDangerActions" aria-label="Подтверждать опасные действия"
              @update:model-value="toggleDangerConfirm" />
          </AppSettingsRow>
        </section>
      </article>

      <article id="settings-data" v-show="showPane('data')" class="settings-pane"
        aria-labelledby="settings-data-title">
        <h2 id="settings-data-title" tabindex="-1">Данные</h2>
        <ul class="settings-stats" aria-label="Сводка по данным">
          <li><strong>{{ workspaceStats.tasks }}</strong> задач</li>
          <li><strong>{{ workspaceStats.habits }}</strong> привычек</li>
          <li><strong>{{ workspaceStats.boards }}</strong> досок</li>
          <li><strong>{{ workspaceStats.deleted }}</strong> в корзине</li>
        </ul>
        <div>
          <AppSettingsRow label="Резервная копия при выходе" hint="Сохранять задачи, доски и прогресс на сервере">
            <AppSwitch :model-value="settingsStore.autoBackup" aria-label="Резервная копия при выходе"
              @update:model-value="toggleAutoBackup" />
          </AppSettingsRow>
          <AppSettingsRow label="Последняя резервная копия" layout="responsive"
            :hint="lastBackupText">
            <AppButton v-if="backupAvailability === 'error'" type="button" variant="secondary"
              @click="refreshBackupAvailability">
              Повторить проверку
            </AppButton>
            <AppButton v-else type="button" variant="secondary"
              :disabled="accessStore.isDemo || backupBusy || backupAvailability !== 'ready'"
              :loading="busyAction === 'restore'" @click="restoreAutoBackup">
              <RotateCcw :size="16" aria-hidden="true" />
              Восстановить из копии
            </AppButton>
          </AppSettingsRow>
        </div>
        <div class="settings-files">
          <AppButton type="button" variant="secondary" :disabled="accessStore.isDemo || backupBusy" @click="exportData">
            <FileJson :size="16" aria-hidden="true" />
            Экспорт в JSON
          </AppButton>
          <AppButton type="button" variant="secondary" :disabled="accessStore.isDemo || backupBusy"
            :loading="busyAction === 'import'" @click="importData">
            <Upload :size="16" aria-hidden="true" />
            Импорт из JSON
          </AppButton>
          <AppSelect v-if="recoveryOptions.length > 1" v-model="recoveryKey"
            :options="recoveryOptions" aria-label="Локальная копия по дате" :disabled="backupBusy" />
          <AppButton v-if="recoveryOptions.length" type="button" variant="secondary"
            :class="{ 'settings-files__single': recoveryOptions.length === 1 }"
            :disabled="backupBusy" :loading="busyAction === 'recovery'" @click="exportRecovery">
            Скачать локальную копию
          </AppButton>
        </div>

        <AppSettingsRow v-if="accessStore.isDemo || !authStore.isAuthenticated" label="Доступ">
          <AppBadge>{{ accessStore.isDemo ? 'Демо' : 'Гость' }}</AppBadge>
        </AppSettingsRow>
        <AppSettingsRow v-else label="Доступ" :hint="accessMode" layout="responsive">
          <AppButton v-if="subscriptionFailed && !subscriptionPending" @click="refreshSubscription(true)">
            Повторить проверку
          </AppButton>
          <NuxtLink v-else-if="!subscriptionPending && hasAppearanceAccess && !entitlement?.permanent"
            class="subscription-link" to="/terms#refund" target="_blank" rel="noopener noreferrer">
            Как отключить автопродление
          </NuxtLink>
          <AppButton v-else-if="!subscriptionPending && !hasAppearanceAccess" href="/subscription">
            Сравнить тарифы
          </AppButton>
        </AppSettingsRow>
        <footer class="settings-reset"><h3>Опасные действия</h3>
          <AppSettingsRow label="Сброс данных" layout="responsive"
            hint="Удалит задачи, доски, события календаря, теги, награды, уведомления и прогресс. Сбросит настройки. Профиль сохранится.">
            <AppButton type="button" variant="danger" @click="resetAllData">
              <Trash2 :size="16" aria-hidden="true" />
              Сбросить данные
            </AppButton>
          </AppSettingsRow>
          <AppSettingsRow :label="profileActionLabel" layout="responsive"
            :hint="authStore.isAuthenticated ? accountDeletionBillingWarning : undefined">
            <NuxtLink v-if="authStore.isAuthenticated" class="subscription-link"
              to="/terms#refund" target="_blank" rel="noopener noreferrer">Как отключить списания</NuxtLink>
            <AppButton type="button" variant="danger" :loading="profileActionBusy" @click="removeAccountProfile">
              <Trash2 :size="16" aria-hidden="true" />
              {{ profileActionLabel }}
            </AppButton>
          </AppSettingsRow>
        </footer>
      </article>
    </GlassCard>
  </section>
</template>

<script setup lang="ts">
import { usePlatformCourseStore } from '~/stores/platformCourse.store'
import BellRing from 'lucide-vue-next/dist/esm/icons/bell-ring.js'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import { useMediaQuery } from '@vueuse/core'
import { MOBILE_VIEWPORT_MEDIA } from '~/utils/mobileViewport'
import FileJson from 'lucide-vue-next/dist/esm/icons/file-braces.js'
import HardDrive from 'lucide-vue-next/dist/esm/icons/hard-drive.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import Palette from 'lucide-vue-next/dist/esm/icons/palette.js'
import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
import SlidersHorizontal from 'lucide-vue-next/dist/esm/icons/sliders-horizontal.js'
import Tags from 'lucide-vue-next/dist/esm/icons/tags.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Upload from 'lucide-vue-next/dist/esm/icons/upload.js'
import { browserPersonalSyncJournal, isSyncFingerprint, personalRecoveryKeys, personalRecoveryTime, personalSyncFingerprint } from '~/shared/personalSyncPolicy'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'
import { markDemoWorkspaceCleared } from '~/utils/accessStorage'
import { persistWorkspaceStores } from '~/utils/emptyWorkspace'
import { ACCENT_COLORS } from '~/utils/accentColors'
import { DEFAULT_TIMI_AVATAR, TIMI_AVATAR_OPTIONS } from '~/utils/timiAvatar'
import {
  buildBackupPayload,
  buildCloudWorkspaceSnapshot,
  buildWorkspaceSnapshot,
  hydrateStoresFromWorkspace,
  readAutoBackup,
  restoreBackupPayload,
  saveAutoBackup,
  workspaceFromBackupPayload,
  type BackupPayload,
} from '~/utils/backup'
import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'
import type { PushChannelResult } from '~/plugins/push.client'

type PushChannel = {
  supported: boolean
  enable: () => Promise<PushChannelResult>
  disable: () => Promise<PushChannelResult>
}

const timiAvatarOptions = [...TIMI_AVATAR_OPTIONS]
const settingsStore = useSettingsStore()
const platformCourse = usePlatformCourseStore()
const courseEnabled = String(useRuntimeConfig().public.platformCourseEnabled) === '1'
const {
  hasAccess: hasAppearanceAccess,
  pending: subscriptionPending,
  checkFailed: subscriptionFailed,
  refresh: refreshSubscription,
  entitlement,
} = useSubscriptionAccess()
const accessStore = useAccessStore()
const authStore = useAuthStore()
const sharedSync = useSharedBoardSync()
const userStore = useUserStore()
const tagsStore = useTagsStore()
const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const { confirm } = useConfirm()
const { success, warning, error: notifyError, seedReminderRules, muteReminderRules } = useNotification()
const settingsGroups = [
  { id: 'workspace', items: [
    { id: 'appearance', label: 'Оформление', icon: Palette },
    { id: 'board', label: 'Доска', icon: LayoutGrid },
    { id: 'tags', label: 'Теги', icon: Tags },
  ] },
  { id: 'application', items: [
    { id: 'notifications', label: 'Уведомления', icon: BellRing },
    { id: 'prefs', label: 'Поведение', icon: SlidersHorizontal },
  ] },
  { id: 'storage', items: [
    { id: 'data', label: 'Данные', icon: HardDrive },
  ] },
] as const
const sectionOptions = settingsGroups.flatMap(group => group.items.map(item => ({ value: item.id, label: item.label })))
type SettingsSection = (typeof sectionOptions)[number]['value']
const section = useState<SettingsSection>('settings-section', () => 'appearance')
const isMobileSettings = useMediaQuery(MOBILE_VIEWPORT_MEDIA)
const mobileGroups = [
  { id: 'application', label: 'Приложение', items: [
    { id: 'appearance', label: 'Оформление', icon: Palette },
    { id: 'notifications', label: 'Уведомления', icon: BellRing },
    { id: 'prefs', label: 'Поведение', icon: SlidersHorizontal },
  ] },
  { id: 'workspace', label: 'Рабочее пространство', items: [
    { id: 'tags', label: 'Теги', icon: Tags },
  ] },
  { id: 'storage', label: 'Данные и доступ', items: [
    { id: 'data', label: 'Данные', icon: HardDrive },
  ] },
] as const
const mobileDetail = ref(section.value === 'notifications')
const mobileOverview = ref<HTMLElement | null>(null)
const compactNav = ref<HTMLElement | null>(null)

function showPane(id: SettingsSection) {
  return section.value === id && (!isMobileSettings.value || (mobileDetail.value && id !== 'board'))
}

function showMobileOverview() {
  mobileDetail.value = false
  void nextTick(() => {
    const target = mobileOverview.value?.querySelector<HTMLButtonElement>(`[aria-controls="settings-${section.value}"]`)
    target?.focus({ preventScroll: true })
    mobileOverview.value?.scrollIntoView?.({ block: 'start' })
  })
}

function selectSection(value: string, compact = false) {
  const match = sectionOptions.find(option => option.value === value)
  if (!match || (isMobileSettings.value && match.value === 'board')) return
  const reselected = section.value === match.value
  if (isMobileSettings.value) mobileDetail.value = true
  section.value = match.value
  if (match.value === 'notifications') {
    if (reselected) void revealNotificationSettings()
  } else if (isMobileSettings.value) {
    void nextTick(() => {
      const title = document.getElementById('settings-' + match.value + '-title')
      title?.focus({ preventScroll: true })
      title?.scrollIntoView?.({ block: 'start' })
    })
  } else if (compact) {
    void nextTick(() => compactNav.value?.querySelector('button')?.focus({ preventScroll: true }))
  }
}

watch(isMobileSettings, (mobile) => {
  if (mobile) mobileDetail.value = false
})
const layoutOptions = [
  { value: 'compact', label: 'Компактно' },
  { value: 'normal', label: 'Обычно' },
  { value: 'wide', label: 'Просторно' },
]
const toastOptions = Array.from({ length: 7 }, (_, i) => ({ value: String(i + 2), label: `${i + 2} сек.` }))
function selectBoardDensity(value: string) {
  if (value === 'compact' || value === 'normal' || value === 'wide') settingsStore.setBoardLayoutDensity(value)
}
const themeOptions = [
  { value: 'system', label: 'Системная' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
]
function themePreviews(value: string) {
  return value === 'system' ? ['dark', 'light'] : [value]
}
const notificationGroup = ref<HTMLElement | null>(null)
async function revealNotificationSettings() {
  await nextTick()
  const group = notificationGroup.value
  if (!showPane('notifications') || !group) return
  group.focus({ preventScroll: true })
  group.scrollIntoView({ block: 'nearest' })
}
watch(section, (value) => {
  if (isMobileSettings.value) mobileDetail.value = value !== 'board'
  void revealNotificationSettings()
})
const notificationStatus = computed(() => {
  if (pushBusy.value) return 'Обновляем настройки…'
  if (!cloudMode.value || !pushChannel?.supported) return 'Только в приложении'
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    return 'Разрешите уведомления в настройках браузера'
  }
  return notificationsOn.value ? 'В приложении и на этом устройстве' : 'На этом устройстве выключены'
})
const busyAction = ref<'import' | 'restore' | 'recovery' | null>(null)
const backupBusy = computed(() => busyAction.value !== null)

const pushChannel =
  (useNuxtApp() as unknown as { $pushChannel?: PushChannel }).$pushChannel ?? null
const pushActive = ref(false)
const pushBusy = ref(false)

const cloudMode = computed(
  () =>
    authStore.isAuthenticated &&
    authStore.authMode !== 'local' &&
    !accessStore.isDemo
)

const notificationsOn = computed(() =>
  pushChannel?.supported && cloudMode.value
    ? settingsStore.notificationsEnabled && pushActive.value
    : settingsStore.notificationsEnabled
)

const tagsCount = computed(() => tagsStore.tags.length)

const tagsAsideLabel = computed(() => tagsCount.value ? String(tagsCount.value) : '')
const workspaceStats = computed(() => ({
  tasks: tasksStore.tasks.filter((task) => task.type !== 'HABIT').length,
  habits: tasksStore.getHabits().length,
  boards: branchesStore.boards.length,
  deleted: tasksStore.deletedTasks.length,
}))

const canUseServerBackup = computed(
  () =>
    !accessStore.isDemo &&
    authStore.isAuthenticated &&
    authStore.authMode !== 'local'
)

const backendFetch = $fetch as unknown as <T = unknown>(
  url: string,
  options?: Record<string, unknown>
) => Promise<T>

onMounted(() => {
  requestAnimationFrame(revealNotificationSettings)
  void detectPushState()
})

async function detectPushState() {
  if (!pushChannel?.supported || !cloudMode.value) return
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = registration
      ? await registration.pushManager.getSubscription()
      : null
    pushActive.value = Boolean(subscription)
  } catch {
    pushActive.value = false
  }
}

function pushFailureText(reason?: PushChannelResult['reason']) {
  if (reason === 'denied') return 'Браузер блокирует push — разрешите уведомления в настройках сайта'
  if (reason === 'unsupported') return 'Браузер не поддерживает push-уведомления'
  return 'Push сейчас недоступен — попробуйте позже'
}

async function toggleNotifications(checked: boolean) {
  if (pushBusy.value) return
  pushBusy.value = true
  const previousActive = pushActive.value
  const previousEnabled = settingsStore.notificationsEnabled
  try {
    settingsStore.setNotificationsEnabled(checked)
    if (!pushChannel?.supported || !cloudMode.value) {
      if (checked && cloudMode.value) void seedReminderRules()
      if (!checked && cloudMode.value) void muteReminderRules()
      return
    }

    if (checked) {
      const result = await pushChannel.enable()
      if (result.ok) {
        pushActive.value = true
        success('Push-уведомления включены')
        void seedReminderRules()
        return
      }
      settingsStore.setNotificationsEnabled(false)
      pushActive.value = false
      warning(pushFailureText(result.reason))
      return
    }

    const result = await pushChannel.disable()
    if (!result.ok) {
      settingsStore.setNotificationsEnabled(previousEnabled)
      pushActive.value = previousActive
      warning('Не удалось отключить push на этом устройстве — попробуйте ещё раз')
      return
    }
    pushActive.value = false
    void muteReminderRules()
  } finally {
    pushBusy.value = false
  }
}

const accessMode = computed(() => {
  if (subscriptionPending.value) return 'Проверяем подписку…'
  if (subscriptionFailed.value) return 'Не удалось проверить подписку.'
  if (!hasAppearanceAccess.value) return 'Базовый тариф'
  if (entitlement.value?.permanent) return 'Бессрочный доступ'
  const date = new Date(entitlement.value?.expiresAt ?? '')
  if (Number.isNaN(date.getTime())) return 'Подписка активна'
  return 'Подписка до ' + date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
})

const profileActionLabel = computed(() =>
  authStore.isAuthenticated ? 'Удалить аккаунт' : 'Очистить профиль',
)
const profileActionBusy = ref(false)
const accountDeletionBillingWarning = 'Удаление аккаунта не отменяет автопродление Robokassa. Если вы оформляли подписку, отключите списания отдельно.'

async function removeAccountProfile() {
  if (profileActionBusy.value) return
  profileActionBusy.value = true
  try {
    if (!authStore.isAuthenticated) {
      const ok = await confirm('Очистить локальный профиль?', { confirmLabel: 'Очистить' })
      if (!ok) return
      userStore.resetProfile()
      success('Локальный профиль очищен')
      return
    }

    const expectedId = authStore.currentUser?.id
    if (!expectedId) return
    const ok = await confirm(`Удалить аккаунт безвозвратно? ${accountDeletionBillingWarning}`)
    if (!ok) return
    const result = await authStore.deleteAccount(expectedId)
    if (!result.success) {
      notifyError(result.error || 'Не удалось удалить аккаунт')
      return
    }

    success('Аккаунт удалён')
    await navigateTo('/auth')
  } finally {
    profileActionBusy.value = false
  }
}

async function exitDemoToRegister() {
  const ok = await confirm(
    'Завершить демо-режим и перейти к регистрации? Локальные демо-данные будут сброшены.',
    { confirmLabel: 'Выйти из демо' }
  )
  if (!ok) return
  accessStore.leaveDemo()
  sessionStorage.setItem('cof-workspace-fresh', '1')
  sessionStorage.setItem('cof-exit-demo', '1')
  window.location.assign('/register')
}

const accentOptions = computed(() =>
  ACCENT_COLORS.map((color, index) => ({
    label: index === 0 ? adaptiveAccentName.value : color.name,
    value: color.value,
    color: index === 0 ? adaptiveAccentColor.value : color.value,
  }))
)

const adaptiveAccentName = computed(() =>
  settingsStore.theme === 'dark' ? 'Белый' : 'Графитовый'
)
const adaptiveAccentColor = computed(() =>
  settingsStore.theme === 'dark' ? '#ffffff' : '#2b2b2b'
)

const accentLabel = computed(() => {
  const found = ACCENT_COLORS.find((color) => color.value === settingsStore.accentColor)
  if (found === ACCENT_COLORS[0]) return adaptiveAccentName.value
  return found?.name ?? 'Пользовательский'
})

const isCustomAccent = computed(
  () => !ACCENT_COLORS.some((color) => color.value === settingsStore.accentColor)
)

const backupAvailability = ref<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle')
const backupDate = ref('')
let backupRequest = 0

async function refreshBackupAvailability() {
  const request = ++backupRequest
  backupAvailability.value = 'loading'
  backupDate.value = ''
  if (accessStore.isDemo) {
    backupAvailability.value = 'missing'
    return
  }
  if (!canUseServerBackup.value) {
    const local = readAutoBackup()
    backupDate.value = local?.exportedAt || ''
    backupAvailability.value = local ? 'ready' : 'missing'
    return
  }
  const ownerId = authStore.currentUser?.id
  if (!ownerId) { backupAvailability.value = 'error'; return }
  try {
    const metadata = await backendFetch<{ exportedAt: string }>(getBackendUrl('/api/backup'), {
      ...getBackendFetchOptions(),
      headers: { [SHARED_EXPECTED_ACCOUNT_HEADER]: ownerId },
      query: { metadata: '1', userId: ownerId },
      retry: 0,
    })
    if (request !== backupRequest || ownerId !== authStore.currentUser?.id) return
    backupDate.value = metadata.exportedAt
    backupAvailability.value = metadata.exportedAt ? 'ready' : 'missing'
  } catch (error) {
    if (request !== backupRequest || ownerId !== authStore.currentUser?.id) return
    const status = (error as { statusCode?: number }).statusCode
    backupAvailability.value = status === 404 ? 'missing' : 'error'
  }
}

watch([section, canUseServerBackup, () => authStore.currentUser?.id], ([current]) => {
  if (import.meta.client && current === 'data') void refreshBackupAvailability()
}, { immediate: true })

const lastBackupText = computed(() => {
  if (backupAvailability.value === 'ready') {
    return backupDate.value ? new Date(backupDate.value).toLocaleString('ru-RU') : 'Копия доступна'
  }
  if (backupAvailability.value === 'error') return 'Не удалось проверить наличие копии'
  if (backupAvailability.value === 'loading' || backupAvailability.value === 'idle') return 'Проверяем наличие копии…'
  return 'Резервная копия ещё не создавалась'
})

function selectTheme(mode: string) {
  if (mode === 'system' || mode === 'light' || mode === 'dark') settingsStore.setThemeMode(mode)
}

function setAccentColor(color: string) {
  settingsStore.setAccentColor(color)
}

function setPresetAccent(color: string) {
  setAccentColor(color)
}

function toggleSounds(checked: boolean) {
  settingsStore.setSoundEnabled(checked)
}

function toggleHaptics(checked: boolean) {
  settingsStore.setHapticsEnabled(checked)
}

function toggleDangerConfirm(checked: boolean) {
  settingsStore.setConfirmDangerActions(checked)
}

function toggleAutoBackup(checked: boolean) {
  settingsStore.setAutoBackup(checked)
}

function resetAppearance() {
  settingsStore.setTheme('dark')
  settingsStore.setAccentColor(ACCENT_COLORS[0].value)
  settingsStore.setTimiAvatarStyle(DEFAULT_TIMI_AVATAR)
  settingsStore.setUiDensity('comfortable')
  settingsStore.setAppBackgroundMode('default')
  settingsStore.setCustomBackgroundImage('')
  settingsStore.setBackgroundIntensity('normal')
  success('Оформление сброшено')
}

const recoveryOwner = computed(() => section.value === 'data' && canUseServerBackup.value &&
  authStore.cloudSessionStatus === 'verified' ? authStore.currentUser?.id : undefined)
const recoveryOptions = ref<{ label: string; value: string }[]>([])
const recoveryKey = ref('')

watch(recoveryOwner, owner => {
  recoveryOptions.value = []
  recoveryKey.value = ''
  if (!import.meta.client || !owner) return
  try {
    recoveryOptions.value = personalRecoveryKeys(owner, localStorage).flatMap((value, index) => {
      const time = personalRecoveryTime(owner, value)
      return time === undefined ? [] : [{ value, label: `${index + 1} · ${new Date(time).toLocaleString('ru-RU')}` }]
    })
    recoveryKey.value = recoveryOptions.value[0]?.value || ''
  } catch { /* Local storage may be disabled. Server backups stay available. */ }
}, { immediate: true })

function downloadBackup(payload: BackupPayload, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function exportRecovery() {
  const owner = recoveryOwner.value
  const key = recoveryKey.value
  if (!owner || !key || backupBusy.value) return
  busyAction.value = 'recovery'
  try {
    if (!await authStore.verifySessionIdentity(owner) || owner !== recoveryOwner.value ||
        key !== recoveryKey.value || personalRecoveryTime(owner, key) === undefined) {
      throw new Error('Recovery unavailable')
    }
    const payload = JSON.parse(localStorage.getItem(key) || 'null') as BackupPayload | null
    if (payload?.version !== 1 || !payload.workspace || !workspaceFromBackupPayload(payload)) {
      throw new Error('Invalid recovery')
    }
    const date = new Date(payload.exportedAt).toISOString()
    downloadBackup({ version: 1, exportedAt: date, data: {}, workspace: payload.workspace },
      `cof-local-${date.replaceAll(':', '-')}.json`)
  } catch {
    notifyError('Не получилось сохранить файл')
  } finally {
    busyAction.value = null
  }
}

function exportData() {
  try {
    const payload = buildBackupPayload()
    downloadBackup(payload, `cof-backup-${new Date().toISOString().split('T')[0]}.json`)
    success('Данные экспортированы')
  } catch (err) {
    console.error(err)
    notifyError('Не получилось сохранить файл')
  }
}

type RestoreContext = {
  owner: string
  baseFingerprint: string
  local: string
  journal: ReturnType<typeof browserPersonalSyncJournal>
}

function prepareRestore(owner: string): RestoreContext {
  const journal = browserPersonalSyncJournal()
  const base = journal.tab(owner)
  if (!base || journal.owner() !== owner || journal.blocked(owner) || journal.restoring(owner)) throw new Error('Workspace must be synchronized first')
  const workspace = buildWorkspaceSnapshot()
  journal.preserveBackup(owner, workspace)
  journal.saveDraft(owner, workspace)
  journal.markRestore(owner)
  return { owner, baseFingerprint: base.cloud, local: JSON.stringify(workspace), journal }
}

async function applyRestoredWorkspace(
  workspace: ReturnType<typeof buildWorkspaceSnapshot>,
  expectedUserId: string,
  exportedAt: string | undefined,
  baseFingerprint: string | undefined,
  context: RestoreContext
) {
  if (
    !isSyncFingerprint(baseFingerprint) ||
    await personalSyncFingerprint(workspace) !== baseFingerprint ||
    !(await authStore.verifySessionIdentity(expectedUserId)) ||
    JSON.stringify(buildWorkspaceSnapshot()) !== context.local
  ) {
    throw new Error('Session or workspace changed during backup restore')
  }
  const resumeShared = sharedSync.pauseForWorkspaceReplacement()
  try {
    if (!hydrateStoresFromWorkspace(workspace, expectedUserId)) throw new Error('Session changed during backup restore')
    const normalized = buildCloudWorkspaceSnapshot()
    const raw = JSON.stringify(normalized)
    const local = await personalSyncFingerprint(normalized)
    if (authStore.currentUser?.id !== expectedUserId || raw !== JSON.stringify(buildCloudWorkspaceSnapshot())) throw new Error('Workspace changed during backup restore')
    context.journal.acknowledge(expectedUserId, { cloud: baseFingerprint, local })
    context.journal.clearDraft(expectedUserId)
    context.journal.clearRestore(expectedUserId)
    try { if (saveAutoBackup(expectedUserId) && exportedAt) settingsStore.recordBackup() }
    catch { warning('Облачные данные восстановлены, но локальная резервная копия не записана.') }
    success('Данные восстановлены. Перезагружаем страницу…')
    window.location.reload()
  } finally { resumeShared() }
}
async function restoreServerWorkspace(owner: string, body: Record<string, unknown> = {}) {
  const context = prepareRestore(owner)
  try {
    const result = await backendFetch<{
      workspace: ReturnType<typeof buildWorkspaceSnapshot>
      exportedAt: string
      baseFingerprint: string
    }>(getBackendUrl('/api/backup/restore'), {
      method: 'POST',
      headers: { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner },
      ...getBackendFetchOptions(), retry: 0,
      body: { ...body, userId: owner, baseFingerprint: context.baseFingerprint },
    })
    await applyRestoredWorkspace(result.workspace, owner, result.exportedAt, result.baseFingerprint, context)
  } catch (error) {
    // Outcome may be ambiguous. Do not send an unguarded overwrite afterward.
    context.journal.block(owner)
    throw error
  }
}

type WorkspaceMutationContext = {
  owner: string | null
  authMode: typeof authStore.authMode
  authenticated: boolean
  demo: boolean
  cloud: boolean
}

function captureWorkspaceMutation(): WorkspaceMutationContext {
  return {
    owner: authStore.currentUser?.id || null,
    authMode: authStore.authMode,
    authenticated: authStore.isAuthenticated,
    demo: accessStore.isDemo,
    cloud: canUseServerBackup.value,
  }
}

function sameWorkspaceMutation(context: WorkspaceMutationContext) {
  const current = captureWorkspaceMutation()
  return current.owner === context.owner && current.authMode === context.authMode &&
    current.authenticated === context.authenticated && current.demo === context.demo && current.cloud === context.cloud
}

async function verifyBackupUserId(expectedUserId: string | null, context: WorkspaceMutationContext) {
  if (!expectedUserId || !sameWorkspaceMutation(context) || authStore.currentUser?.id !== expectedUserId ||
      !(await authStore.verifySessionIdentity(expectedUserId)) || !sameWorkspaceMutation(context)) {
    throw new Error('Unable to verify backup account')
  }
  return expectedUserId
}

function restoreLocalBackupAndReload(payload: unknown, message: string) {
  // A local import cannot manufacture a cloud reset or bypass server CAS.
  if (canUseServerBackup.value) throw new Error('Cloud workspace requires verified restore')
  const resumeShared = sharedSync.pauseForWorkspaceReplacement()
  try {
    if (!restoreBackupPayload(payload)) throw new Error('Restore failed')
    success(message)
    window.location.reload()
  } finally { resumeShared() }
}

function importData() {
  if (backupBusy.value || accessStore.isDemo) return
  const context = captureWorkspaceMutation()
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = async (event: Event) => {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (!file || backupBusy.value) return
    if (!sameWorkspaceMutation(context)) {
      notifyError('Аккаунт изменился. Откройте импорт заново.')
      return
    }

    busyAction.value = 'import'
    try {
      const parsed = JSON.parse(await file.text()) as BackupPayload
      if (!sameWorkspaceMutation(context)) throw new Error('Account changed while reading backup')
      if (!parsed || parsed.version !== 1) throw new Error('Invalid backup format')
      const workspace = workspaceFromBackupPayload(parsed)
      if (context.cloud && !workspace) throw new Error('No supported cloud workspace in backup')
      const confirmed = await confirm(
        'Импорт заменит текущие данные рабочего пространства данными из файла. Продолжить?',
        { confirmLabel: 'Импортировать' }
      )
      if (!confirmed || !sameWorkspaceMutation(context)) return

      if (context.cloud) {
        const expectedUserId = await verifyBackupUserId(context.owner, context)
        await restoreServerWorkspace(expectedUserId, {
          exportedAt: parsed.exportedAt || new Date().toISOString(),
          workspace,
        })
        return
      }

      if (!workspace) {
        restoreLocalBackupAndReload(parsed, 'Данные импортированы. Перезагружаем страницу…')
        return
      }
      restoreLocalBackupAndReload({
        version: 1,
        exportedAt: parsed.exportedAt || new Date().toISOString(),
        data: parsed.data || {},
        workspace,
      }, 'Данные импортированы. Перезагружаем страницу…')
    } catch (err) {
      console.error(err)
      notifyError('Не получилось открыть этот файл')
    } finally {
      busyAction.value = null
    }
  }
  input.click()
}

async function restoreAutoBackup() {
  if (backupBusy.value || backupAvailability.value !== 'ready' || accessStore.isDemo) return
  const context = captureWorkspaceMutation()
  const confirmed = await confirm(
    'Восстановить резервную копию? Текущие данные могут быть заменены данными из копии.',
    { confirmLabel: 'Восстановить' }
  )
  if (!confirmed || !sameWorkspaceMutation(context) || backupBusy.value) return
  busyAction.value = 'restore'
  try {
    if (context.cloud) {
      const expectedUserId = await verifyBackupUserId(context.owner, context)
      await restoreServerWorkspace(expectedUserId)
      return
    }

    const backup = readAutoBackup()
    if (!backup) {
      warning('Нет сохранённой копии')
      return
    }
    restoreLocalBackupAndReload(backup, 'Данные восстановлены. Перезагружаем страницу…')
  } catch (err) {
    console.error(err)
    const status = Number((err as { statusCode?: number })?.statusCode || 0)
    if (status === 404) {
      warning('На сервере ещё нет резервной копии — сначала создайте её')
      return
    }
    notifyError('Не получилось восстановить данные')
  } finally {
    busyAction.value = null
  }
}

async function resetAllData() {
  if (backupBusy.value) return
  const context = captureWorkspaceMutation()
  const confirmed = await confirm(
    'Удалить задачи, доски, события календаря, теги, награды, уведомления и прогресс и сбросить настройки? Профиль и вход сохранятся.'
  )
  if (!confirmed || !sameWorkspaceMutation(context) || backupBusy.value) return

  let resumeShared: (() => void) | undefined
  try {
    const owner = context.cloud ? await verifyBackupUserId(context.owner, context) : context.owner
    if (!sameWorkspaceMutation(context)) return
    resumeShared = sharedSync.pauseForWorkspaceReplacement()
    if (context.cloud && owner) {
      const journal = browserPersonalSyncJournal()
      if (!journal.tab(owner) || journal.owner() !== owner || journal.blocked(owner) || journal.restoring(owner)) throw new Error('Sync requires reconciliation')
      const workspace = buildWorkspaceSnapshot()
      journal.preserveBackup(owner, workspace)
      journal.saveDraft(owner, workspace)
      journal.markReset(owner)
    }
    accessStore.wipeLocalWorkspace({
      markFresh: false,
      includePrefs: true,
      discardDemo: false,
    })
    if (context.demo) markDemoWorkspaceCleared()
    persistWorkspaceStores()
    window.location.reload()
  } catch {
    notifyError('Сначала завершите синхронизацию, чтобы сброс не затронул более новые данные')
  } finally { resumeShared?.() }
}
</script>

<style scoped lang="scss">
.settings {
  container: settings / inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
  inline-size: min(100%, 66rem);
  margin-inline: auto;
  min-inline-size: 0;
}

.demo-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-shrink: 0;
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  @include ui-matte-surface;

  &__copy {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
    flex: 1;

    strong {
      color: var(--color-text-primary);
      font-size: var(--text-sm);
      font-weight: var(--weight-semibold);
    }

    span {
      @include meta-text;
      @include text-clamp(2);
    }
  }

  :deep(.app-button) {
    flex-shrink: 0;
  }
}

.settings-shell {
  display: grid;
  grid-template-columns: 13rem minmax(0, 1fr);
  align-items: start;
  min-inline-size: 0;
}

.settings-sidebar {
  align-self: stretch;
  min-inline-size: 0;
  padding: var(--space-6) var(--space-3);
  border-inline-end: var(--ui-border);
}

.settings-nav,
.settings-nav__group {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-1);
}

.settings-nav__group + .settings-nav__group {
  margin-block-start: var(--space-2);
  padding-block-start: var(--space-3);
  border-block-start: var(--ui-border);
}

.settings-nav .settings-nav__item {
  justify-content: flex-start;
  gap: var(--space-3);
  padding-inline: var(--space-3);
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  text-align: start;

  &[aria-current] {
    color: var(--color-text-primary);
    background-color: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  }
}

.settings-compact-nav { display: none; }

.settings-pane {
  container: settings-pane / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  min-inline-size: 0;
  padding: var(--space-6);

  > :not(h2) + * { margin-block-start: var(--space-3); }

  h2 {
    @include heading-2;
    display: flex;
    align-items: center;
    min-block-size: var(--control-height);
    margin: 0;
    overflow-wrap: anywhere;
  }

  h3 {
    margin: 0 0 var(--space-1);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    font-weight: var(--weight-semibold);
  }
}

.notification-group {
  scroll-margin-block: var(--overlay-offset-block);
  &:focus-visible { @include focus-ring; }
}

.timi-schedule-note {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.theme-preview {
  position: relative;
  inline-size: 100%;
  aspect-ratio: 2.2;
  min-block-size: var(--space-12);
  max-block-size: calc(2 * var(--space-12));
  overflow: hidden;
}

.theme-preview__layer {
  position: absolute;
  inset: 0;
  padding: var(--space-2) var(--space-2) 0;
  background: color-mix(in srgb, CanvasText 9%, Canvas);

  &--dark { color-scheme: dark; }
  &--light { color-scheme: light; }
}

.theme-preview--system .theme-preview__layer--light { clip-path: inset(0 0 0 50%); }

.theme-preview__window {
  display: grid;
  grid-template-columns: 28% minmax(0, 1fr);
  grid-template-rows: var(--space-3) 1fr;
  block-size: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, CanvasText 20%, Canvas);
  border-radius: var(--radius-xs) var(--radius-xs) 0 0;
  background: Canvas;
}

.theme-preview__top,
.theme-preview__rail,
.theme-preview__board {
  display: flex;
  gap: var(--space-1);
  padding: var(--space-1);

  i {
    display: block;
    background: color-mix(in srgb, CanvasText 24%, Canvas);
  }
}

.theme-preview__top {
  grid-column: 1 / -1;
  align-items: center;
  border-block-end: 1px solid color-mix(in srgb, CanvasText 14%, Canvas);

  i {
    inline-size: var(--space-1);
    block-size: var(--space-1);
    border-radius: var(--radius-full);
  }
}

.theme-preview__rail {
  flex-direction: column;
  border-inline-end: 1px solid color-mix(in srgb, CanvasText 14%, Canvas);

  i {
    inline-size: 100%;
    block-size: var(--space-1);
    border-radius: var(--radius-full);
  }
}

.theme-preview__board {
  align-items: center;

  i {
    flex: 1;
    block-size: 38%;
    border-radius: var(--radius-xs);
  }
  i:nth-child(2) { transform: translateY(-20%); }
}

.accent-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}

.accent-group {
  display: grid;
  align-content: start;
  gap: var(--space-2);
  min-inline-size: 0;

  p {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
}

@container settings-pane (min-width: 32rem) {
  .accent-controls {
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-6);
  }

  .accent-group + .accent-group {
    padding-inline-start: var(--space-6);
    border-inline-start: var(--ui-border);
  }
}

.settings-actions {
  display: flex;
  justify-content: flex-end;
}

.settings-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);

  strong {
    @include heading-2;
    display: block;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    color: var(--color-text-primary);
  }
}

.settings-files {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.settings-files__single { grid-column: 1 / -1; }

.subscription-link {
  @include inline-link;
  display: inline-flex;
  align-items: center;
  min-block-size: var(--touch-target);
  justify-self: start;
  overflow-wrap: anywhere;
}

.settings-reset {
  border-block-start: var(--ui-border);
  padding-block-start: var(--space-3);

  :deep(.variant-danger) {
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
    color: var(--color-error);
  }
}

@container settings-pane (max-width: 26rem) {
  .settings-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-files { grid-template-columns: minmax(0, 1fr); }
  .settings-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}

@container settings (max-width: 43rem) {
  .settings-shell { grid-template-columns: minmax(0, 1fr); }
  .settings-sidebar { display: none; }

  .settings-compact-nav {
    display: block;
    padding: var(--space-3);
    border-block-end: var(--ui-border);
  }

  .settings-pane { padding: var(--space-3); }

  .settings-pane h2 {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    min-block-size: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}

@include mobile {
  .settings-shell {
    grid-template-columns: minmax(0, 1fr);

    &.settings-shell--overview {
      background: transparent;
      border: 0;
      box-shadow: none;
      backdrop-filter: none;
    }
  }

  .settings-mobile-overview {
    display: grid;
    gap: var(--space-4);
    min-inline-size: 0;

    > h2 {
      @include heading-2;
      margin: 0;
      padding-inline: var(--space-2);
    }
  }

  .settings-mobile-group {
    display: grid;
    gap: var(--space-2);
    min-inline-size: 0;

    > h3 {
      margin: 0;
      padding-inline: var(--space-3);
      color: var(--color-text-secondary);
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
    }
  }

  .settings-mobile-list {
    display: grid;
    gap: 0;
    min-inline-size: 0;
  }

  .settings-mobile-item {
    inline-size: 100%;
    min-block-size: calc(var(--touch-target) + var(--space-2));
    padding: var(--space-2) var(--space-3);
    color: var(--color-text-primary);
    text-align: start;
    white-space: normal;

    + .settings-mobile-item {
      border-block-start: var(--ui-border);
    }

    :deep(.label) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--space-3);
      inline-size: 100%;
      align-items: center;
      justify-content: stretch;
    }
  }

  .settings-mobile-item__icon {
    display: grid;
    place-items: center;
    inline-size: var(--space-8);
    block-size: var(--space-8);
    border-radius: var(--radius-xs);
    background-color: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  .settings-mobile-item__title {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    line-height: var(--leading-normal);
  }

  .settings-mobile-item__chevron {
    flex-shrink: 0;
    color: var(--color-text-secondary);
  }

  .settings-mobile-back {
    padding: var(--space-2) var(--space-3) 0;
    min-inline-size: 0;

    :deep(.app-button) {
      min-block-size: var(--touch-target);
      color: var(--color-text-primary);
    }
  }

  .settings-pane {
    gap: var(--space-2);
    padding: var(--space-3);

    h2 {
      position: static;
      inline-size: auto;
      block-size: auto;
      min-block-size: auto;
      min-inline-size: 0;
      overflow: visible;
      clip-path: none;
      white-space: normal;
    }

    :deep(.app-settings-row__body.is-responsive),
    :deep(.app-settings-row__body.is-stack) {
      grid-template-columns: minmax(0, 1fr);
    }

    :deep(.app-settings-row__body.is-responsive .app-button),
    .settings-actions :deep(.app-button),
    .settings-files :deep(.app-button) {
      inline-size: 100%;
      min-block-size: var(--touch-target);
      white-space: normal;
      text-wrap: balance;
    }
  }

  .theme-preview__window {
    grid-template-columns: 1fr;
    grid-template-rows: var(--space-3) 1fr;
  }

  .theme-preview__rail { display: none; }

  .demo-note {
    flex-wrap: wrap;
    align-items: stretch;

    &__copy { flex-basis: 100%; }

    :deep(.app-button) {
      width: 100%;
      min-height: var(--touch-target);
    }
  }
}
</style>
