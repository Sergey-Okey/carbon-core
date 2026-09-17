<template>
  <section class="share" aria-label="Общий доступ" data-tour="friends-page">
    <div v-if="!canUse" class="share-grid">
      <AnalyticsWidgetShell
        title="Общий доступ"
        subtitle="Облачный аккаунт открывает доски друзей и совместное редактирование"
        :icon="RadioTower"
        :span="12"
        enter="fade-up"
        :draggable="false"
        fluid
        style="--tile-h: auto"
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
        </div>
      </AnalyticsWidgetShell>
    </div>

    <div v-else class="share-grid page-enter-stack">
      <AnalyticsWidgetShell
        title="Доски"
        subtitle="Ваши общие и те, которыми поделились друзья"
        :icon="LayoutGrid"
        :aside="String(sharedSummaries.length)"
        :span="8"
        enter="fade-up"
        :draggable="false"
        fluid
        style="--tile-h: auto; --enter-delay: 0ms"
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

        <div v-if="sharedSummaries.length" class="board-grid">
          <button
            v-for="board in sharedSummaries"
            :key="board.id"
            type="button"
            class="board-tile"
            :class="{ active: board.id === activeBoardId }"
            :style="{ '--board-mark': board.markerColor || 'var(--color-accent)' }"
            @click="openBoard(board.id)"
          >
            <span class="board-tile__glow" aria-hidden="true" />
            <span class="board-tile__icon" aria-hidden="true">
              <component
                :is="boardIconComponent(board.icon)"
                :size="22"
                :weight="boardIconWeight(board.id === activeBoardId)"
              />
            </span>
            <span class="board-tile__signal" aria-hidden="true">
              <Wifi :size="12" />
            </span>
            <span class="board-tile__copy">
              <strong>{{ board.name }}</strong>
              <em>
                {{
                  board.role === 'owner'
                    ? 'Ваша · в эфире'
                    : board.ownerName
                      ? `От ${board.ownerName}`
                      : 'Доступ открыт'
                }}
              </em>
            </span>
            <span class="board-tile__badge">
              {{ board.role === 'owner' ? 'владелец' : 'участник' }}
            </span>
          </button>
        </div>

        <EmptyState
          v-else-if="!boardsLoading"
          class="block-empty"
          size="sm"
          title="Пока нет общих досок"
          description="Друг может выдать доступ с доски или прислать код приглашения."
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
        style="--tile-h: auto; --enter-delay: 55ms"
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
              v-else-if="!searched && !searching"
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
              description="Приглашения появятся здесь."
              :icon="Inbox"
            />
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
                  :disabled="!activeSharedBoardId"
                  @click="invite(item.user.id)"
                >
                  На доску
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
              description="Найдите человека во вкладке «Поиск»."
              :icon="Users"
            />

            <p v-if="friends.length && !activeSharedBoardId" class="people-hint">
              Откройте доску → иконка → «Поделиться», затем зовите друга сюда.
            </p>
          </template>
        </div>
      </AnalyticsWidgetShell>
    </div>

    <AppModal
      v-if="joinOpen"
      title="Присоединиться"
      as-form
      size="sm"
      @close="joinOpen = false"
      @submit="submitJoin"
    >
      <AppFormField label="Код приглашения" for-id="share-join-code">
        <AppInput
          id="share-join-code"
          v-model="joinCode"
          placeholder="Например A1B2C3D4E5"
          maxlength="40"
        />
      </AppFormField>
      <template #footer>
        <div class="modal-foot">
          <AppButton type="button" variant="secondary" @click="joinOpen = false">
            Отмена
          </AppButton>
          <AppButton type="submit" variant="primary" :disabled="!joinCode.trim()">
            Войти
          </AppButton>
        </div>
      </template>
    </AppModal>
  </section>
</template>

<script setup lang="ts">
import {
  Inbox,
  LayoutGrid,
  Link2,
  RadioTower,
  Search,
  Users,
  Wifi,
} from 'lucide-vue-next'
import { useFriends } from '~/composables/useFriends'
import { useSharedBoardSync } from '~/composables/useSharedBoardSync'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'

const branchesStore = useBranchesStore()
const uiStore = useUIStore()
const friendsApi = useFriends()
const sharedSync = useSharedBoardSync()
const router = useRouter()

const peopleTab = ref<'friends' | 'requests' | 'search'>('friends')
const searchQuery = ref('')
const searched = ref(false)
const boardsLoading = ref(false)
const joinOpen = ref(false)
const joinCode = ref('')
const openingBoardId = ref('')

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

const activeSharedBoardId = computed(() => {
  const board =
    branchesStore.getActiveBoard?.() ||
    branchesStore.boards.find((b) => b.id === branchesStore.activeBoardId)
  return board?.shared ? board.id : ''
})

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
  try {
    const ok = await sharedSync.openSharedBoard(boardId)
    if (!ok) return
    uiStore.setActiveNav('board')
  } finally {
    openingBoardId.value = ''
  }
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

async function invite(userId: string) {
  if (!activeSharedBoardId.value) return
  await friendsApi.inviteToBoard(activeSharedBoardId.value, userId)
}

onMounted(() => {
  if (friendsApi.canUseFriends()) void friendsApi.refresh()
  if (sharedSync.canUseSharedBoards()) void refreshBoards()
})
</script>

<style scoped lang="scss">
.share {
  display: grid;
  gap: var(--space-4);
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.share-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-flow: dense;
  gap: var(--space-4);
  width: 100%;
  align-items: start;
}

@media (max-width: 1100px) {
  .share-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-3);
  }
}

@media (max-width: 767px) {
  .share-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.locked {
  display: grid;
  place-items: center;
  min-height: 220px;
}

.widget-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  justify-content: flex-end;
}

.board-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.board-tile {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto auto;
  column-gap: var(--space-3);
  row-gap: var(--space-2);
  align-items: start;
  min-width: 0;
  min-height: 124px;
  margin: 0;
  padding: var(--space-4);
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

  &.active {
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
  gap: var(--space-1);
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
    text-wrap: pretty;
  }
}

.board-tile__badge {
  @include meta-text;
  position: relative;
  z-index: 1;
  grid-column: 1 / -1;
  justify-self: start;
  padding: 2px var(--space-2);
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
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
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
  gap: 2px;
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
  justify-content: flex-end;
}

.people-hint {
  @include meta-text;
  margin: var(--space-2) 0 0;
}

.block-empty {
  border-style: dashed;
  box-shadow: none;
}

.modal-foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  justify-content: flex-end;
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
