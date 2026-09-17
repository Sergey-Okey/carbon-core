<template>
  <section
    class="share"
    :class="{ 'is-entered': entered }"
    aria-label="Общий доступ"
    data-tour="friends-page"
  >
    <div v-if="!canUse" class="card card--locked" style="--enter-i: 0">
      <header class="card-head">
        <h2>Общий доступ</h2>
        <span class="card-head__aside">облако</span>
      </header>
      <p class="card-lead">
        Войдите в аккаунт, чтобы видеть доски друзей, искать людей и работать вместе.
      </p>
      <div class="card-foot">
        <AppButton type="button" variant="primary" @click="openAuth">Войти</AppButton>
      </div>
    </div>

    <div v-else class="share-stack">
      <article class="card" style="--enter-i: 0">
        <header class="card-head">
          <h2>Общий доступ</h2>
          <span class="card-head__aside">{{ sectionAside }}</span>
        </header>
        <p class="card-lead">
          Доски, которыми с вами поделились, и люди для совместной работы — как в Figma.
        </p>

        <AppSegmentedControl
          v-model="section"
          :options="sectionOptions"
          size="sm"
          aria-label="Разделы общего доступа"
        />

        <template v-if="section === 'boards'">
          <div class="toolbar">
            <AppButton type="button" variant="secondary" size="sm" @click="openJoin">
              <Link2 :size="14" />
              По коду
            </AppButton>
            <AppButton
              type="button"
              variant="ghost"
              size="sm"
              :loading="boardsLoading"
              @click="refreshBoards"
            >
              Обновить
            </AppButton>
          </div>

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
                      ? 'Ваша · общий доступ'
                      : board.ownerName
                        ? `От ${board.ownerName}`
                        : 'Участник'
                  }}
                </em>
              </span>
              <span class="board-tile__badge">
                {{ board.role === 'owner' ? 'владелец' : 'доступ' }}
              </span>
            </button>
          </div>

          <EmptyState
            v-else-if="!boardsLoading"
            class="block-empty"
            size="sm"
            title="Пока нет общих досок"
            description="Друг может выдать доступ с доски или прислать код приглашения."
            :icon="Share2"
          >
            <template #action>
              <AppButton type="button" variant="secondary" size="sm" @click="openJoin">
                Присоединиться по коду
              </AppButton>
            </template>
          </EmptyState>
        </template>

        <template v-else>
          <AppSegmentedControl
            v-model="peopleTab"
            :options="peopleOptions"
            size="sm"
            aria-label="Люди"
          />

          <div v-if="peopleTab === 'search'" class="search-bar">
            <AppFormField label="Поиск" for-id="friends-search" class="search-bar__field">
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
              class="search-bar__action"
              :disabled="searchQuery.trim().length < 2 || searching"
              :loading="searching"
              @click="runSearch"
            >
              Найти
            </AppButton>
          </div>

          <div class="rows" :aria-busy="loading || searching">
            <template v-if="peopleTab === 'search'">
              <div v-for="user in searchResults" :key="user.id" class="row">
                <span class="row-avatar" aria-hidden="true">
                  <img v-if="user.avatar" :src="user.avatar" alt="" />
                  <span v-else>{{ initials(user.name) }}</span>
                </span>
                <div class="row-copy">
                  <span>{{ user.name }}</span>
                  <em class="row-id" :title="user.id">{{ user.id }}</em>
                </div>
                <AppButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  @click="sendRequest(user.id)"
                >
                  Добавить
                </AppButton>
              </div>

              <EmptyState
                v-if="searched && !searchResults.length && !searching"
                class="rows-empty"
                size="sm"
                title="Никого не нашли"
                description="Для email и ID нужен точный совпадающий текст."
                :icon="Search"
              />
              <EmptyState
                v-else-if="!searched && !searching"
                class="rows-empty"
                size="sm"
                title="Найдите человека"
                description="Введите имя, точный email или ID из профиля."
                :icon="Search"
              />
            </template>

            <template v-else-if="peopleTab === 'requests'">
              <div v-for="item in pending" :key="item.id" class="row">
                <span class="row-avatar" aria-hidden="true">
                  <img v-if="item.user.avatar" :src="item.user.avatar" alt="" />
                  <span v-else>{{ initials(item.user.name) }}</span>
                </span>
                <div class="row-copy">
                  <span>{{ item.user.name }}</span>
                  <em>
                    {{
                      item.direction === 'incoming' ? 'Входящий запрос' : 'Исходящий запрос'
                    }}
                  </em>
                </div>
                <div class="row-actions">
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
                class="rows-empty"
                size="sm"
                title="Запросов нет"
                description="Когда кто-то отправит приглашение, оно появится здесь."
                :icon="Inbox"
              />
            </template>

            <template v-else>
              <div v-for="item in friends" :key="item.id" class="row">
                <span class="row-avatar" aria-hidden="true">
                  <img v-if="item.user.avatar" :src="item.user.avatar" alt="" />
                  <span v-else>{{ initials(item.user.name) }}</span>
                </span>
                <div class="row-copy">
                  <span>{{ item.user.name }}</span>
                  <em>Друг</em>
                </div>
                <div class="row-actions">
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
                class="rows-empty"
                size="sm"
                title="Пока нет друзей"
                description="Откройте «Поиск» и отправьте запрос — потом можно звать на доску."
                :icon="Users"
              />
            </template>
          </div>

          <p
            v-if="peopleTab === 'friends' && friends.length && !activeSharedBoardId"
            class="card-hint"
          >
            Чтобы выдать доступ, откройте доску → иконка активной доски → «Поделиться»,
            затем зовите друга кнопкой «На доску».
          </p>
        </template>
      </article>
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
          maxlength="24"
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
import { Inbox, Link2, Search, Share2, Users } from 'lucide-vue-next'
import { useFriends } from '~/composables/useFriends'
import { useSharedBoardSync } from '~/composables/useSharedBoardSync'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'

const branchesStore = useBranchesStore()
const uiStore = useUIStore()
const friendsApi = useFriends()
const sharedSync = useSharedBoardSync()
const router = useRouter()

const entered = ref(false)
const section = ref<'boards' | 'people'>('boards')
const peopleTab = ref<'friends' | 'requests' | 'search'>('friends')
const searchQuery = ref('')
const searched = ref(false)
const boardsLoading = ref(false)
const joinOpen = ref(false)
const joinCode = ref('')
const openingBoardId = ref('')

const sectionOptions = [
  { label: 'Доски', value: 'boards' },
  { label: 'Люди', value: 'people' },
]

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

const sectionAside = computed(() => {
  if (section.value === 'boards') return String(sharedSummaries.value.length)
  if (peopleTab.value === 'requests') return String(pending.value.length)
  if (peopleTab.value === 'search') {
    return searching.value ? '…' : String(searchResults.value.length || '')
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
  requestAnimationFrame(() => {
    entered.value = true
  })
  if (friendsApi.canUseFriends()) void friendsApi.refresh()
  if (sharedSync.canUseSharedBoards()) void refreshBoards()
})
</script>

<style scoped lang="scss">
.share {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 960px;
  min-width: 0;
}

.share-stack {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  box-sizing: border-box;
  min-width: 0;
  padding: var(--space-6);
  background: var(--color-surface-1);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  opacity: 0;
  transform: translateY(10px);
}

.share.is-entered .card {
  animation: share-panel-in 380ms ease-out both;
  animation-delay: calc(var(--enter-i, 0) * 50ms);
}

@keyframes share-panel-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .card {
    opacity: 1;
    transform: none;
  }

  .share.is-entered .card {
    animation: none;
  }
}

.card-head {
  @include card-head;
}

.card-head__aside {
  @include meta-text;
  flex-shrink: 0;
  font-weight: var(--weight-medium);
}

.card-lead {
  @include meta-text;
  margin: 0;
  max-width: 52ch;
}

.card-hint {
  @include meta-text;
  margin: 0;
  padding-top: var(--space-4);
  border-top: var(--ui-border);
}

.card-foot,
.modal-foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  justify-content: flex-end;
}

.card-foot {
  margin-top: auto;
  padding-top: var(--space-4);
  border-top: var(--ui-border);
  justify-content: flex-start;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.board-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.board-tile {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto auto;
  column-gap: var(--space-3);
  row-gap: var(--space-2);
  align-items: start;
  min-width: 0;
  min-height: 112px;
  margin: 0;
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-2);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard),
    transform var(--transition-standard);

  &:hover,
  &:focus-visible {
    border-color: color-mix(in srgb, var(--board-mark, var(--color-accent)) 45%, transparent);
    background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 8%, var(--color-surface-2));
  }

  &.active {
    border-color: color-mix(in srgb, var(--board-mark, var(--color-accent)) 55%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--board-mark, var(--color-accent)) 35%, transparent);
  }
}

.board-tile__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 16%, transparent);
  color: var(--board-mark, var(--color-accent));
}

.board-tile__copy {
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
  }
}

.board-tile__badge {
  @include meta-text;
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
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: var(--space-3);
  min-width: 0;

  @include mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}

.search-bar__field {
  min-width: 0;
}

.search-bar__action {
  flex-shrink: 0;
  min-height: var(--control-height-md);
}

.rows {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  margin: 0 calc(var(--space-6) * -1);
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-width: 0;
  min-height: var(--space-16);
  padding: var(--space-4) var(--space-6);
  border-bottom: var(--ui-border);

  &:last-child {
    border-bottom: none;
  }
}

.row-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: var(--space-10);
  height: var(--space-10);
  overflow: hidden;
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.row-copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  flex: 1 1 auto;

  span {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    font-weight: var(--weight-medium);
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

.row-id {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}

.row-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  justify-content: flex-end;
  flex-shrink: 0;
}

.block-empty,
.rows-empty {
  border-style: dashed;
  box-shadow: none;
}

.rows-empty {
  margin: var(--space-4) var(--space-6);
}
</style>
