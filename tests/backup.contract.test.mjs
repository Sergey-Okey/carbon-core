import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('backup covers tasks, board, tags and notifications', async () => {
  const backup = await read('utils/backup.ts')
  assert.match(backup, /carbon-tasks/)
  assert.match(backup, /carbon-branches/)
  assert.match(backup, /carbon-tags/)
  assert.match(backup, /carbon-notifications/)
  assert.match(backup, /WORKSPACE_BACKUP_KEYS/)
  assert.match(backup, /accessAwareStorage/)
  assert.match(backup, /persistWorkspaceStores/)
  assert.match(backup, /hydrateStoresFromBackupData/)
  assert.match(backup, /hydrateStoresFromWorkspace/)
  assert.match(backup, /buildWorkspaceSnapshot/)
  assert.match(backup, /buildCloudWorkspaceSnapshot/)
  assert.match(backup, /replaceEdges/)
  assert.match(backup, /BACKUP_IMPORT_FLAG/)
  assert.match(backup, /consumeBackupImportFlag/)
})

test('backup restore hydrates habits/tasks and board edges into stores', async () => {
  const backup = await read('utils/backup.ts')
  assert.match(backup, /useTasksStore\(\)\.\$patch/)
  assert.match(backup, /useBranchesStore\(\)/)
  assert.match(backup, /branchesStore\.replaceEdges/)
  assert.match(backup, /useTagsStore\(\)\.\$patch/)
  assert.match(backup, /useRewardsStore\(\)\.\$patch/)
})

test('backup passes focus sync state through build and hydrate', async () => {
  const backup = await read('utils/backup.ts')
  assert.match(backup, /focus\?: Record<string, unknown>/, 'снапшот воркспейса должен знать про focus')
  assert.match(backup, /FOCUS_SYNC_KEY/)
  assert.match(backup, /export function readFocusSyncState\(\)/)
  assert.match(backup, /export function writeFocusSyncState\(/)
  assert.match(backup, /const focus = readFocusSyncState\(\)/)
  assert.match(backup, /\.\.\.\(focus \? \{ focus \} : \{\}\)/, 'focus входит в снапшот только когда есть')
  assert.match(backup, /if \(workspace\.focus\) writeFocusSyncState\(workspace\.focus\)/)
})

test('server keeps user backups and restore overwrites sync state', async () => {
  const storage = await read('server/utils/backupStorage.ts')
  const save = await read('server/api/backup.post.ts')
  const get = await read('server/api/backup.get.ts')
  const restore = await read('server/api/backup/restore.post.ts')

  assert.match(storage, /cof_user_backups/)
  assert.match(storage, /saveUserBackup/)
  assert.match(storage, /readUserBackup/)
  assert.match(save, /saveUserBackup\(session\.id/)
  assert.match(save, /statusCode: 401/)
  assert.match(get, /readUserBackup\(session\.id/)
  assert.match(restore, /writeSyncState/)
  assert.match(restore, /saveUserBackup\(session\.id/)
  assert.match(restore, /userId: session\.id/)
})

test('settings create/restore use server backup APIs for cloud accounts', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const app = await read('app.vue')

  assert.match(settings, /\/api\/backup/)
  assert.match(settings, /\/api\/backup\/restore/)
  assert.match(settings, /canUseServerBackup/)
  assert.match(settings, /buildWorkspaceSnapshot/)
  assert.match(app, /buildCloudWorkspaceSnapshot/)
  assert.match(settings, /hydrateStoresFromWorkspace/)
  assert.match(settings, /markBackupImportPending/)
  assert.match(app, /consumeBackupImportFlag/)
  assert.match(app, /Backup import pushed to cloud/)
})
