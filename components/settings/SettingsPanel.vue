<template>
  <section class="settings" :class="{ 'is-entered': entered }" aria-label="Настройки">
    <div v-if="accessStore.isDemo" class="demo-note" style="--enter-i: 0">
      <div class="demo-note__copy">
        <strong>Демо-режим</strong>
        <span>Данные не синхронизируются с сервером</span>
      </div>
      <AppButton type="button" variant="secondary" size="sm" @click="exitDemoToRegister">
        Выйти из демо
      </AppButton>
    </div>
    <div class="settings-layout">
      <article id="settings-appearance" class="card card--appearance" style="--enter-i: 1">
        <header class="card-head">
          <div class="card-head__title">
            <span class="card-head__icon" aria-hidden="true"><Palette :size="20" /></span>
            <h2>Оформление</h2>
          </div>
        </header>

        <div class="rows">
          <div class="row">
            <span class="row-icon" aria-hidden="true">
              <component :is="settingsStore.theme === 'light' ? Sun : Moon" :size="20" />
            </span>
            <div class="row-copy">
              <span>Светлая тема</span>
              <em>{{ themeLabel }}</em>
            </div>
            <AppSwitch
              :model-value="settingsStore.theme === 'light'"
              aria-label="Светлая тема"
              @update:model-value="toggleTheme"
            >
              <template #off>
                <Moon :size="14" />
              </template>
              <template #on>
                <Sun :size="14" />
              </template>
            </AppSwitch>
          </div>

          <div class="row">
            <span class="row-icon" aria-hidden="true">
              <Monitor :size="20" />
            </span>
            <div class="row-copy">
              <span>Как на устройстве</span>
              <em>Повторять светлую или тёмную тему устройства</em>
            </div>
            <AppSwitch
              :model-value="settingsStore.themeMode === 'system'"
              aria-label="Следовать системной теме"
              @update:model-value="toggleSystemTheme"
            />
          </div>

          <div class="row row--stack">
            <div class="row-main">
              <span class="row-icon" aria-hidden="true">
                <Palette :size="20" />
              </span>
              <div class="row-copy">
                <span>Акцент</span>
                <em>{{ accentLabel }}</em>
              </div>
            </div>
            <div class="accent-controls">
              <section class="accent-group" aria-label="Системные цвета">
                <p class="accent-group__label">Системные</p>
                <AppColorPicker
                  :model-value="settingsStore.accentColor"
                  :options="accentOptions"
                  label="Системные цвета"
                  @update:model-value="setPresetAccent"
                />
              </section>
              <section class="accent-group" aria-label="Свои цвета">
                <p class="accent-group__label">Свои</p>
                <AppCustomColorPicker
                  inline
                  :model-value="settingsStore.accentColor"
                  :active="isCustomAccent"
                  @update:model-value="setAccentColor"
                />
              </section>
            </div>
          </div>
        </div>

        <div class="card-foot">
          <AppButton type="button" variant="secondary" @click="resetAppearance">
            <RotateCcw :size="16" />
            Сбросить оформление
          </AppButton>
        </div>
      </article>

      <article id="settings-prefs" class="card card--prefs" style="--enter-i: 2">
        <header class="card-head">
          <div class="card-head__title">
            <span class="card-head__icon" aria-hidden="true"><SlidersHorizontal :size="16" /></span>
            <h2>Поведение и уведомления</h2>
          </div>

        </header>

        <div class="rows rows--grouped">
          <section class="group" aria-labelledby="settings-group-feedback">
            <p id="settings-group-feedback" class="group-label">Отклик</p>

            <div class="group-rows">
              <div class="row">
                <span class="row-icon" aria-hidden="true">
                  <Volume2 :size="20" />
                </span>
                <div class="row-copy">
                  <span>Звуки действий</span>
                  <em>При выполнении задач и предупреждениях</em>
                </div>
                <AppSwitch
                  :model-value="settingsStore.soundEnabled"
                  aria-label="Звуки действий"
                  @update:model-value="toggleSounds"
                />
              </div>

              <div class="row">
                <span class="row-icon" aria-hidden="true">
                  <Vibrate :size="20" />
                </span>
                <div class="row-copy">
                  <span>Вибрация</span>
                  <em>Если устройство поддерживает вибрацию</em>
                </div>
                <AppSwitch
                  :model-value="settingsStore.hapticsEnabled"
                  aria-label="Вибрация"
                  @update:model-value="toggleHaptics"
                />
              </div>


            </div>
          </section>

          <section class="group" aria-labelledby="settings-group-ui">
            <p id="settings-group-ui" class="group-label">Подтверждения</p>

            <div class="group-rows">
              <div class="row">
                <span class="row-icon" aria-hidden="true">
                  <ShieldAlert :size="20" />
                </span>
                <div class="row-copy">
                  <span>Подтверждение сброса</span>
                  <em>Спрашивать перед сбросом данных</em>
                </div>
                <AppSwitch
                  :model-value="settingsStore.confirmDangerActions"
                  aria-label="Подтверждать опасные действия"
                  @update:model-value="toggleDangerConfirm"
                />
              </div>
            </div>
          </section>
        </div>
        <section id="settings-notifications" ref="notificationGroup" class="group notification-group" tabindex="-1" aria-label="Уведомления">
              <div class="row">
                <span class="row-icon" aria-hidden="true">
                  <BellRing :size="20" />
                </span>
                <div class="row-copy">
                  <span>Получать уведомления</span>
                  <em>{{ notificationStatus }}</em>
                </div>
                <AppSwitch
                  :model-value="notificationsOn"
                  aria-label="Уведомления"
                  :disabled="pushBusy"
                  @update:model-value="toggleNotifications"
                />
              </div>
        <section v-if="cloudMode" class="group" aria-labelledby="timi-schedule">
          <h3 id="timi-schedule" class="group-label">Напоминания Тими</h3>
          <dl class="timi-schedule">
            <div><dt>План на сегодня</dt><dd>09:00</dd></div>
            <div><dt>Привычки</dt><dd>20:00</dd></div>
            <div><dt>Итоги недели</dt><dd>Вс, 18:00</dd></div>
          </dl>
        </section>
        </section>
      </article>

      <article id="settings-tags" class="card card--tags" style="--enter-i: 3">
        <header class="card-head">
          <div class="card-head__title">
            <span class="card-head__icon" aria-hidden="true"><Tags :size="16" /></span>
            <h2>Теги</h2>
          </div>
          <span class="card-head__aside">{{ tagsAsideLabel }}</span>
        </header>
        <p class="card-lead">Теги доступны во всех задачах и привычках.</p>



        <div class="card-body">
          <TagManager />
        </div>


      </article>

      <article id="settings-data" class="card card--data" style="--enter-i: 4">
        <header class="card-head">
          <div class="card-head__title">
            <span class="card-head__icon" aria-hidden="true"><HardDrive :size="16" /></span>
            <h2>Данные</h2>
          </div>
          <span class="card-head__aside">
            {{ settingsStore.autoBackup ? 'копия при выходе' : 'копии нет' }}
          </span>
        </header>

        <ul class="card-stats" aria-label="Сводка по данным">
          <li>
            <strong>{{ workspaceStats.tasks }}</strong>
            <span>задач</span>
          </li>
          <li>
            <strong>{{ workspaceStats.habits }}</strong>
            <span>привычек</span>
          </li>
          <li>
            <strong>{{ workspaceStats.boards }}</strong>
            <span>досок</span>
          </li>
          <li>
            <strong>{{ workspaceStats.deleted }}</strong>
            <span>в корзине</span>
          </li>
        </ul>

        <div class="rows">
          <div class="row">
            <span class="row-icon" aria-hidden="true">
              <HardDrive :size="18" />
            </span>
            <div class="row-copy">
              <span>Резервная копия при выходе</span>
              <em>Сохранять задачи, доски и прогресс на сервере</em>
            </div>
            <AppSwitch
              :model-value="settingsStore.autoBackup"
              aria-label="Резервная копия при выходе"
              @update:model-value="toggleAutoBackup"
            />
          </div>

          <div class="row">
            <span class="row-icon" aria-hidden="true">
              <Clock :size="18" />
            </span>
            <div class="row-copy">
              <span>Последняя резервная копия</span>
              <em>
                {{
                  settingsStore.lastBackupDate
                    ? lastBackupText
                    : 'Резервная копия ещё не создавалась'
                }}
              </em>
            </div>
          </div>
        </div>

        <div class="action-grid">
          <AppButton
            type="button"
            variant="secondary"
            :disabled="accessStore.isDemo || backupBusy"
            @click="exportData"
          >
            <FileJson :size="16" />
            Экспорт в JSON
          </AppButton>
          <AppButton
            type="button"
            variant="secondary"
            :disabled="accessStore.isDemo || backupBusy"
            :loading="busyAction === 'import'"
            @click="importData"
          >
            <Upload :size="16" />
            Импорт из JSON
          </AppButton>
          <AppButton
            type="button"
            variant="secondary"
            :disabled="accessStore.isDemo || backupBusy"
            :loading="busyAction === 'restore'"
            @click="restoreAutoBackup"
          >
            <RotateCcw :size="16" />
            Восстановить из копии
          </AppButton>
        </div>

        <div class="danger-row">
          <div class="danger-main">
            <span class="row-icon row-icon--danger" aria-hidden="true">
              <Trash2 :size="18" />
            </span>
            <div class="row-copy">
              <span>Сброс данных</span>
              <em>Удалит задачи, доски, теги и прогресс. Профиль сохранится.</em>
            </div>
          </div>
          <AppButton type="button" variant="danger" @click="resetAllData">
            <Trash2 :size="16" />
            Сбросить данные
          </AppButton>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import BellRing from 'lucide-vue-next/dist/esm/icons/bell-ring.js'
import Clock from 'lucide-vue-next/dist/esm/icons/clock.js'
import FileJson from 'lucide-vue-next/dist/esm/icons/file-braces.js'
import HardDrive from 'lucide-vue-next/dist/esm/icons/hard-drive.js'
import Monitor from 'lucide-vue-next/dist/esm/icons/monitor.js'
import Moon from 'lucide-vue-next/dist/esm/icons/moon.js'
import Palette from 'lucide-vue-next/dist/esm/icons/palette.js'
import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
import ShieldAlert from 'lucide-vue-next/dist/esm/icons/shield-alert.js'
import SlidersHorizontal from 'lucide-vue-next/dist/esm/icons/sliders-horizontal.js'
import Sun from 'lucide-vue-next/dist/esm/icons/sun.js'
import Tags from 'lucide-vue-next/dist/esm/icons/tags.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Upload from 'lucide-vue-next/dist/esm/icons/upload.js'
import Vibrate from 'lucide-vue-next/dist/esm/icons/vibrate.js'
import Volume2 from 'lucide-vue-next/dist/esm/icons/volume-2.js'
import { markDemoWorkspaceCleared } from '~/utils/accessStorage'
import { persistWorkspaceStores } from '~/utils/emptyWorkspace'
import { ACCENT_COLORS } from '~/utils/accentColors'
import {
  buildBackupPayload,
  hydrateStoresFromWorkspace,
  markBackupImportPending,
  readAutoBackup,
  restoreBackupPayload,
  saveAutoBackup,
  workspaceFromBackupPayload,
  type BackupPayload,
  type buildWorkspaceSnapshot,
} from '~/utils/backup'
import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'
import type { PushChannelResult } from '~/plugins/push.client'

type PushChannel = {
  supported: boolean
  enable: () => Promise<PushChannelResult>
  disable: () => Promise<PushChannelResult>
}

const settingsStore = useSettingsStore()
const accessStore = useAccessStore()
const authStore = useAuthStore()
const tagsStore = useTagsStore()
const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const { confirm } = useConfirm()
const { success, warning, error: notifyError, seedReminderRules, muteReminderRules } = useNotification()
const section = useState('settings-section', () => 'appearance')
const notificationGroup = ref<HTMLElement | null>(null)
function revealNotificationSettings() {
  if (section.value !== 'notifications' || !notificationGroup.value) return
  notificationGroup.value.scrollIntoView({ block: 'center' })
  notificationGroup.value.focus({ preventScroll: true })
  section.value = 'appearance'
}
watch(section, revealNotificationSettings, { flush: 'post' })
const notificationStatus = computed(() => {
  if (pushBusy.value) return 'Обновляем настройки…'
  if (!cloudMode.value || !pushChannel?.supported) return 'Только в приложении'
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    return 'Разрешите уведомления в настройках браузера'
  }
  return notificationsOn.value ? 'В приложении и на этом устройстве' : 'На этом устройстве выключены'
})
const entered = ref(false)
const busyAction = ref<'import' | 'restore' | null>(null)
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
  requestAnimationFrame(() => {
    entered.value = true
    revealNotificationSettings()
  })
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

async function exitDemoToRegister() {
  const ok = await confirm(
    'Завершить демо-режим и перейти к регистрации? Локальные демо-данные будут сброшены.'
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

const themeLabel = computed(() =>
  settingsStore.theme === 'dark' ? 'Сейчас тёмная тема' : 'Сейчас светлая тема'
)

const accentLabel = computed(() => {
  const found = ACCENT_COLORS.find((color) => color.value === settingsStore.accentColor)
  if (found === ACCENT_COLORS[0]) return adaptiveAccentName.value
  return found?.name ?? 'Пользовательский'
})

const isCustomAccent = computed(
  () => !ACCENT_COLORS.some((color) => color.value === settingsStore.accentColor)
)

const lastBackupText = computed(() => {
  if (!settingsStore.lastBackupDate) return ''
  return new Date(settingsStore.lastBackupDate).toLocaleString('ru-RU')
})

function setTheme(theme: 'dark' | 'light') {
  settingsStore.setTheme(theme)
}

function toggleTheme(checked: boolean) {
  setTheme(checked ? 'light' : 'dark')
}

function toggleSystemTheme(checked: boolean) {
  if (checked) {
    settingsStore.setThemeMode('system')
    return
  }
  settingsStore.setTheme(settingsStore.theme)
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
  settingsStore.setUiDensity('comfortable')
  settingsStore.setAppBackgroundMode('default')
  settingsStore.setCustomBackgroundImage('')
  settingsStore.setBackgroundIntensity('normal')
  success('Оформление сброшено')
}

function exportData() {
  try {
    const payload = buildBackupPayload()
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `cof-backup-${new Date().toISOString().split('T')[0]}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    success('Данные экспортированы')
  } catch (err) {
    console.error(err)
    notifyError('Не получилось сохранить файл')
  }
}

async function applyRestoredWorkspace(
  workspace: ReturnType<typeof buildWorkspaceSnapshot>,
  expectedUserId: string,
  exportedAt?: string
) {
  if (
    !(await authStore.verifySessionIdentity(expectedUserId)) ||
    !hydrateStoresFromWorkspace(workspace, expectedUserId)
  ) {
    throw new Error('Session identity changed during backup restore')
  }
  saveAutoBackup()
  if (exportedAt) settingsStore.recordBackup()
  markBackupImportPending()
  success('Данные восстановлены. Перезагружаем страницу…')
  window.location.reload()
}

async function verifyBackupUserId() {
  const expectedUserId = authStore.currentUser?.id
  if (!expectedUserId || !(await authStore.verifySessionIdentity(expectedUserId))) {
    throw new Error('Unable to verify backup account')
  }
  return expectedUserId
}

function importData() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = async (event: Event) => {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (!file) return

    busyAction.value = 'import'
    try {
      const parsed = JSON.parse(await file.text()) as BackupPayload
      const workspace =
        workspaceFromBackupPayload(parsed) ||
        (parsed as { workspace?: ReturnType<typeof buildWorkspaceSnapshot> }).workspace

      if (!workspace) {
        const restored = restoreBackupPayload(parsed)
        if (!restored) throw new Error('Restore failed')
        success('Данные импортированы. Перезагружаем страницу…')
        window.location.reload()
        return
      }

      if (canUseServerBackup.value) {
        const expectedUserId = await verifyBackupUserId()
        const result = await backendFetch<{
          workspace: ReturnType<typeof buildWorkspaceSnapshot>
          exportedAt: string
        }>(getBackendUrl('/api/backup/restore'), {
          method: 'POST',
          ...getBackendFetchOptions(),
          body: {
            userId: expectedUserId,
            exportedAt: parsed.exportedAt || new Date().toISOString(),
            workspace,
          },
        })
        await applyRestoredWorkspace(result.workspace, expectedUserId, result.exportedAt)
        return
      }

      const restored = restoreBackupPayload({
        version: 1,
        exportedAt: parsed.exportedAt || new Date().toISOString(),
        data: parsed.data || {},
        workspace,
      })
      if (!restored) throw new Error('Restore failed')
      success('Данные импортированы. Перезагружаем страницу…')
      window.location.reload()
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
  if (backupBusy.value) return
  busyAction.value = 'restore'
  try {
    if (canUseServerBackup.value) {
      const expectedUserId = await verifyBackupUserId()
      const result = await backendFetch<{
        workspace: ReturnType<typeof buildWorkspaceSnapshot>
        exportedAt: string
      }>(getBackendUrl('/api/backup/restore'), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: { userId: expectedUserId },
      })
      await applyRestoredWorkspace(result.workspace, expectedUserId, result.exportedAt)
      return
    }

    const backup = readAutoBackup()
    if (!backup) {
      warning('Нет сохранённой копии')
      return
    }
    const restored = restoreBackupPayload(backup)
    if (!restored) throw new Error('Restore failed')
    success('Данные восстановлены. Перезагружаем страницу…')
    window.location.reload()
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
  const confirmed = await confirm(
    'Удалить задачи, доску, теги и прогресс? Профиль и вход сохранятся.'
  )
  if (!confirmed) return

  const wasDemo = accessStore.isDemo
  accessStore.wipeLocalWorkspace({
    markFresh: false,
    includePrefs: true,
    discardDemo: false,
  })
  if (wasDemo) {
    markDemoWorkspaceCleared()
  } else {
    sessionStorage.setItem('cof-workspace-reset', '1')
  }
  persistWorkspaceStores()
  window.location.reload()
}
</script>

<style scoped lang="scss">
.settings {
  --enter-shift: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: visible;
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
  background: var(--color-surface-1);
  opacity: 0;
  transform: translateY(var(--enter-shift));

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

.settings-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--panel-gap);
}

.notification-group {
  border-block-start: var(--ui-border);
  padding-block-start: var(--space-4);
  gap: var(--space-4);
  scroll-margin-block: var(--overlay-offset-block);

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: var(--space-1);
  }
}

.timi-schedule {
  margin: 0;
  div {
    display: flex;
    justify-content: space-between;
    padding-block: var(--space-3);
    border-block-start: var(--ui-border);
    font-size: var(--text-sm);
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
}

.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  box-sizing: border-box;
  min-width: 0;
  height: auto;
  min-height: 0;
  flex-shrink: 0;
  padding: var(--form-padding);
  overflow: hidden;
  background: var(--color-surface-1);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  opacity: 0;
  transform: translateY(var(--enter-shift));
}

.settings.is-entered .demo-note,
.settings.is-entered .card {
  animation: settings-panel-in 380ms ease-out both;
  animation-delay: calc(var(--enter-i, 0) * 50ms);
}

@keyframes settings-panel-in {
  from {
    opacity: 0;
    transform: translateY(var(--enter-shift));
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .demo-note,
  .card {
    opacity: 1;
    transform: none;
  }

  .settings.is-entered .demo-note,
  .settings.is-entered .card {
    animation: none;
  }
}



.card-head {
  @include card-head;
  h2 { font-size: var(--text-lg); }
}

.card-head__title {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.card-head__icon {
  @include card-head-icon;
}

.card-head__aside {
  @include meta-text;
  font-weight: var(--weight-medium);
}

.card-lead {
  @include meta-text;
}

.card-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
    padding-block: var(--space-1);
  }

  strong {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    @include meta-text;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.card-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

.card-note {
  @include meta-text;
  margin: 0;
  margin-block-start: auto;
  padding-block-start: var(--form-field-gap);
  border-top: var(--ui-border);
}

.card-foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--form-field-gap);
  flex: 0 0 auto;
  margin-block-start: auto;
  padding-block-start: var(--form-field-gap);
  border-top: var(--ui-border);

  :deep(.app-button) {
    min-height: var(--control-height-md);
  }
}

.group {
  display: flex;
  flex-direction: column;
  gap: var(--form-label-gap);
  min-width: 0;
}

.group-rows {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap);
  min-width: 0;
}

.group-label {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.rows {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap);
  flex: 0 1 auto;
  min-width: 0;
  margin: 0;
}

.rows--grouped {
  gap: var(--space-4);
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-width: 0;
  min-height: var(--control-height-md);

  &--stack {
    flex-direction: column;
    align-items: stretch;
    gap: var(--form-label-gap);
  }
}

.row-main,
.danger-main {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-width: 0;
  flex: 1;
}

.row-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: var(--space-10);
  height: var(--space-10);
  color: var(--color-text-secondary);
  background: var(--color-surface-2);
  border-radius: var(--radius-md);

  &--danger {
    color: var(--color-error);
  }
}

.row-copy {
  display: grid;
  gap: var(--form-hint-gap);
  min-width: 0;
  flex: 1 1 auto;

  span {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    text-overflow: ellipsis;
    white-space: normal;
  }

  em {
    @include meta-text;
    font-size: var(--text-sm);
    font-style: normal;
  }
}

.accent-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  width: fit-content;
  max-width: 100%;
  min-width: 0;
}

.accent-group {
  display: grid;
  gap: var(--form-label-gap);
  min-width: 0;

  & + & {
    margin-inline-start: var(--space-4);
    padding-inline-start: var(--space-4);
    border-inline-start: var(--ui-border);
  }
}

.accent-group__label {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.action-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: var(--form-field-gap);

  :deep(.app-button) {
    width: 100%;
    min-height: var(--control-height-md);
  }
}

.danger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  margin: 0;
  padding-block-start: var(--form-field-gap);
  border-top: var(--ui-border);

  :deep(.app-button) {
    flex-shrink: 0;
    min-height: var(--control-height-md);
  }
}

@media (max-width: 1100px) {
  .settings {
    overflow: visible;
  }

  .settings-layout { grid-template-columns: minmax(0, 1fr); }


  .card {
    height: auto;
    min-height: 0;
  }
}

@include mobile {
  .demo-note {
    flex-wrap: wrap;
    align-items: stretch;

    &__copy {
      flex: 1 1 100%;
    }

    :deep(.app-button) {
      width: 100%;
      min-height: var(--touch-target);
    }
  }

  .card {
    gap: var(--space-4);
    padding: var(--space-4);
  }

  .row {
    min-height: var(--touch-target);
    gap: var(--space-3);
  }

  .row-icon {
    width: var(--space-9);
    height: var(--space-9);
  }

  .row-copy span { white-space: normal; }

  .action-grid {
    grid-template-columns: 1fr;
  }

  .accent-controls {
    flex-direction: column;
    width: 100%;
  }

  .accent-group {
    width: 100%;
  }

  .accent-group + .accent-group {
    margin-inline-start: 0;
    padding-inline-start: 0;
    border-inline-start: 0;
    margin-block-start: var(--form-field-gap);
    padding-block-start: var(--form-field-gap);
    border-block-start: var(--ui-border);
  }

  .accent-group :deep(.color-picker) {
    width: 100%;
  }

  .danger-row {
    flex-direction: column;
    align-items: stretch;
  }

  .danger-row :deep(.app-button),
  .card-foot :deep(.app-button),
  .action-grid :deep(.app-button) {
    width: 100%;
    min-height: var(--touch-target);
  }
}
</style>
