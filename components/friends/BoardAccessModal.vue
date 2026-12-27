<template>
  <AppModal
    v-if="sharingAllowed"
    title="Совместный доступ"
    size="sm"
    @close="emit('close')"
  >
    <div class="board-access">
      <p class="board-access__text">
        Закрывайте доступ точечно: другу или человеку, который зашёл по коду. Код остаётся запасным способом.
      </p>

      <div v-if="inviteCode && isOwner" class="board-access__code">
        <code>{{ inviteCode }}</code>
        <AppButton type="button" variant="secondary" @click="copyCode">
          Копировать
        </AppButton>
      </div>

      <div class="board-access__block">
        <h4>Участники</h4>
        <div v-if="loading" class="board-access__hint" role="status">
          <AppSpinner size="sm" />
        </div>
        <div v-else-if="!members.length" class="board-access__hint">Пока никого нет</div>
        <div v-else class="board-access__people">
          <div v-for="member in members" :key="member.userId" class="board-access__person">
            <span class="board-access__avatar" aria-hidden="true">
              <img v-if="member.avatar" :src="member.avatar" alt="" />
              <span v-else>{{ initials(member.name) }}</span>
            </span>
            <div class="board-access__copy">
              <span>{{ member.name }}</span>
              <em>{{ roleLabel(member.role) }}</em>
            </div>
            <AppSelect
              v-if="isOwner && member.role !== 'owner'"
              :model-value="member.role"
              size="md"
              :options="roleOptions"
              :aria-label="`Права участника: ${member.name}`"
              @update:model-value="changeRole(member, String($event))"
            />
            <AppButton
              v-if="isOwner && member.role !== 'owner'"
              type="button"
              variant="ghost"
              :disabled="busyId === member.userId"
              :aria-label="`Закрыть доступ: ${member.name}`"
              @click="revoke(member)"
            >
              Закрыть доступ
            </AppButton>
          </div>
        </div>
      </div>

      <div v-if="isOwner && inviteCandidates.length" class="board-access__block">
        <h4>Пригласить</h4>
        <div class="board-access__people">
          <div
            v-for="friend in inviteCandidates"
            :key="friend.user.id"
            class="board-access__person"
          >
            <span class="board-access__avatar" aria-hidden="true">
              <img v-if="friend.user.avatar" :src="friend.user.avatar" alt="" />
              <span v-else>{{ initials(friend.user.name) }}</span>
            </span>
            <div class="board-access__copy">
              <span>{{ friend.user.name }}</span>
              <em>Друг</em>
            </div>
            <AppButton
              type="button"
              variant="secondary"
              :disabled="busyId === friend.user.id"
              :aria-label="`Пригласить: ${friend.user.name}`"
              @click="invite(friend.user.id)"
            >
              Пригласить
            </AppButton>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="modal-actions">
        <AppButton
          v-if="isOwner"
          size="md"
          type="button"
          variant="danger"
          @click="closeAll"
        >
          Закрыть всем
        </AppButton>
        <AppButton size="md" type="button" variant="secondary" @click="emit('close')">
          Готово
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>

<script setup lang="ts">
import { useFriends } from '~/composables/useFriends'
import { useSharedBoardSync } from '~/composables/useSharedBoardSync'
import type { SharedBoardMember } from '~/composables/useSharedBoardSync'

const props = defineProps<{
  boardId: string
  inviteCode?: string
  role?: 'owner'
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated'): void
}>()

const sharedSync = useSharedBoardSync()
const { hasAccess, pending: subscriptionPending } = useSubscriptionAccess()
const sharingAllowed = computed(() => !subscriptionPending.value && hasAccess.value)
const friendsApi = useFriends()
const { confirm } = useConfirm()
const { success, error: notifyError } = useNotification()

const members = ref<SharedBoardMember[]>([])
const loading = ref(false)
const busyId = ref('')
const isOwner = computed(() => props.role === 'owner')

const memberIds = computed(() => new Set(members.value.map((member) => member.userId)))
const inviteCandidates = computed(() =>
  friendsApi.friends.value.filter((item) => !memberIds.value.has(item.user.id))
)

const roleOptions = [
  { label: 'Редактор', value: 'editor' },
  { label: 'Наблюдатель', value: 'viewer' },
  { label: 'Копия', value: 'copy' },
]

function roleLabel(role: SharedBoardMember['role']) {
  if (role === 'owner') return 'Владелец'
  if (role === 'viewer') return 'Наблюдатель'
  if (role === 'copy') return 'Копия'
  return 'Редактор'
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?'
}

async function loadMembers() {
  if (!sharingAllowed.value) return
  loading.value = true
  members.value = await sharedSync.listMembers(props.boardId)
  loading.value = false
}

async function copyCode() {
  if (!sharingAllowed.value || !props.inviteCode || !import.meta.client) return
  try {
    await navigator.clipboard.writeText(props.inviteCode)
    success('Код скопирован')
  } catch {
    notifyError('Не удалось скопировать код')
  }
}

async function revoke(member: SharedBoardMember) {
  if (!sharingAllowed.value) return
  const ok = await confirm(`Закрыть доступ для ${member.name}?`, { confirmLabel: 'Закрыть доступ' })
  if (!ok || !sharingAllowed.value) return
  busyId.value = member.userId
  const done = await sharedSync.removeMember(props.boardId, member.userId)
  busyId.value = ''
  if (!done) return
  await loadMembers()
  emit('updated')
}

async function changeRole(member: SharedBoardMember, role: string) {
  if (!sharingAllowed.value || member.role === 'owner') return
  if (role !== 'editor' && role !== 'viewer' && role !== 'copy') return
  if (role === member.role) return
  const previous = member.role
  member.role = role
  const ok = await sharedSync.updateMemberRole(props.boardId, member.userId, role)
  if (!ok) member.role = previous
  else emit('updated')
}

async function invite(userId: string) {
  if (!sharingAllowed.value) return
  busyId.value = userId
  const ok = await friendsApi.inviteToBoard(props.boardId, userId)
  busyId.value = ''
  if (!ok) return
  await loadMembers()
  emit('updated')
}

async function closeAll() {
  if (!sharingAllowed.value) return
  const ok = await confirm('Закрыть доступ всем участникам? Доска останется только у вас.', {
    confirmLabel: 'Закрыть доступ',
  })
  if (!ok || !sharingAllowed.value) return
  const stopped = await sharedSync.stopSharing(props.boardId)
  if (!stopped) return
  emit('updated')
  emit('close')
}

onMounted(() => {
  if (!sharingAllowed.value) return
  void loadMembers()
  if (friendsApi.canUseFriends() && !friendsApi.friends.value.length) {
    void friendsApi.refresh({ silent: true })
  }
})
</script>

<style scoped lang="scss">
.board-access {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.board-access__text {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.board-access__code {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;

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

.board-access__block {
  display: grid;
  gap: var(--space-2);
  min-width: 0;

  h4 {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--caption-size);
    font-weight: var(--weight-medium);
  }
}

.board-access__hint {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.board-access__people {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.board-access__person {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2);
  border-radius: var(--radius-sm);

  > .variant-ghost {
    grid-column: 2;
  }
}

.board-access__avatar {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.board-access__copy {
  display: grid;
  min-width: 0;

  span {
    overflow: hidden;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  em {
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-style: normal;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
