<template>
  <section class="friends-panel" aria-label="Друзья" data-tour="friends-page">
    <div class="friends-hero">
      <h2>Друзья и совместная работа</h2>
      <p>
        Ищите людей по имени, точному email или ID из профиля, принимайте запросы
        и зовите друзей править общие доски.
      </p>
    </div>

    <div v-if="!canUse" class="friends-locked">
      <p>Войдите в облачный аккаунт, чтобы пользоваться друзьями и совместным редактированием.</p>
      <AppButton type="button" variant="primary" @click="openAuth">Войти</AppButton>
    </div>

    <template v-else>
      <AppSegmentedControl
        v-model="tab"
        :options="tabOptions"
        aria-label="Разделы друзей"
      />

      <div v-if="tab === 'search'" class="friends-block">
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
          @click="runSearch"
        >
          Найти
        </AppButton>

        <ul class="friends-list">
          <li v-for="user in searchResults" :key="user.id" class="friends-row">
            <span class="friends-avatar" aria-hidden="true">
              {{ initials(user.name) }}
            </span>
            <div class="friends-copy">
              <strong>{{ user.name }}</strong>
              <span class="friends-id" :title="user.id">{{ user.id }}</span>
            </div>
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              @click="sendRequest(user.id)"
            >
              Добавить
            </AppButton>
          </li>
        </ul>
        <p v-if="searched && !searchResults.length && !searching" class="friends-empty">
          Никого не нашли. Для email и ID нужен точный совпадающий текст.
        </p>
      </div>

      <div v-else-if="tab === 'requests'" class="friends-block">
        <ul class="friends-list">
          <li v-for="item in pending" :key="item.id" class="friends-row">
            <span class="friends-avatar" aria-hidden="true">
              {{ initials(item.user.name) }}
            </span>
            <div class="friends-copy">
              <strong>{{ item.user.name }}</strong>
              <span>{{ item.direction === 'incoming' ? 'Входящий запрос' : 'Исходящий запрос' }}</span>
              <span class="friends-id" :title="item.user.id">{{ item.user.id }}</span>
            </div>
            <div class="friends-actions">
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
          </li>
        </ul>
        <p v-if="!pending.length && !loading" class="friends-empty">Запросов нет</p>
      </div>

      <div v-else class="friends-block">
        <ul class="friends-list">
          <li v-for="item in friends" :key="item.id" class="friends-row">
            <span class="friends-avatar" aria-hidden="true">
              {{ initials(item.user.name) }}
            </span>
            <div class="friends-copy">
              <strong>{{ item.user.name }}</strong>
              <span>Друг</span>
              <span class="friends-id" :title="item.user.id">{{ item.user.id }}</span>
            </div>
            <div class="friends-actions">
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
          </li>
        </ul>
        <p v-if="!friends.length && !loading" class="friends-empty">
          Пока нет друзей — найдите человека во вкладке «Поиск».
        </p>
        <p v-if="friends.length && !activeSharedBoardId" class="friends-hint">
          Чтобы звать друзей править вместе, откройте доску и включите общий доступ
          (кнопка «поделиться» справа сверху).
        </p>
      </div>

      <div v-if="presence.length" class="friends-presence">
        <h3>Сейчас на общей доске</h3>
        <ul>
          <li v-for="user in presence" :key="user.userId">{{ user.name }}</li>
        </ul>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useFriends } from '~/composables/useFriends'
import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'

const authStore = useAuthStore()
const branchesStore = useBranchesStore()
const friendsApi = useFriends()
const router = useRouter()

const tab = ref<'friends' | 'requests' | 'search'>('friends')
const searchQuery = ref('')
const searched = ref(false)
const presence = ref<Array<{ userId: string; name: string }>>([])
let presenceTimer: ReturnType<typeof setInterval> | null = null

const backendFetch = $fetch as unknown as <T = unknown>(
  url: string,
  opts?: Record<string, unknown>
) => Promise<T>

const tabOptions = [
  { label: 'Друзья', value: 'friends' },
  { label: 'Запросы', value: 'requests' },
  { label: 'Поиск', value: 'search' },
]

const canUse = computed(() => friendsApi.canUseFriends())
const friends = friendsApi.friends
const pending = friendsApi.pending
const searchResults = friendsApi.searchResults
const loading = friendsApi.loading
const searching = friendsApi.searching

const activeSharedBoardId = computed(() => {
  const board =
    branchesStore.getActiveBoard?.() ||
    branchesStore.boards.find((b) => b.id === branchesStore.activeBoardId)
  return board?.shared ? board.id : ''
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

async function tickPresence() {
  if (!activeSharedBoardId.value || !canUse.value) {
    presence.value = []
    return
  }
  try {
    const data = await backendFetch<{ presence: Array<{ userId: string; name: string }> }>(
      getBackendUrl(`/api/boards/${activeSharedBoardId.value}/presence`),
      {
        method: 'POST',
        ...getBackendFetchOptions(),
      }
    )
    presence.value = (data.presence || []).filter(
      (user) => user.userId !== authStore.currentUser?.id
    )
  } catch {
    presence.value = []
  }
}

watch(
  () => [canUse.value, activeSharedBoardId.value] as const,
  ([ok]) => {
    if (presenceTimer) {
      clearInterval(presenceTimer)
      presenceTimer = null
    }
    if (!ok) return
    void tickPresence()
    presenceTimer = setInterval(() => void tickPresence(), 8000)
  },
  { immediate: true }
)

onMounted(() => {
  if (canUse.value) void friendsApi.refresh()
})

onBeforeUnmount(() => {
  if (presenceTimer) clearInterval(presenceTimer)
})
</script>

<style scoped lang="scss">
.friends-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
  max-width: 720px;
}

.friends-hero {
  display: grid;
  gap: var(--space-2);
  min-width: 0;

  h2 {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-xl);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
  }

  p {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
  }
}

.friends-locked,
.friends-block {
  @include surface-panel;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-4);
}

.friends-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.friends-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-2) 0;
}

.friends-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface-2));
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1;
}

.friends-copy {
  display: grid;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }
}

.friends-id {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: var(--text-xs);
  opacity: 0.85;
}

.friends-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  justify-content: flex-end;
}

.friends-empty,
.friends-hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.friends-presence {
  display: grid;
  gap: var(--space-2);
  min-width: 0;

  h3 {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    font-weight: var(--weight-medium);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  li {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
    color: var(--color-text-primary);
    font-size: var(--text-xs);
    font-weight: var(--weight-medium);
  }
}
</style>
