import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('friends and collab APIs require auth, rate limits, and safe search', async () => {
  const search = await read('server/api/friends/search.get.ts')
  const list = await read('server/api/friends/index.get.ts')
  const request = await read('server/api/friends/request.post.ts')
  const accept = await read('server/api/friends/[id]/accept.post.ts')
  const remove = await read('server/api/friends/[id].delete.ts')
  const invite = await read('server/api/boards/[id]/invite-friend.post.ts')
  const presence = await read('server/api/boards/[id]/presence.post.ts')
  const storage = await read('server/utils/friendStorage.ts')
  const boardStorage = await read('server/utils/boardStorage.ts')
  const collab = await read('server/utils/collabStorage.ts')
  const ensure = await read('server/utils/ensureSchema.ts')
  const nav = await read('components/base/TheNavbar.vue')
  const panel = await read('components/friends/FriendsPanel.vue')
  const ui = await read('stores/ui.store.ts')
  const sync = await read('composables/useSharedBoardSync.ts')

  for (const source of [search, list, request, accept, remove, invite, presence]) {
    assert.match(source, /requireAuthSession/)
    assert.match(source, /enforceRateLimit/)
  }

  assert.match(storage, /escapeLikePattern/)
  assert.match(storage, /name ILIKE \$\{like\} ESCAPE/)
  assert.match(storage, /email_verified_at IS NOT NULL/)
  assert.match(storage, /a-zA-Z0-9_\.:-/)
  assert.match(storage, /id = \$\{idLookup\} OR public_code = \$\{idLookup\}/)
  assert.doesNotMatch(storage, /SELECT id, name, avatar, email/)
  assert.match(storage, /public_code/)
  assert.match(collab, /areAcceptedFriends/)
  assert.match(collab, /cof_board_presence/)
  assert.match(ensure, /cof_friendships/)
  assert.match(ensure, /cof_board_presence/)
  assert.match(ui, /'friends'/)
  assert.match(nav, /friends/)
  assert.match(nav, /Общий доступ/)
  assert.match(nav, /RadioTower/)
  assert.match(boardStorage, /owner_name|ownerName/)
  assert.match(sync, /openSharedBoard/)
  assert.match(sync, /refreshSharedSummaries/)
  assert.match(panel, /Общий доступ/)
  assert.match(panel, /AnalyticsWidgetShell/)
  assert.match(panel, /board-grid|board-tile/)
  assert.match(panel, /Имя, email или ID/)
  assert.match(panel, /Добавить/)
  assert.match(panel, /Отклонить/)
  assert.match(panel, /Отменить/)
  assert.match(panel, /Удалить/)
  assert.match(panel, /EmptyState/)
})
