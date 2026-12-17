<template>
  <section class="share" aria-label="Общий доступ" data-tour="friends-page">
    <div v-if="!canUse" class="share-grid share-grid--locked">
      <AnalyticsWidgetShell
        title="Общий доступ"
        subtitle="Облачный аккаунт открывает доски друзей и совместное редактирование"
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
            title="Нужен вход"
            description="Войдите, чтобы видеть доступные доски, искать людей и работать вместе."
            :icon="RadioTower"
          >
            <template #action>
              <AppButton type="button" variant="primary" @click="openAuth">Войти</AppButton>
            </template>
          </EmptyState>

          <ul class="locked-perks" aria-label="Что откроется после входа">
            <li>
              <LayoutGrid :size="16" aria-hidden="true" />
              <div>
                <strong>Общие доски</strong>
                <span>Создавайте пространства и зовите друзей с доски</span>
              </div>
            </li>
            <li>
              <Users :size="16" aria-hidden="true" />
              <div>
                <strong>Поиск людей</strong>
                <span>Находите по имени, email или короткому числовому ID</span>
              </div>
            </li>
            <li>
              <Cloud :size="16" aria-hidden="true" />
              <div>
                <strong>Облако</strong>
                <span>Рабочее пространство синхронизируется между устройствами</span>
              </div>
            </li>
          </ul>
        </div>
      </AnalyticsWidgetShell>
    </div>

    <div v-else class="share-grid page-enter-stack">
      <AnalyticsWidgetShell
        title="Ваши доски"
        subtitle="Мои и те, которыми поделились друзья"
        :icon="LayoutGrid"
        :aside="String(sharedSummaries.length)"
        :span="8"
        enter="fade-up"
        :draggable="false"
        fluid
        style="--tile-h: 100%; --enter-delay: 0ms"
      >
        <template #aside>
          <div class="widget-actions">
            <AppButton type="button" variant="secondary" size="sm" @click="openJoin">
              <Link2 :size="14" />
              По коду
            </AppButton>
            <AppButton
              type="button"
              variant="ghost"
              size="sm"
              :loading="boardsLoading"
              aria-label="Обновить список досок"
              @click="refreshBoards"
            >
              Обновить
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

        <div v-else-if="sharedSummaries.length" class="board-sections">
          <template v-for="section in boardSections" :key="section.id">
            <section v-if="section.boards.length" class="board-section">
              <button
                type="button"
                class="board-section__toggle"
                :aria-expanded="section.expanded"
                @click="toggleBoardSection(section.id)"
              >
                <span class="board-section__title">{{ section.label }}</span>
                <span class="board-section__count">{{ section.boards.length }}</span>
                <span class="board-section__chevron">
                  <ChevronDown :size="16" aria-hidden="true" />
                </span>
              </button>
              <div v-show="section.expanded" class="board-grid">
              <button
                v-for="board in section.boards"
                :key="board.id"
                type="button"
                class="board-tile"
                :class="{
                  active: board.id === activeBoardId,
                  'is-menu-open': board.id === menuBoardId,
                }"
                :style="{ '--board-mark': board.markerColor || 'var(--color-accent)' }"
                :aria-label="`${board.name}: действия`"
                :aria-haspopup="true"
                :aria-expanded="board.id === menuBoardId"
                @click="toggleBoardMenu(board.id, $event)"
              >
                <span class="board-tile__glow" aria-hidden="true" />
                <span class="board-tile__head">
                  <span class="board-tile__icon" aria-hidden="true">
                    <component
                      :is="boardIconComponent(board.icon)"
                      :size="22"
                      :weight="boardIconWeight(board.id === activeBoardId)"
                    />
                  </span>
                  <span class="board-tile__copy">
                    <strong>{{ board.name }}</strong>
                    <em>
                      {{
                        board.role === 'owner'
                          ? 'Ваша'
                          : board.ownerName
                            ? `От ${board.ownerName}`
                            : 'Доска друга'
                      }}
                    </em>
                  </span>
                </span>
                <span class="board-tile__signal" aria-hidden="true">
                  <RadioTower :size="12" />
                </span>
                <span class="board-tile__badge">
                  {{ board.role === 'owner' ? 'владелец' : 'участник' }}
                </span>
              </button>
              </div>
            </section>
          </template>
        </div>

        <EmptyState
          v-else
          class="block-empty"
          size="sm"
          title="Пока нет общих досок"
          description="Пригласите друга из списка людей — он сразу появится здесь, без кода."
          :icon="RadioTower"
        >
          <template #action>
            <AppButton type="button" variant="secondary" size="sm" @click="openJoin">
              По коду
            </AppButton>
          </template>
        </EmptyState>
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Люди"
        subtitle="Друзья, запросы и поиск"
        :icon="Users"
        :aside="peopleAside"
        :span="4"
        enter="slide-left"
        :draggable="false"
        fluid
        style="--tile-h: 100%; --enter-delay: 55ms"
      >
        <AppSegmentedControl
          v-model="peopleTab"
          :options="peopleOptions"
          size="sm"
          aria-label="Люди"
        />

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

        <div class="people-list" :aria-busy="loading || searching">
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
            <div v-for="user in searchResults" :key="user.id" class="person-row">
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
            </div>

            <EmptyState
              v-if="searched && !searchResults.length && !searching"
              class="block-empty"
              size="sm"
              title="Никого не нашли"
              description="Для email и числового ID нужен точный текст."
              :icon="Search"
            />
            <EmptyState
              v-else-if="!searched && !searching && !loading"
              class="block-empty"
              size="sm"
              title="Найдите человека"
              description="Имя, точный email или числовой ID из профиля."
              :icon="Search"
            />
          </template>

          <template v-else-if="peopleTab === 'requests'">
            <div v-for="item in pending" :key="item.id" class="person-row">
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
            </div>

            <EmptyState
              v-if="!pending.length && !loading"
              class="block-empty"
              size="sm"
              title="Запросов нет"
              description="Входящие и исходящие приглашения окажутся здесь."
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
            <div v-for="item in friends" :key="item.id" class="person-row">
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
            </div>

            <EmptyState
              v-if="!friends.length && !loading"
              class="block-empty"
              size="sm"
              title="Пока нет друзей"
              description="Найдите человека по имени, email или ID и отправьте запрос."
              :icon="Users"
            >
              <template #action>
                <AppButton type="button" variant="secondary" size="sm" @click="goToPeopleSearch">
                  Найти человека
                </AppButton>
              </template>
            </EmptyState>

            <p v-if="friends.length" class="people-hint">
              Приглашение добавит друга на вашу открытую общую доску. Сначала нажмите
              «Поделиться» на нужной доске.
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
          size="lg"
          placeholder="Например A1B2C3D4E5"
          maxlength="40"
        />
      </AppFormField>
      <template #footer>
        <div class="modal-actions">
          <AppButton size="lg" type="button" variant="secondary" @click="joinOpen = false">
            Отмена
          </AppButton>
          <AppButton size="lg" type="submit" variant="primary" :disabled="!joinCode.trim()">
            Войти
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
          ref="menuRef"
          class="board-tile-menu"
          :style="menuStyle"
          role="menu"
          :aria-label="menuBoard?.name || 'Доска'"
        >
          <button type="button" class="board-tile-menu__item" role="menuitem" @click="openMenuBoard">
            <FolderOpen :size="14" />
            Открыть
          </button>
          <button
            v-if="menuBoard?.role === 'owner'"
            type="button"
            class="board-tile-menu__item"
            role="menuitem"
            @click="openShare(menuBoardId)"
          >
            <Share2 :size="14" />
            Управление доступом
          </button>
          <button
            v-if="menuBoard?.role === 'owner'"
            type="button"
            class="board-tile-menu__item is-danger"
            role="menuitem"
            @click="leaveOrClose(menuBoardId)"
          >
            <LogOut :size="14" />
            Закрыть доступ
          </button>
          <button
            v-else
            type="button"
            class="board-tile-menu__item is-danger"
            role="menuitem"
            @click="leaveOrClose(menuBoardId)"
          >
            <LogOut :size="14" />
            Покинуть доску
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
import FolderOpen from 'lucide-vue-next/dist/esm/icons/folder-open.js'
import Inbox from 'lucide-vue-next/dist/esm/icons/inbox.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import Link2 from 'lucide-vue-next/dist/esm/icons/link-2.js'
import LogOut from 'lucide-vue-next/dist/esm/icons/log-out.js'
import RadioTower from 'lucide-vue-next/dist/esm/icons/radio-tower.js'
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

const peopleTab = ref<'friends' | 'requests' | 'search'>('friends')
const SKELETON_ROWS = 3
const searchQuery = ref('')
const searched = ref(false)
const boardsLoading = ref(false)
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

const myBoards = computed(() =>
  sharedSummaries.value.filter((board) => board.role === 'owner')
)
const friendBoards = computed(() =>
  sharedSummaries.value.filter((board) => board.role !== 'owner')
)
const boardSections = computed(() => [
  { id: 'mine', label: 'Мои доски', boards: myBoards.value, expanded: boardSectionsOpen.mine },
  {
    id: 'friends',
    label: 'Открытые доски',
    boards: friendBoards.value,
    expanded: boardSectionsOpen.friends,
  },
])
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
  if (!anchor || !menuBoardId.value) return
  const rect = anchor.getBoundingClientRect()
  const width = 200
  const estimatedHeight = 148
  const gap = 6
  const maxLeft = window.innerWidth - width - 12
  const spaceRight = window.innerWidth - rect.right - 12
  const spaceLeft = rect.left - 12

  let left
  let top = rect.top
  if (spaceRight >= width) {
    left = rect.right + gap
  } else if (spaceLeft >= width) {
    left = rect.left - width - gap
  } else {
    left = Math.min(Math.max(12, rect.left), Math.max(12, maxLeft))
    top = rect.bottom + gap
    if (top + estimatedHeight > window.innerHeight - 12) {
      top = Math.max(12, rect.top - estimatedHeight - gap)
    }
  }
  if (top + estimatedHeight > window.innerHeight - 12) {
    top = Math.max(12, window.innerHeight - estimatedHeight - 12)
  }

  menuStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    zIndex: 'calc(var(--z-modal) - 1)',
  }
}

function closeBoardMenu() {
  menuBoardId.value = ''
  menuAnchor.value = null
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
  nextTick(updateMenuPosition)
}

function handleMenuPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (menuRef.value?.contains(target)) return
  if (menuAnchor.value?.contains(target)) return
  closeBoardMenu()
}

function handleMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') closeBoardMenu()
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
  if (board.role === 'owner') {
    const ok = await confirm(`Закрыть доступ к доске «${board.name}»?`, { confirmLabel: 'Закрыть доступ' })
    if (!ok) return
    closeBoardMenu()
    const stopped = await sharedSync.stopSharing(boardId)
    if (stopped) await refreshBoards()
    return
  }
  const ok = await confirm(`Покинуть доску «${board.name}»?`, { confirmLabel: 'Покинуть' })
  if (!ok) return
  closeBoardMenu()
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
    warning('Сначала откройте доступ к доске через «Поделиться», потом приглашайте')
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
  document.addEventListener('keydown', handleMenuKeydown)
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
  document.removeEventListener('keydown', handleMenuKeydown)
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
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.15fr);
  gap: var(--space-6);
  align-items: center;
  box-sizing: border-box;
  flex: 1;
  width: 100%;
  min-height: 100%;
  padding: var(--space-6);
}

.locked-perks {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: var(--space-3);
    align-items: start;
    min-width: 0;
    padding: var(--space-4);
    border: var(--ui-border);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--color-surface-2) 88%, transparent);
  }

  svg {
    box-sizing: content-box;
    width: 16px;
    height: 16px;
    margin-top: 0;
    color: var(--color-text-primary);
  }

  div {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
    text-align: left;
  }

  strong {
    display: block;
    margin: 0;
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    display: block;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);
    overflow-wrap: break-word;
  }
}

@media (max-width: 900px) {
  .locked {
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
  }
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

.board-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.board-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
  min-width: 0;
  min-height: 124px;
  margin: 0;
  padding: var(--space-4);
  padding-right: calc(var(--space-4) + var(--space-5));
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-2);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--transition-standard);

  &:hover,
  &:focus-visible {
    border-color: color-mix(in srgb, var(--board-mark, var(--color-accent)) 45%, transparent);
    background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 8%, var(--color-surface-2));
  }

  &:active {
    transform: scale(0.985);
  }

  &.active,
  &.is-menu-open {
    border-color: color-mix(in srgb, var(--board-mark, var(--color-accent)) 55%, transparent);
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--board-mark, var(--color-accent)) 35%, transparent);
  }
}

.board-tile__glow {
  position: absolute;
  inset: auto -20% -40% auto;
  width: 120px;
  height: 120px;
  border-radius: var(--radius-full);
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--board-mark, var(--color-accent)) 28%, transparent),
    transparent 70%
  );
  pointer-events: none;
}

.board-tile__icon {
  position: relative;
  z-index: 1;
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  border-radius: max(0px, calc(var(--radius-lg) - var(--space-4)));
  background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 16%, transparent);
  color: var(--board-mark, var(--color-accent));
}

.board-tile__signal {
  position: absolute;
  top: var(--space-4);
  right: var(--space-4);
  z-index: 1;
  display: inline-flex;
  color: color-mix(in srgb, var(--board-mark, var(--color-accent)) 75%, var(--color-text-muted));
}

.board-tile__copy {
  position: relative;
  z-index: 1;
  display: grid;
  flex: 1 1 auto;
  gap: var(--space-1);
  align-content: start;
  min-width: 0;

  strong {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  em {
    @include meta-text;
    @include text-ellipsis;
    font-style: normal;
  }
}

.board-tile__head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.board-tile__badge {
  @include meta-text;
  position: relative;
  z-index: 1;
  align-self: flex-start;
  margin-top: auto;
  padding: 0 var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 12%, transparent);
  color: var(--color-text-secondary);
  font-weight: var(--weight-medium);
  text-transform: lowercase;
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

.person-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2) var(--space-3);
  min-width: 0;
  min-height: var(--space-12);
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 28%, var(--ui-border-color));
    background: color-mix(in srgb, var(--color-accent) 4%, var(--color-surface-2));
  }
}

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
  @include surface-panel;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  display: grid;
   gap: var(--space-1);
  padding: var(--space-1);
  box-shadow: var(--shadow-md);
}

.board-tile-menu__item {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--space-10);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  text-align: left;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }

  &:active {
    background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  }

  &.is-danger {
    color: var(--color-error);
  }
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
