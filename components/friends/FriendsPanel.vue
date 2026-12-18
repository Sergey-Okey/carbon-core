<template>
  <section class="share" aria-label="Общий доступ" data-tour="friends-page">
    <div v-if="!canUse" class="share-grid share-grid--locked">
      <AnalyticsWidgetShell
        title="Общий доступ"
        :icon="RadioTower"
        :span="12"
        enter="fade-up"
        :draggable="false"
        fluid
        class="share-shell"
      >
        <div class="locked">
          <EmptyState
            size="sm"
            title="Войдите для совместной работы"
            :icon="RadioTower"
          >
            <template #action>
              <AppButton type="button" variant="primary" @click="openAuth">Войти</AppButton>
            </template>
          </EmptyState>

          <div class="locked-perks" aria-label="Что откроется после входа">
            <GlassCard as="article" no-padding variant="surface" class="locked-card">
              <span class="locked-card__icon"><LayoutGrid :size="20" aria-hidden="true" /></span>
              <h3>Общие доски</h3>
              <p>Ваши и доступные вам.</p>
            </GlassCard>
            <GlassCard as="article" no-padding variant="surface" class="locked-card">
              <span class="locked-card__icon"><Users :size="20" aria-hidden="true" /></span>
              <h3>Люди</h3>
              <p>Друзья и запросы.</p>
            </GlassCard>
            <GlassCard as="article" no-padding variant="surface" class="locked-card">
              <span class="locked-card__icon"><Cloud :size="20" aria-hidden="true" /></span>
              <h3>Синхронизация</h3>
              <p>На всех устройствах.</p>
            </GlassCard>
          </div>
        </div>
      </AnalyticsWidgetShell>
    </div>

    <div v-else class="share-grid share-grid--catalog page-enter-stack">
      <div class="catalog-switches">
        <AppSegmentedControl v-model="catalogTab" :options="catalogOptions" size="sm" label="Раздел общего доступа" />
        <AppSegmentedControl v-model="catalogView" :options="viewOptions" size="sm" label="Вид каталога" />
        <AppSearch v-if="catalogTab === 'boards' && sharedSummaries.length" v-model="boardQuery"
          class="catalog-search" size="sm" placeholder="Доска или владелец" aria-label="Поиск по общим доскам" />
      </div>
      <AnalyticsWidgetShell
        v-if="catalogTab === 'boards'"
        title="Общие доски"
        :icon="LayoutGrid"
        :span="12"
        enter="fade-up"
        :draggable="false"
        fluid
        style="--tile-h: 100%; --enter-delay: 0ms"
      >
        <template #aside>
          <div class="widget-actions">
            <AppButton type="button" variant="secondary" size="sm" @click="openJoin">
              <Link2 :size="14" aria-hidden="true" />
              Ввести код
            </AppButton>
            <AppButton
              type="button"
              variant="ghost"
              size="sm"
              :loading="boardsLoading"
              icon-only
              aria-label="Обновить список досок"
              @click="refreshBoards"
            >
              <RefreshCw :size="16" aria-hidden="true" />
            </AppButton>
          </div>
        </template>

        <div
          v-if="boardsLoading && !sharedSummaries.length"
          class="boards-skeleton"
          role="status"
          aria-busy="true"
          aria-label="Загрузка общих досок"
        >
          <div v-for="row in SKELETON_ROWS" :key="row" class="boards-skeleton__row">
            <Skeleton variant="rect" size="sm" />
            <Skeleton variant="text" width="48%" />
          </div>
        </div>

        <div v-else-if="visibleBoardCount" class="board-sections">
          <section v-for="section in boardSections" v-show="section.boards.length" :key="section.id" class="board-section">
            <h3 class="board-section__heading">
              <button type="button" class="board-section__toggle" :aria-expanded="section.expanded"
                :aria-controls="boardListId + '-' + section.id" :disabled="Boolean(boardQuery.trim())"
                @click="toggleBoardSection(section.id)">
                <span class="board-section__title">{{ section.label }}</span>
                <span class="board-section__count">{{ section.boards.length }}</span>
                <span class="board-section__chevron"><ChevronDown :size="16" aria-hidden="true" /></span>
              </button>
            </h3>
            <ul v-show="section.expanded" :id="boardListId + '-' + section.id" class="board-grid"
              :class="{ 'catalog--cards': catalogView === 'grid' }">
              <li v-for="board in section.boards" :key="board.id" class="catalog-slot">
                <GlassCard as="article" no-padding variant="surface" class="board-row"
                :class="{ 'is-current': board.id === activeBoardId, 'is-menu-open': board.id === menuBoardId }"
                :style="{ '--board-mark': board.markerColor || 'var(--color-accent)' }">
                <button type="button" class="board-row__open" :title="board.name"
                  :aria-label="`Открыть доску «${board.name}»`"
                  :aria-current="board.id === activeBoardId ? 'true' : undefined"
                  :aria-busy="openingBoardId === board.id || undefined"
                  :disabled="Boolean(openingBoardId)" @click="openBoard(board.id)">
                  <span class="board-row__icon" aria-hidden="true">
                    <component :is="boardIconComponent(board.icon)" :size="18"
                      :weight="boardIconWeight(board.id === activeBoardId)" />
                  </span>
                  <span class="board-row__copy">
                    <strong>{{ board.name }}</strong>
                    <span v-if="board.role !== 'owner' && board.ownerName">{{ board.ownerName }}</span>
                  </span>
                  <AppBadge size="sm" class="board-row__badge">{{ boardRoles[board.role] }}</AppBadge>
                </button>
                <AppButton type="button" variant="ghost" icon-only class="board-row__menu"
                  :aria-label="`Действия для доски «${board.name}»`" aria-haspopup="menu"
                  :aria-expanded="board.id === menuBoardId"
                  :aria-controls="board.id === menuBoardId ? boardMenuId : undefined"
                  @click="toggleBoardMenu(board.id, $event)">
                  <Ellipsis :size="18" aria-hidden="true" />
                </AppButton>
                </GlassCard>
              </li>
            </ul>
          </section>
        </div>

        <EmptyState v-else-if="sharedSummaries.length" class="block-empty" size="sm"
          title="Ничего не найдено" :icon="Search" />

        <EmptyState
          v-else
          class="block-empty"
          size="sm"
          title="Нет общих досок"
          description="Поделитесь доской или введите код."
          :icon="RadioTower"
        />
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        v-else
        title="Люди"
        :icon="Users"
        :aside="peopleAside"
        :span="12"
        enter="fade-up"
        :draggable="false"
        fluid
        style="--tile-h: 100%; --enter-delay: 55ms"
      >
        <div class="people-filters">
          <AppSegmentedControl v-model="peopleTab" :options="peopleOptions" size="sm" label="Люди" />
        </div>

        <div v-if="peopleTab === 'search'" class="search-bar">
          <AppFormField label="Поиск" for-id="friends-search">
            <AppInput
              id="friends-search"
              v-model="searchQuery"
              size="lg"
              type="search"
              placeholder="Имя, email или ID"
              maxlength="128"
              @keydown.enter.prevent="runSearch"
            />
          </AppFormField>
          <AppButton
            type="button"
            variant="secondary"
            :disabled="searchQuery.trim().length < 2 || searching"
            :loading="searching"
            @click="runSearch"
          >
            Найти
          </AppButton>
        </div>

        <div class="people-list" :class="{ 'catalog--cards': catalogView === 'grid' }" :aria-busy="loading || searching">
          <div
            v-if="loading || searching"
            class="people-skeleton"
            role="status"
            aria-busy="true"
            aria-label="Загрузка людей"
          >
            <div v-for="row in SKELETON_ROWS" :key="row" class="people-skeleton__row">
              <Skeleton variant="circle" size="sm" />
              <Skeleton variant="text" width="56%" />
            </div>
          </div>

          <template v-if="peopleTab === 'search'">
            <GlassCard v-for="user in searchResults" :key="user.id" as="article" no-padding variant="surface" class="person-row">
              <span class="person-avatar" aria-hidden="true">
                <img v-if="user.avatar" :src="user.avatar" alt="" />
                <span v-else>{{ initials(user.name) }}</span>
              </span>
              <div class="person-copy">
                <span>{{ user.name }}</span>
                <em class="person-id" :title="userCodeRaw(user)">{{ userCodeLabel(user) }}</em>
              </div>
              <AppButton type="button" variant="secondary" size="sm" @click="sendRequest(user.id)">
                Добавить
              </AppButton>
            </GlassCard>

            <EmptyState
              v-if="searched && !searchResults.length && !searching"
              class="block-empty"
              size="sm"
              title="Никого не нашли"
              description="Проверьте email или ID."
              :icon="Search"
            />
          </template>

          <template v-else-if="peopleTab === 'requests'">
            <GlassCard v-for="item in pending" :key="item.id" as="article" no-padding variant="surface" class="person-row">
              <span class="person-avatar" aria-hidden="true">
                <img v-if="item.user.avatar" :src="item.user.avatar" alt="" />
                <span v-else>{{ initials(item.user.name) }}</span>
              </span>
              <div class="person-copy">
                <span>{{ item.user.name }}</span>
                <em>
                  {{ item.direction === 'incoming' ? 'Входящий' : 'Исходящий' }}
                </em>
              </div>
              <div class="person-actions">
                <AppButton
                  v-if="item.direction === 'incoming'"
                  type="button"
                  variant="primary"
                  size="sm"
                  @click="accept(item.id)"
                >
                  Принять
                </AppButton>
                <AppButton type="button" variant="ghost" size="sm" @click="remove(item.id)">
                  {{ item.direction === 'incoming' ? 'Отклонить' : 'Отменить' }}
                </AppButton>
              </div>
            </GlassCard>

            <EmptyState
              v-if="!pending.length && !loading"
              class="block-empty"
              size="sm"
              title="Запросов нет"
              :icon="Inbox"
            >
              <template #action>
                <AppButton type="button" variant="secondary" size="sm" @click="goToPeopleSearch">
                  Найти людей
                </AppButton>
              </template>
            </EmptyState>
          </template>

          <template v-else>
            <GlassCard v-for="item in friends" :key="item.id" as="article" no-padding variant="surface" class="person-row">
              <span class="person-avatar" aria-hidden="true">
                <img v-if="item.user.avatar" :src="item.user.avatar" alt="" />
                <span v-else>{{ initials(item.user.name) }}</span>
              </span>
              <div class="person-copy">
                <span>{{ item.user.name }}</span>
                <em>Друг</em>
              </div>
              <div class="person-actions">
                <AppButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  :disabled="!canInviteToBoard || Boolean(invitingUserId)"
                  :loading="invitingUserId === item.user.id"
                  @click="invite(item.user.id)"
                >
                  Пригласить на доску
                </AppButton>
                <AppButton type="button" variant="ghost" size="sm" @click="remove(item.id)">
                  Удалить
                </AppButton>
              </div>
            </GlassCard>

            <EmptyState
              v-if="!friends.length && !loading"
              class="block-empty"
              size="sm"
              title="Нет друзей"
              :icon="Users"
            >
              <template #action>
                <AppButton type="button" variant="secondary" size="sm" @click="goToPeopleSearch">
                  Найти человека
                </AppButton>
              </template>
            </EmptyState>

            <p v-if="friends.length && !canInviteToBoard" class="people-hint">
              Откройте доступ к доске, чтобы пригласить друга.
            </p>
          </template>
        </div>
      </AnalyticsWidgetShell>
    </div>

    <AppModal
      v-if="joinOpen"
      title="Присоединиться"
      as-form
      editor
      size="sm"
      @close="joinOpen = false"
      @submit="submitJoin"
    >
      <AppFormField label="Код приглашения" for-id="share-join-code" :required="true">
        <AppInput
          id="share-join-code"
          v-model="joinCode"
          size="md"
          placeholder="A1B2C3D4E5"
          maxlength="40"
        />
      </AppFormField>
      <template #footer>
        <div class="modal-actions">
          <AppButton size="md" type="button" variant="secondary" @click="joinOpen = false">
            Отмена
          </AppButton>
          <AppButton size="md" type="submit" variant="primary" :disabled="!joinCode.trim()">
            Присоединиться
          </AppButton>
        </div>
      </template>
    </AppModal>

    <BoardAccessModal
      v-if="shareBoardId"
      :board-id="shareBoardId"
      :invite-code="shareCode"
      :role="shareBoardRole"
      @close="shareBoardId = ''"
      @updated="refreshBoards"
    />

    <Teleport to="body">
      <Transition name="board-menu-pop">
        <div
          v-if="menuBoard"
          :id="boardMenuId"
          ref="menuRef"
          class="board-tile-menu"
          :style="menuStyle"
          role="menu"
          :aria-label="menuBoard.name"
          @keydown="handleMenuKeydown"
        >
          <button type="button" class="board-tile-menu__item" role="menuitem" tabindex="-1" @click="openMenuBoard">
            <FolderOpen :size="14" />
            Открыть
          </button>
          <button
            v-if="menuBoard?.role === 'owner'"
            type="button"
            class="board-tile-menu__item"
            role="menuitem" tabindex="-1"
            @click="openShare(menuBoardId)"
          >
            <Share2 :size="14" />
            Управление доступом
          </button>
          <button type="button" class="board-tile-menu__item is-danger"
            role="menuitem" tabindex="-1" @click="leaveOrClose(menuBoardId)">
            <LogOut :size="14" aria-hidden="true" />
            {{ menuBoard.role === 'owner' ? 'Закрыть доступ' : 'Покинуть доску' }}
          </button>
        </div>
      </Transition>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { useFriends } from '~/composables/useFriends'
import { useSharedBoardSync } from '~/composables/useSharedBoardSync'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import Cloud from 'lucide-vue-next/dist/esm/icons/cloud.js'
import Ellipsis from 'lucide-vue-next/dist/esm/icons/ellipsis.js'
import FolderOpen from 'lucide-vue-next/dist/esm/icons/folder-open.js'
import Inbox from 'lucide-vue-next/dist/esm/icons/inbox.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import Link2 from 'lucide-vue-next/dist/esm/icons/link-2.js'
import LogOut from 'lucide-vue-next/dist/esm/icons/log-out.js'
import RadioTower from 'lucide-vue-next/dist/esm/icons/radio-tower.js'
import RefreshCw from 'lucide-vue-next/dist/esm/icons/refresh-cw.js'
import Search from 'lucide-vue-next/dist/esm/icons/search.js'
import Share2 from 'lucide-vue-next/dist/esm/icons/share-2.js'
import Users from 'lucide-vue-next/dist/esm/icons/users.js'

const branchesStore = useBranchesStore()
const uiStore = useUIStore()
const friendsApi = useFriends()
const sharedSync = useSharedBoardSync()
const router = useRouter()
const { confirm } = useConfirm()
const { warning, error: notifyError } = useNotification()

const catalogTab = ref<'boards' | 'people'>('boards')
const catalogView = ref<'grid' | 'list'>('grid')
const catalogOptions = [{ label: 'Доски', value: 'boards' }, { label: 'Люди', value: 'people' }]
const viewOptions = [{ label: 'Карточки', value: 'grid' }, { label: 'Список', value: 'list' }]
watch([catalogTab, catalogView], () => closeBoardMenu())

const peopleTab = ref<'friends' | 'requests' | 'search'>('friends')
const SKELETON_ROWS = 3
const searchQuery = ref('')
const searched = ref(false)
const boardsLoading = ref(false)
const boardQuery = ref('')
const boardListId = useId()
const boardMenuId = useId()
const joinOpen = ref(false)
const joinCode = ref('')
const openingBoardId = ref('')
const invitingUserId = ref('')
const menuBoardId = ref('')
const menuAnchor = ref<HTMLElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const menuStyle = ref<Record<string, string>>({})
const shareBoardId = ref('')
const shareCode = ref('')
const shareBoardRole = ref<'owner' | undefined>()

const peopleOptions = [
  { label: 'Друзья', value: 'friends' },
  { label: 'Запросы', value: 'requests' },
  { label: 'Поиск', value: 'search' },
]

const canUse = computed(
  () => friendsApi.canUseFriends() || sharedSync.canUseSharedBoards()
)
const friends = friendsApi.friends
const pending = friendsApi.pending
const searchResults = friendsApi.searchResults
const loading = friendsApi.loading
const searching = friendsApi.searching
const sharedSummaries = sharedSync.sharedSummaries
const activeBoardId = computed(() => branchesStore.activeBoardId)
const boardSectionsOpen = reactive({ mine: true, friends: true })

const boardRoles = {
  owner: 'Владелец', editor: 'Редактор', viewer: 'Просмотр', copy: 'Копия',
} as const
const filteredBoards = computed(() => {
  const query = boardQuery.value.trim().toLocaleLowerCase('ru')
  if (!query) return sharedSummaries.value
  return sharedSummaries.value.filter(board =>
    [board.name, board.ownerName].some(name => name?.toLocaleLowerCase('ru').includes(query))
  )
})
const visibleBoardCount = computed(() => filteredBoards.value.length)
const boardSections = computed(() => [
  { id: 'mine', label: 'Мои доски', boards: filteredBoards.value.filter(board => board.role === 'owner'),
    expanded: Boolean(boardQuery.value.trim()) || boardSectionsOpen.mine },
  { id: 'friends', label: 'Поделились со мной', boards: filteredBoards.value.filter(board => board.role !== 'owner'),
    expanded: Boolean(boardQuery.value.trim()) || boardSectionsOpen.friends },
])
watch(boardQuery, () => closeBoardMenu())

const menuBoard = computed(
  () => sharedSummaries.value.find((board) => board.id === menuBoardId.value) || null
)
const canInviteToBoard = computed(() =>
  branchesStore.boards.some((board) => board.shared && board.role === 'owner')
)

const peopleAside = computed(() => {
  if (peopleTab.value === 'requests') return String(pending.value.length)
  if (peopleTab.value === 'search') {
    return searching.value ? '…' : String(searchResults.value.length || '0')
  }
  return String(friends.value.length)
})

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function userCodeRaw(user: { id: string; code?: string }) {
  const code = String(user.code || '').trim()
  if (/^\d{6,12}$/.test(code)) return code
  const id = String(user.id || '').trim()
  if (/^\d{6,12}$/.test(id)) return id
  return ''
}

function userCodeLabel(user: { id: string; code?: string }) {
  const raw = userCodeRaw(user)
  return raw ? raw.replace(/(\d{4})(?=\d)/g, '$1 ').trim() : '—'
}

function openAuth() {
  void router.push('/auth')
}

function goToPeopleSearch() {
  peopleTab.value = 'search'
}

async function refreshBoards() {
  boardsLoading.value = true
  try {
    await sharedSync.refreshSharedSummaries()
  } finally {
    boardsLoading.value = false
  }
}

async function openBoard(boardId: string) {
  if (openingBoardId.value) return
  openingBoardId.value = boardId
  closeBoardMenu()
  try {
    const ok = await sharedSync.openSharedBoard(boardId)
    if (!ok) return
    uiStore.setActiveNav('board')
  } finally {
    openingBoardId.value = ''
  }
}

function openMenuBoard() {
  const board = menuBoard.value
  if (!board) return
  void openBoard(board.id)
}

function updateMenuPosition() {
  const anchor = menuAnchor.value
  const menu = menuRef.value
  if (!anchor?.isConnected || !menu || !menuBoardId.value) return
  const rect = anchor.getBoundingClientRect()
  const { offsetWidth: width, offsetHeight: height } = menu
  const margin = 12
  const gap = 6
  if (rect.bottom < 0 || rect.top > window.innerHeight) {
    closeBoardMenu()
    return
  }
  const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin))
  const preferredTop = rect.bottom + gap + height <= window.innerHeight - margin
    ? rect.bottom + gap : rect.top - height - gap
  const top = Math.max(margin, Math.min(preferredTop, window.innerHeight - height - margin))
  menuStyle.value = { left: `${left}px`, top: `${top}px`, zIndex: 'calc(var(--z-modal) - 1)' }
}

function menuItems() {
  return Array.from(menuRef.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
}

function closeBoardMenu(restoreFocus = false) {
  const anchor = menuAnchor.value
  menuBoardId.value = ''
  menuAnchor.value = null
  if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true })
}

function toggleBoardSection(sectionId: string) {
  if (sectionId === 'mine') boardSectionsOpen.mine = !boardSectionsOpen.mine
  if (sectionId === 'friends') boardSectionsOpen.friends = !boardSectionsOpen.friends
}

function toggleBoardMenu(boardId: string, event: MouseEvent) {
  const target = event.currentTarget as HTMLElement | null
  if (menuBoardId.value === boardId) {
    closeBoardMenu()
    return
  }
  menuBoardId.value = boardId
  menuAnchor.value = target
  nextTick(() => {
    updateMenuPosition()
    menuItems()[0]?.focus({ preventScroll: true })
  })
}

function handleMenuPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (menuRef.value?.contains(target)) return
  if (menuAnchor.value?.contains(target)) return
  closeBoardMenu()
}

function handleMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' || event.key === 'Tab') {
    if (event.key === 'Escape') event.preventDefault()
    closeBoardMenu(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const items = menuItems()
  if (!items.length) return
  event.preventDefault()
  const index = items.findIndex(item => item === document.activeElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[next]?.focus({ preventScroll: true })
}

async function openShare(boardId: string) {
  const board = sharedSummaries.value.find((item) => item.id === boardId)
  closeBoardMenu()
  if (!board || board.role !== 'owner') {
    notifyError('Код доступа видит только владелец доски')
    return
  }
  if (!board.inviteCode) {
    const shared = await sharedSync.shareBoard(boardId, { silent: true })
    shareCode.value = shared?.inviteCode || ''
  } else {
    shareCode.value = board.inviteCode
  }
  shareBoardId.value = boardId
  shareBoardRole.value = 'owner'
}

async function leaveOrClose(boardId: string) {
  const board = sharedSummaries.value.find((item) => item.id === boardId)
  if (!board) return
  closeBoardMenu(true)
  if (board.role === 'owner') {
    const ok = await confirm(`Закрыть доступ к доске «${board.name}»?`, { confirmLabel: 'Закрыть доступ' })
    if (!ok) return
    const stopped = await sharedSync.stopSharing(boardId)
    if (stopped) await refreshBoards()
    return
  }
  const ok = await confirm(`Покинуть доску «${board.name}»?`, { confirmLabel: 'Покинуть' })
  if (!ok) return
  const stopped = await sharedSync.stopSharing(boardId)
  if (!stopped) return
  await refreshBoards()
}

function openJoin() {
  joinCode.value = ''
  joinOpen.value = true
}

async function submitJoin() {
  const code = joinCode.value.trim()
  if (!code) return
  const board = await sharedSync.joinBoard(code)
  if (!board) return
  joinOpen.value = false
  joinCode.value = ''
  await refreshBoards()
  uiStore.setActiveNav('board')
}

async function runSearch() {
  searched.value = true
  await friendsApi.search(searchQuery.value)
}

async function sendRequest(userId: string) {
  await friendsApi.sendRequest(userId)
}

async function accept(id: string) {
  await friendsApi.accept(id)
}

async function remove(id: string) {
  await friendsApi.remove(id)
}

function getOwnedInviteBoard() {
  const active =
    branchesStore.getActiveBoard?.() ||
    branchesStore.boards.find((board) => board.id === branchesStore.activeBoardId)
  
  if (active?.shared && active.role === 'owner') return active
  return (
    branchesStore.boards.find((board) => board.shared && board.role === 'owner') || null
  )
}

async function invite(userId: string) {
  if (invitingUserId.value) return
  const board = getOwnedInviteBoard()
  if (!board) {
    warning('Сначала откройте доступ к доске')
    return
  }
  invitingUserId.value = userId
  try {
    const ok = await friendsApi.inviteToBoard(board.id, userId)
    if (ok) await refreshBoards()
  } finally {
    invitingUserId.value = ''
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleMenuPointerDown)
  window.addEventListener('resize', updateMenuPosition)
  window.addEventListener('scroll', updateMenuPosition, true)
  if (friendsApi.canUseFriends()) void friendsApi.refresh()
  if (sharedSync.canUseSharedBoards()) {
    sharedSync.start()
    void refreshBoards()
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleMenuPointerDown)
  window.removeEventListener('resize', updateMenuPosition)
  window.removeEventListener('scroll', updateMenuPosition, true)
})
</script>

<style scoped lang="scss">
.share {
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: visible;
}

.share-grid {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-flow: dense;
  grid-auto-rows: minmax(0, auto);
  gap: var(--panel-gap);
  width: 100%;
  min-height: 0;
  align-items: start;
  align-content: start;

  &--locked {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: 1fr;
  }
}

@media (max-width: 1100px) {
  .share-grid:not(.share-grid--locked) {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-3);
  }
}

@media (max-width: 767px) {
  .share-grid:not(.share-grid--locked) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.share-shell,
.share-grid :deep(.widget-shell.is-fluid) {
  height: auto;
  min-height: 0;
}

.locked {
  display: grid;
  gap: var(--space-4);
  padding: clamp(var(--space-2), 3vw, var(--space-5));
}

.locked-perks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: var(--space-2);
}

.locked-perks .locked-card {
  display: grid;
  min-block-size: 9.5rem;
  justify-items: center;
  align-content: center;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  text-align: center;

  h3 {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  p {
    @include meta-text;
    margin: 0;
  }
}

.locked-card__icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-10);
  block-size: var(--space-10);
  border-radius: var(--radius-full);
  background-color: color-mix(in srgb, var(--color-accent) 9%, transparent);
}

.widget-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  justify-content: flex-end;
}

.board-sections {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.board-section {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.board-section__toggle {
  @include collapse-toggle;

  &[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }
}

.board-section__title {
  margin: 0;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.04em;
  line-height: var(--leading-tight);
  text-transform: uppercase;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-section__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--space-6);
  height: var(--space-6);
  padding-inline: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.board-section__chevron {
  @include collapse-toggle-icon;
  margin-inline-start: auto;

  svg {
    transition: transform var(--transition-standard);
  }
}

.board-section__heading { margin: 0; }

.catalog-switches {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 12rem) minmax(0, 12rem) minmax(0, 24rem);
  align-items: center;
  gap: var(--space-2);

  @include mobile {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.catalog-search {
  justify-self: end;

  @include mobile {
    grid-column: 1 / -1;
  }
}

.people-filters { inline-size: min(100%, 24rem); }

.board-grid {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.board-row {
  position: relative;
  display: flex;
  min-block-size: 100%;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1);
  min-width: 0;
  border: var(--ui-border);
  border-radius: var(--radius-md);
  transition: background-color var(--transition-standard), border-color var(--transition-standard);

  &:hover,
  &:focus-within,
  &.is-menu-open {
    background-color: color-mix(in srgb, var(--color-text-primary) 7%, transparent);
  }

  &.is-current {
    border-color: color-mix(in srgb, var(--board-mark) 55%, var(--ui-border-color));
  }
}

.board-row__open {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  min-block-size: var(--touch-target);
  gap: var(--space-2);
  padding: var(--space-1);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: start;
  color: var(--color-text-primary);
  cursor: pointer;

  &:disabled { cursor: wait; }
  &:focus-visible { @include focus-ring; }
}

.catalog-slot { min-inline-size: 0; }

.board-grid.catalog--cards,
.people-list.catalog--cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr));
  gap: var(--space-2);
}

.catalog--cards .board-row {
  min-block-size: 9.5rem;
  padding: 0;

  .board-row__open {
    align-self: stretch;
    flex-direction: column;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-8) var(--space-2) var(--space-3);
    text-align: center;
  }

  .board-row__icon {
    flex: none;
    inline-size: var(--space-11);
    block-size: var(--space-11);
    border-radius: var(--radius-full);
  }

  .board-row__copy {
    flex: 0 1 auto;
    max-inline-size: 100%;
  }

  .board-row__menu {
    position: absolute;
    inset-block-start: var(--space-1);
    inset-inline-end: var(--space-1);
  }
}

.board-row__icon {
  display: grid;
  flex: 0 0 var(--space-8);
  block-size: var(--space-8);
  place-items: center;
  border-radius: var(--radius-xs);
  color: var(--board-mark);
  background-color: color-mix(in srgb, var(--board-mark) 13%, transparent);
}

.board-row__copy {
  display: grid;
  flex: 1;
  min-inline-size: 0;

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  span {
    @include text-ellipsis;
    @include meta-text;
  }
}

.board-row__badge { flex: 0 0 auto; }

.board-row__menu {
  flex: 0 0 auto;
  &[aria-expanded='true'] {
    background-color: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }
}

@include mobile {
  .board-row__open { flex-wrap: wrap; }
  .board-row__copy { min-inline-size: min(var(--space-16), 100%); }
}

.search-bar {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  margin-block: var(--space-1) var(--space-2);
}

.people-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin-top: var(--space-3);
}

.people-list .person-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2) var(--space-3);
  min-width: 0;
  min-height: var(--space-12);
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 28%, var(--ui-border-color));
    background-color: color-mix(in srgb, var(--color-accent) 7%, transparent);
  }
}

.people-list.catalog--cards .person-row {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-4) var(--space-2) var(--space-2);
  text-align: center;

  .person-avatar {
    flex: 0 0 var(--space-11);
    inline-size: var(--space-11);
    block-size: var(--space-11);
    border-radius: var(--radius-full);
  }

  .person-copy { inline-size: 100%; }
  .person-actions {
    justify-content: center;
    margin-block-start: auto;
  }
}

.catalog--cards > .block-empty,
.catalog--cards > .people-hint,
.catalog--cards > .people-skeleton { grid-column: 1 / -1; }

.person-avatar {
  display: inline-flex;
  grid-row: 1 / span 2;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  overflow: hidden;
  border-radius: max(0px, calc(var(--radius-md) - var(--space-2)));
  background: var(--color-surface-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    outline: 1px solid color-mix(in srgb, var(--color-text-primary) 12%, transparent);
    outline-offset: -1px;
  }
}

.person-copy {
  display: grid;
   gap: var(--space-1);
  min-width: 0;

  span {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  em {
    @include meta-text;
    @include text-ellipsis;
    font-style: normal;
  }
}

.person-id {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  color: var(--dim);
}

.person-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  grid-column: 2;
  justify-content: flex-start;
  min-width: 0;
}

.people-hint {
  @include meta-text;
  margin: var(--space-2) 0 0;
}

.block-empty {
  border-style: dashed;
  box-shadow: none;
}

.boards-skeleton,
.people-skeleton {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  animation: list-skeleton-fade var(--duration-normal) var(--ease-standard) both;
}

.people-skeleton {
  margin-top: var(--space-3);
}

.boards-skeleton__row {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
}

.people-skeleton__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
  min-height: var(--space-12);
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
}

@keyframes list-skeleton-fade {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .boards-skeleton,
  .people-skeleton {
    animation: none;
  }

  .boards-skeleton :deep(.skeleton),
  .people-skeleton :deep(.skeleton) {
    animation: none;
  }
}

.board-share {
  display: grid;
  gap: var(--space-4);
}

.board-share__text {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.board-share__code {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);

  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--color-surface-2);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
    font-size: var(--text-sm);
  }
}

.board-tile-menu {
  @include board-menu-surface;
  position: fixed;
  display: grid;
  inline-size: min(15rem, calc(100dvw - var(--space-6)));
  max-block-size: calc(100dvh - var(--space-6));
}

.board-tile-menu__item {
  @include board-menu-action;

  &.is-danger { color: var(--color-error); }
  &:focus-visible { @include focus-ring; }
}

.board-menu-pop-enter-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.board-menu-pop-leave-active {
  transition:
    opacity 150ms var(--ease-standard),
    transform 150ms var(--ease-standard);
}

.board-menu-pop-enter-from,
.board-menu-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .board-menu-pop-enter-active,
  .board-menu-pop-leave-active { transition: none; }
}

@include mobile {
  .share-grid :deep(.widget-shell.span-8),
  .share-grid :deep(.widget-shell.span-4),
  .share-grid :deep(.widget-shell.span-12) {
    grid-column: 1 / -1;
  }

  .widget-actions {
    width: 100%;
  }
}
</style>
