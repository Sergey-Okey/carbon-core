<template>
  <header ref="headerRoot" class="header" :class="{ 'has-active-sheet': anySheetOpen }">
    <div class="header__panel header__identity">
      <HeaderBrand class="header__brand" :compact="isMobile" />
      <div class="section-title" :title="currentSectionTitle" aria-live="polite">
        {{ currentSectionTitle }}
      </div>
    </div>

    <HeaderQuickActions class="header__panel header__actions" :is-demo="accessStore.isDemo" @demo="exitDemoToRegister">
      <NotificationCenter :open="activeSheet === 'notifications'" @update:open="setNotificationsOpen" @open-settings="openNotificationSettings" />
      <HeaderUserMenu ref="userMenu" :open="isProfileModalOpen" :avatar="headerAvatar" @toggle="toggleProfileMenu"
        :name="headerDisplayName" :profile-active="route.path === '/profile'"
        :settings-active="route.path === '/app' && uiStore.activeNav === 'settings'"
        @open-profile="openProfile" @open-timi="openTimi" @open-settings="openSettings" @logout="logout" />
    </HeaderQuickActions>
    <LazyTimiAccessGate v-if="uiStore.showAiAgent && !isMobile && (route.path !== '/app' || uiStore.activeNav !== 'board')" mode="floating" @close="uiStore.closeAiAgent()" />
  </header>
</template>

<script setup lang="ts">
import { isMobileViewportNow } from '~/utils/mobileViewport'
import type { NavSection } from '~/stores/ui.store'
import { upgradeAvatarUrl } from '~/utils/avatarUrl'

const authStore = useAuthStore()
const userStore = useUserStore()
const uiStore = useUIStore()
const guidedTour = useGuidedTourStore()
const settingsSection = useState<string>('settings-section', () => 'appearance')
const accessStore = useAccessStore()
const branchesStore = useBranchesStore()
const route = useRoute()
const { info } = useNotification()
const { confirm } = useConfirm()
watch(
  [() => route.path, () => uiStore.activeNav],
  () => {
    if (uiStore.showAiAgent) uiStore.closeAiAgent()
  },
)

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

const activeSheet = ref<'none' | 'profile' | 'notifications'>('none')
const headerRoot = ref<HTMLElement | null>(null)
const userMenu = ref<{ panelRef?: HTMLElement | null } | null>(null)

const isProfileModalOpen = computed(() => activeSheet.value === 'profile')
const anySheetOpen = computed(() => activeSheet.value !== 'none')

const sectionTitles: Record<NavSection, string> = {
  board: 'Доска',
  tasks: 'Задачи',
  calendar: 'Календарь',
  friends: 'Общий доступ',
  analytics: 'Аналитика',
  settings: 'Настройки',
}

const { isMobile } = useMobileLayout()

watch(isMobile, (mobile) => {
  if (mobile && uiStore.showAiAgent) uiStore.closeAiAgent()
})

const currentSectionTitle = computed(() => {
  if (route.path === '/profile') return 'Профиль'

  if (
    !isMobile.value &&
    (uiStore.activeNav === 'board' || uiStore.activeNav === 'tasks')
  ) {
    const boardName = branchesStore.getActiveBoard()?.name?.trim()
    if (boardName) return boardName
  }

  return sectionTitles[uiStore.activeNav]
})

const headerAvatar = computed(() =>
  upgradeAvatarUrl(authStore.currentUser?.avatar || userStore.profile.avatar || '')
)

const headerDisplayName = computed(() => authStore.currentUser?.name || userStore.displayName || 'COF')

async function openSettings() {
  activeSheet.value = 'none'
  uiStore.closeAiAgent()
  uiStore.setActiveNav('settings')
  uiStore.setMobileMenuHidden(false)
  guidedTour.handleAction('nav:settings')
  if (route.path !== '/app') await navigateTo('/app')
}

async function openNotificationSettings() {
  settingsSection.value = 'notifications'
  await openSettings()
}
async function openTimi() {
  activeSheet.value = 'none'
  if (isMobile.value) {
    uiStore.setActiveNav('board')
    uiStore.setMobileMenuHidden(false)
    if (route.path !== '/app') await navigateTo('/app')
  } else {
    uiStore.openAiAgent()
  }
}

function openProfile() {
  activeSheet.value = 'none'
  navigateTo('/profile')
}

function setNotificationsOpen(open: boolean) {
  if (open) {
    uiStore.closeAiAgent()
    activeSheet.value = 'notifications'
    return
  }
  if (activeSheet.value === 'notifications') activeSheet.value = 'none'
}

function toggleProfileMenu() {
  uiStore.closeAiAgent()
  activeSheet.value = activeSheet.value === 'profile' ? 'none' : 'profile'
}

function logout() {
  activeSheet.value = 'none'
  authStore.logout()
  info('Вы вышли из аккаунта')
  navigateTo('/auth')
}

function handleDocumentClick(event: MouseEvent) {
  if (import.meta.client && isMobileViewportNow()) {
    return
  }
  if (activeSheet.value === 'none' || activeSheet.value === 'notifications') {
    return
  }
  const target = event.target as Node
  const profilePanelEl = userMenu.value?.panelRef ?? null
  if (
    !headerRoot.value?.contains(target) &&
    !profilePanelEl?.contains(target)
  ) {
    activeSheet.value = 'none'
  }
}

function closeProfilePanel() {
  if (activeSheet.value === 'profile') activeSheet.value = 'none'
}

function closeNotificationsSheet() {
  if (activeSheet.value === 'notifications') activeSheet.value = 'none'
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick)
  window.addEventListener('cof:close-profile-panel', closeProfilePanel)
  window.addEventListener('cof:close-notifications', closeNotificationsSheet)
})

useHeaderSheet(anySheetOpen)

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick)
  window.removeEventListener('cof:close-profile-panel', closeProfilePanel)
  window.removeEventListener('cof:close-notifications', closeNotificationsSheet)
})
</script>

<style scoped lang="scss">
.header {
  position: sticky;
  top: 0;
  z-index: var(--z-sticky);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  margin-block: max(var(--space-3), env(safe-area-inset-top, 0px)) 0;
  margin-inline-start: max(var(--space-3), env(safe-area-inset-left, 0px));
  margin-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  color: var(--color-text-primary);
  background: transparent;

  @include mobile {
    position: relative;
    flex: none;
    inset-inline: 0;
    margin: 0;
    padding-block: calc(env(safe-area-inset-top, 0px) + var(--space-2)) var(--space-2);
    padding-inline: max(var(--space-3), env(safe-area-inset-left, 0px)) max(var(--space-3), env(safe-area-inset-right, 0px));

    &.has-active-sheet { z-index: calc(var(--z-modal) + 2); }
    :global(html:has(.notification-panel.is-confirming)) & { z-index: var(--z-sticky); }
  }
}

.header__panel {
  @include ui-clear-glass;
  display: flex;
  align-items: center;
  min-block-size: var(--header-panel-height);
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background-clip: padding-box;

  @include mobile {
    padding-inline: var(--space-2);
  }
}

.header__identity {
  justify-self: start;
  gap: var(--space-3);
  max-inline-size: 100%;
  min-inline-size: 0;
}

.header__panel.header__actions {
  min-block-size: var(--header-panel-height);
}

.section-title {
  max-inline-size: 20rem;
  min-inline-size: 0;
  padding-inline-start: var(--space-3);
  border-inline-start: var(--ui-border);
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;

  @include mobile {
    display: none;
  }
}

.header__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 0 auto;
  white-space: nowrap;
}

</style>
