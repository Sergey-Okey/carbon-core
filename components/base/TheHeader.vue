<template>
  <header ref="headerRoot" class="header">
    <span class="header__brand">COF Board</span>
    <div class="section-title" aria-live="polite">
      {{ currentSectionTitle }}
    </div>

    <HeaderQuickActions :is-demo="accessStore.isDemo" @demo="exitDemoToRegister">
      <NotificationCenter :open="activeSheet === 'notifications'" @update:open="setNotificationsOpen" />
      <HeaderUserMenu ref="userMenu" :open="isProfileModalOpen" :avatar="headerAvatar" @toggle="toggleProfileMenu"
        @open-profile="openProfile" @logout="logout" />
    </HeaderQuickActions>
    <LazyTimiHub v-if="uiStore.showAiAgent && !isMobile" />
  </header>
</template>

<script setup lang="ts">
import type { NavSection } from '~/stores/ui.store'
import { upgradeAvatarUrl } from '~/utils/avatarUrl'

const authStore = useAuthStore()
const userStore = useUserStore()
const uiStore = useUIStore()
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
    'Завершить демо-режим и перейти к регистрации? Локальные демо-данные будут сброшены.'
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

const isMobileHeader = useMediaQuery('(max-width: 767px)')
const { isMobile } = useMobileLayout()

watch(isMobile, (mobile) => {
  if (mobile && uiStore.showAiAgent) uiStore.closeAiAgent()
})

const currentSectionTitle = computed(() => {
  if (route.path === '/profile') return 'Профиль'

  if (
    !isMobileHeader.value &&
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
  if (import.meta.client && window.matchMedia('(max-width: 767px)').matches) {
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
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: clamp(var(--space-2), 1.5vw, var(--space-3));
  margin-block: max(var(--space-3), env(safe-area-inset-top, 0px)) 0;
  margin-inline-start: max(var(--space-3), env(safe-area-inset-left, 0px));
  margin-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  padding-block: var(--space-2);
  padding-inline: clamp(var(--space-2), 2vw, var(--space-3));
  min-height: var(--space-11);
  box-sizing: border-box;
  border-radius: var(--radius-lg);
  
  @include glass;
  overflow: visible;
  background-color: var(--glass-surface);
  color: var(--color-text-primary);
  box-shadow: none;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    opacity var(--transition-standard);

  :global(html.has-header-sheet) & {
    z-index: calc(var(--z-modal) + 2);
  }

  @include mobile {
    position: fixed;
    inset-inline: 0;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2);
    margin: 0;
    padding-block: calc(env(safe-area-inset-top, 0px) + var(--space-2)) var(--space-2);
    padding-inline: max(var(--space-3), env(safe-area-inset-left, 0px)) max(var(--space-3), env(safe-area-inset-right, 0px));
    min-height: calc(env(safe-area-inset-top, 0px) + var(--space-11));
    border: none;
    border-bottom: var(--ui-border);
    border-radius: 0;
    -webkit-backdrop-filter: var(--glass-filter);
    backdrop-filter: var(--glass-filter);
    background-color: var(--glass-surface);
  }
}

.section-title {
  justify-self: center;
  max-width: min(320px, 40vw);
  overflow: hidden;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;

  @include mobile {
    display: none;
  }
}

.header__brand {
  flex: 0 0 auto;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  white-space: nowrap;
}

</style>
