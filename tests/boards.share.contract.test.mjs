import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('shared boards API requires auth and persists LWW payloads', async () => {
  const list = await read('server/api/boards/index.get.ts')
  const create = await read('server/api/boards/index.post.ts')
  const join = await read('server/api/boards/join.post.ts')
  const put = await read('server/api/boards/[id].put.ts')
  const storage = await read('server/utils/boardStorage.ts')
  const ensure = await read('server/utils/ensureSchema.ts')
  const plugin = await read('server/plugins/00-ensure-schema.ts')
  const health = await read('server/api/health.get.ts')
  const sync = await read('composables/useSharedBoardSync.ts')
  const tabs = await read('components/branch/BoardTabs.vue')
  const app = await read('app.vue')
  const backup = await read('utils/backup.ts')

  assert.match(list, /requireAuthSession/)
  assert.match(create, /createSharedBoard/)
  assert.match(join, /joinSharedBoardByCode/)
  assert.match(put, /updateSharedBoardLww/)
  assert.match(put, /statusCode: 409/)
  assert.match(storage, /cof_shared_boards/)
  assert.match(storage, /cof_shared_board_members/)
  assert.match(storage, /ON CONFLICT \(id\) DO NOTHING/)
  assert.match(storage, /owner_id = \$\{userId\}/)
  assert.match(create, /statusCode: 403/)
  assert.match(ensure, /cof_shared_boards/)
  assert.match(plugin, /ensureAllSchemas/)
  assert.match(health, /sharedBoards/)
  assert.match(sync, /\/api\/boards\/join/)
  assert.match(sync, /pendingPushId/)
  assert.match(tabs, /По коду/)
  assert.match(tabs, /BoardAccessModal|shareActive|onShare|shareBoard/)
  assert.match(tabs, /board-tabs__icon/)
  assert.match(tabs, /Код доступа видит только владелец/)
  assert.match(app, /data\.branches\.boards/)
  assert.match(app, /hydrateBoardsAfterSync|buildWorkspaceSnapshot/)
  assert.match(backup, /branches\?\.boards/)
  assert.match(backup, /hydrateBoardsAfterSync/)
})
