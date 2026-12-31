import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { isEmptySyncState, parseSyncIntent } from '../server/utils/syncPayload.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')


function block(source, signature) {
  const start = source.indexOf(signature)
  assert.notEqual(start, -1, `в исходнике нет сигнатуры: ${signature}`)
  const end = source.indexOf('\n}', start)
  return source.slice(start, end === -1 ? source.length : end)
}

const hits = (source, pattern) => [...source.matchAll(pattern)].length

test('пустое состояние — это отсутствие задач, веток на досках и тегов', () => {
  const empty = [
    ['пустой объект', {}],
    [
      'пустые tasks, tags и доски',
      {
        tasks: { tasks: [] },
        tags: { tags: [] },
        branches: { boards: [], branches: [], activeBoardId: '' },
      },
    ],
    ['срезы без списков', { tasks: {}, tags: {}, branches: {} }],
    ['только ui и settings', { ui: { activeNav: 'board' }, settings: { theme: 'dark' } }],
    ['неизвестный focus игнорируется', { focus: { sessions: [], totalMinutes: 0 } }],
    ['доска без веток — это ещё пусто', { branches: { boards: [{ id: 'b1', branches: [] }] } }],
    ['ветки не массив', { branches: { boards: [{ id: 'b1', branches: 'нет' }] } }],
    ['null', null],
    ['строка вместо состояния', 'пусто'],
    ['массив вместо состояния', []],
  ]

  for (const [name, state] of empty) {
    assert.equal(isEmptySyncState(state), true, `должно считаться пустым: ${name}`)
  }

  const filled = [
    ['одна задача', { tasks: { tasks: [{ id: 't1' }] } }],
    ['одна ветка на доске', { branches: { boards: [{ id: 'b1', branches: [{ id: 'br1' }] }] } }],
    ['верхнеуровневые ветки', { branches: { branches: [{ id: 'br1' }] } }],
    ['один тег', { tags: { tags: [{ id: 'tag1' }] } }],
    [
      'задача при пустой доске',
      { tasks: { tasks: [{ id: 't1' }] }, branches: { boards: [] } },
    ],
  ]

  for (const [name, state] of filled) {
    assert.equal(isEmptySyncState(state), false, `не должно считаться пустым: ${name}`)
  }
})

test('intent reset распознаётся только точным значением', () => {
  assert.equal(parseSyncIntent('reset'), 'reset')
  assert.equal(parseSyncIntent('sync'), 'sync')
  assert.equal(parseSyncIntent(undefined), 'sync')
  assert.equal(parseSyncIntent('RESET'), 'sync')
  assert.equal(parseSyncIntent(' reset'), 'sync')
  assert.equal(parseSyncIntent({ intent: 'reset' }), 'sync')
})

test('server: пустое входящее состояние не перезаписывает непустое сохранённое', async () => {
  const storage = await read('server/utils/syncStorage.ts')
  const write = block(storage, 'export async function writeSyncState(')
  const outgoing = block(storage, 'async function readStoredState(')
  const incoming = block(storage, 'export async function readSyncState(')

  assert.match(write, /const previous = await readStoredState\(sql, userId\)/)
  assert.match(write, /const intent = parseSyncIntent\(requestedIntent\)/)
  assert.match(write, /const explicitReset = intent === 'reset'/)
  assert.match(write, /const incomingEmpty = isEmptySyncState\(state\)/)
  assert.match(write, /const previousFilled = !isEmptySyncState\(previous\)/)
  assert.match(write, /if \(incomingEmpty && !explicitReset && previousFilled\) \{/)
  assert.match(write, /persisted: false as const/)
  assert.match(write, /reason: 'blocked-empty-overwrite' as const/)
  assert.match(write, /state: previous,/)
  assert.doesNotMatch(write, /state: state,/, 'в отказе отдаём сохранённое состояние, а не пустое входящее')

  const guardIndex = write.indexOf('blocked-empty-overwrite')
  const insertIndex = write.indexOf('INSERT INTO cof_sync_state')
  assert.notEqual(insertIndex, -1, 'в writeSyncState нет записи состояния')
  assert.ok(guardIndex < insertIndex, 'ветка отказа обязана стоять до записи в БД')



  assert.doesNotMatch(outgoing, /catch/, 'readStoredState обязан пропускать ошибку БД наверх')
  assert.match(incoming, /catch \{[\s\S]{0,80}return \{\}/, 'ленивым остаётся только readSyncState')
  assert.doesNotMatch(write, /\bcatch\b/, 'storage errors must propagate to the API')
  assert.doesNotMatch(storage, /resetDatabasePool/, 'only database.ts can retire the captured current pool')
  assert.doesNotMatch(write, /catch[^{]*\{[^}]*return/, 'ветка отказа не должна подменять ошибку успехом')

  assert.match(storage, /reason: 'blocked-empty-overwrite'/, 'тип ответа потерял причину отказа')
})

test('server: перед перезаписью непустого состояния сохраняется бэкап', async () => {
  const storage = await read('server/utils/syncStorage.ts')
  const write = block(storage, 'export async function writeSyncState(')

  assert.match(
    write,
    /if \(previousFilled\) \{\s*const backup = await saveUserBackup\(userId, \{[\s\S]{0,200}workspace: previous,/
  )
  const backupIndex = write.indexOf('await saveUserBackup(userId, {')
  const insertIndex = write.indexOf('INSERT INTO cof_sync_state')
  assert.ok(backupIndex < insertIndex, 'бэкап обязан сохраняться до перезаписи непустого состояния')
  assert.match(storage, /import \{ saveUserBackup \} from '\.\/backupStorage'/)
})

test('server: пустое состояние попадает в БД только через явный intent reset', async () => {
  const storage = await read('server/utils/syncStorage.ts')
  const write = block(storage, 'export async function writeSyncState(')

  assert.equal(hits(storage, /INSERT INTO cof_sync_state/g), 1, 'путь записи состояния должен быть один')
  assert.match(write, /SELECT id FROM cof_users WHERE id = \$\{userId\} FOR KEY SHARE/)
  assert.match(write, /SELECT id, \$\{safeJson\}::jsonb, NOW\(\) FROM active_owner/)
  assert.match(write, /ON CONFLICT \(user_id\)\s*DO UPDATE SET payload = EXCLUDED\.payload/)

  const authStorage = await read('server/utils/authStorage.ts')
  assert.doesNotMatch(authStorage, /INSERT INTO cof_sync_state/, 'аккаунты не пишут состояние синка')
  assert.match(authStorage, /DELETE FROM cof_sync_state WHERE user_id = \$\{id\}/)

  const ensureSchema = await read('server/utils/ensureSchema.ts')
  assert.doesNotMatch(ensureSchema, /INSERT INTO cof_sync_state/)

  const restore = await read('server/api/backup/restore.post.ts')
  assert.match(
    restore,
    /const persisted = await writeSyncState\(\{[\s\S]{0,220}intent: 'reset'/,
    'восстановление бэкапа обязано помечать запись как reset'
  )
  assert.match(restore, /await saveUserBackup\(session\.id, backup\)/)

  const syncGet = await read('server/api/sync.get.ts')
  assert.match(syncGet, /readSyncState/)
  assert.doesNotMatch(syncGet, /writeSyncState/, 'чтение состояния не пишет в облако')
})

test('settings backup restore remains bound to the requesting account', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const applyRestore = block(settings, 'async function applyRestoredWorkspace(')
  const backup = await read('utils/backup.ts')
  const hydrate = block(backup, 'export function hydrateStoresFromWorkspace(')
  const restore = await read('server/api/backup/restore.post.ts')

  assert.equal(hits(settings, /const expectedUserId = await verifyBackupUserId\(context\.owner, context\)/g), 2)
  const request = block(settings, 'async function restoreServerWorkspace(')
  assert.equal(hits(settings, /await restoreServerWorkspace\(expectedUserId/g), 2)
  assert.match(request, /body: \{ \.\.\.body, userId: owner, baseFingerprint: context\.baseFingerprint \}/)
  assert.match(request, /context\.journal\.block\(owner\)/)
  assert.match(restore, /reason === 'personal-write-conflict'/)
  assert.match(applyRestore, /verifySessionIdentity\(expectedUserId\)/)
  assert.match(applyRestore, /hydrateStoresFromWorkspace\(workspace, expectedUserId\)/)
  assert.match(hydrate, /useAuthStore\(\)\.currentUser\?\.id !== expectedUserId/)
  assert.doesNotMatch(hydrate, /writeFocusSyncState/)
  assert.match(restore, /requestedUserId !== session\.id/)
  assert.match(restore, /hasIncomingWorkspace && requestedUserId !== session\.id/)
})

test('restoring backups without calendar events clears the previous event store', async () => {
  const backup = await read('utils/backup.ts')
  const workspaceRestore = block(backup, 'export function hydrateStoresFromWorkspace(')
  const legacyRestore = block(backup, 'export function hydrateStoresFromBackupData(')

  assert.match(
    workspaceRestore,
    /else if \(workspace\.tasks\) \{\s*useCalendarEventsStore\(\)\.replaceEvents\(\[\]\)/,
  )
  assert.match(
    legacyRestore,
    /else if \(!Object\.prototype\.hasOwnProperty\.call\(data, 'carbon-calendar-events'\)\) \{\s*useCalendarEventsStore\(\)\.replaceEvents\(\[\]\)/,
  )
})

test('API sync отдаёт актуальное состояние вместо 503 при блокировке', async () => {
  const syncPost = await read('server/api/sync.post.ts')

  assert.match(syncPost, /if \(!result\.persisted\) \{/)
  assert.match(syncPost, /'reason' in result && result\.reason === 'blocked-empty-overwrite'/)
  assert.match(syncPost, /return result/)
  assert.match(syncPost, /if \(session && payload\.userId !== session\.id\)/)
  assert.match(syncPost, /if \(session\) payload\.userId = session\.id/, 'userId берём из сессии')

  const branchIndex = syncPost.indexOf('blocked-empty-overwrite')
  const nextThrowIndex = syncPost.indexOf('throw createError', branchIndex)
  assert.ok(nextThrowIndex > branchIndex, 'после ветки отказа обязан остаться 503-фолбэк')
  const branch = syncPost.slice(branchIndex, nextThrowIndex)
  assert.match(branch, /return result/, 'ветка отказа возвращает состояние клиенту')
  assert.doesNotMatch(
    branch,
    /createError/,
    'заблокированная перезапись — не ошибка сервера, клиенту нужен 200 с состоянием'
  )
})

test('app.vue: blocked-empty-overwrite and CAS errors preserve local state until backed up for automatic reconciliation', async () => {
  const app = await read('app.vue')
  const apply = block(app, 'function applyCloudWorkspace(')
  const recovery = block(app, 'async function recoverPersonalSyncConflict(')
  const push = block(app, 'async function pushToCloud(')
  assert.match(apply, /tasksStore\.sanitizeLoadedTasks\(\)/)
  assert.match(apply, /branchesStore\.hydrateBoardsAfterSync\(\)/)
  assert.match(apply, /authStore\.currentUser\?\.id !== expectedUserId/)
  assert.match(push, /result\.reason === "blocked-empty-overwrite"[\s\S]{0,80}freezePersonalSync\(requestUserId\)/)
  assert.match(push, /getSyncErrorStatus\(error\) === 409[\s\S]{0,80}freezePersonalSync\(requestUserId\)/)
  assert.doesNotMatch(push, /applyCloudWorkspace\(/)
  const timiRecovery = block(app, 'async function recoverTimiSyncConflict(')
  assert.doesNotMatch(app, /Сверить с облаком|Синхронизация приостановлена/)
  for (const handler of [recovery, timiRecovery]) {
    assert.doesNotMatch(handler, /await confirm\(|\.click\(|useNotification\(/)
    const backup = handler.indexOf('preserveBackup(owner, workspace)')
    assert.ok(backup >= 0 && backup < handler.indexOf('applyCloudWorkspace('))
  }
  assert.match(recovery, /await authStore\.verifySessionIdentity\(owner\)/)
  assert.match(recovery, /workspaceFingerprint\(buildWorkspaceSnapshot\(\{ persist: false \}\)\) !== fingerprint/)
  assert.match(recovery, /applyCloudWorkspace\(data\.state, owner\)/)
  assert.ok(recovery.indexOf('preserveBackup(owner, workspace)') < recovery.indexOf('emptyWorkspaceStores('))
})

test('app.vue: explicit reset remains bound to its acknowledged baseline and survives reload', async () => {
  const app = await read('app.vue')
  const start = block(app, 'async function initializeApplication(')
  const push = block(app, 'async function pushToCloud(')
  const settings = await read('components/settings/SettingsPanel.vue')
  assert.match(start, /sessionStorage\.removeItem\("cof-workspace-reset"\)/)
  assert.match(start, /consumeBackupImportFlag\(\)/)
  assert.doesNotMatch(start, /\.markReset\(/)
  assert.doesNotMatch(settings, /sessionStorage\.setItem\('cof-workspace-reset'/)
  assert.match(settings, /journal\.preserveBackup\(owner, workspace\)[\s\S]{0,200}journal\.markReset\(owner\)/)
  assert.match(push, /resetPending\(requestUserId\) \? "reset" : intent/)
  assert.match(push, /resetBaseline\(requestUserId\) !== baseline/)
  assert.match(push, /if \(intent === "reset"\) personalJournal\(\)\.clearReset\(requestUserId\)/)
})

test('app.vue: startup and push require a verified protocol baseline before sending edits', async () => {
  const app = await read('app.vue')
  const start = block(app, 'async function initializeApplication(')
  const establish = block(app, 'async function establishPersonalSync(')
  const readCloud = block(app, 'async function readPersonalCloud(')
  const push = block(app, 'async function pushToCloud(')
  assert.match(start, /if \(await establishPersonalSync\(initialSyncUserId, freshWorkspace\)\) \{\s*await pushToCloud\(\)/)
  assert.match(readCloud, /protocol: "2"/)
  assert.match(readCloud, /cache: "no-store"/)
  assert.match(await read('server/api/sync.get.ts'), /setResponseHeader\(event, 'Cache-Control', 'private, no-store'\)/)
  assert.match(readCloud, /await personalSyncFingerprint\(result.state\) !== result.baseFingerprint/)
  assert.match(establish, /decidePersonalSync\(/)
  assert.match(establish, /const equivalentUpgrade = \(decision === "conflict" \|\| decision === "keep" && equivalentDrafts\) && stillFirstUpgrade\(\) && equivalentLegacyWorkspace\(local, data.state\)/)
  assert.match(establish, /if \(decision === "conflict" && !equivalentUpgrade\) \{[\s\S]*?base && !blocked && !journal.resetPending\(owner\) && previousOwner === owner[\s\S]*?reconcilePersonalWorkspace\(owner, data, base, local\)[\s\S]*?freezePersonalSync\(owner\)/)
  const reconcile = block(app, 'async function reconcilePersonalWorkspace(')
  assert.match(reconcile, /await personalSyncFingerprint\(candidate.workspace\) === base.local/)
  assert.match(reconcile, /await personalSyncFingerprint\(candidate.remote\) === base.cloud/)
  assert.match(reconcile, /!journal.resetPending\(owner\)/)
  assert.ok(reconcile.indexOf('journal.saveDraft(owner') < reconcile.indexOf('applyCloudWorkspace('))
  assert.match(establish, /acknowledgePersonalSync\(owner, data.baseFingerprint, normalizedHash, !equivalentUpgrade, normalized, originalCloud\)/)
  assert.match(establish, /if \(equivalentUpgrade\) \{\s*if \(equivalentDrafts\) journal.clearDraft\(owner\)/)
  assert.match(start, /const freshWorkspace = freshMarker && localWorkspaceIsFresh\(\)/)
  assert.match(push, /personalReadyOwner !== requestUserId/)
  assert.match(push, /baseFingerprint: baseline/)
  assert.match(push, /result\.baseFingerprint !== outgoingHash/)
  assert.match(push, /acknowledgePersonalSync\(requestUserId, outgoingHash, outgoingHash, true, workspace\)/)
})

test('focus sync state убран из облака и бэкапа', async () => {
  const app = await read('app.vue')
  const backup = await read('utils/backup.ts')
  const syncPayload = await read('server/utils/syncPayload.ts')

  assert.doesNotMatch(app, /writeFocusSyncState/, 'app.vue не должен знать про focus')
  assert.doesNotMatch(app, /focus\?: Record<string, unknown>;/, 'SyncResponse без focus')
  assert.doesNotMatch(backup, /FOCUS_SYNC_KEY/, 'бэкап без ключа focus')
  assert.doesNotMatch(backup, /focus\?: Record<string, unknown>/, 'WorkspaceSnapshot без focus')
  assert.doesNotMatch(backup, /readFocusSyncState|writeFocusSyncState/, 'бэкап без focus-хранилища')
  assert.doesNotMatch(syncPayload, /'focus'/, 'sync payload не принимает focus')
})

test('app.vue: авто-бэкап висит на pagehide и не пишется из bfcache', async () => {
  const app = await read('app.vue')

  assert.match(app, /addEventListener\("pagehide", autoBackupOnPageHide\)/)
  assert.match(app, /removeEventListener\("pagehide", autoBackupOnPageHide\)/)
  assert.doesNotMatch(app, /beforeunload/, 'beforeunload мешает bfcache — остаётся pagehide')

  const handler = block(app, 'function autoBackupOnPageHide(')
  assert.match(handler, /if \(event\.persisted\) return/)
  assert.match(handler, /!accessStore\.isDemo && settingsStore\.autoBackup/)
  assert.match(handler, /personalReadyOwner === owner/)
  assert.match(handler, /if \(saveAutoBackup\(owner\)\) settingsStore\.recordBackup\(\)/)
})

test('personal restores and reset pause shared sync before replacing graphs and release it after reconciliation', async () => {
  const app = await read('app.vue')
  const settings = await read('components/settings/SettingsPanel.vue')
  const cases = [
    [block(app, 'async function establishPersonalSync('), 'emptyWorkspaceStores('],
    [block(app, 'async function recoverPersonalSyncConflict('), 'emptyWorkspaceStores('],
    [block(app, 'async function handleCollapseRestore('), 'applyCloudWorkspace(result.workspace'],
    [block(app, 'async function recoverTimiSyncConflict('), 'applyCloudWorkspace(data, owner)'],
    [block(settings, 'async function applyRestoredWorkspace('), 'hydrateStoresFromWorkspace('],
    [block(settings, 'function restoreLocalBackupAndReload('), 'restoreBackupPayload('],
    [block(settings, 'async function resetAllData('), 'accessStore.wipeLocalWorkspace('],
  ]
  for (const [source, replacement] of cases) {
    const pause = source.indexOf('sharedSync.pauseForWorkspaceReplacement()')
    const replace = source.indexOf(replacement)
    assert.ok(pause >= 0 && replace > pause, replacement + ' must preserve shared drafts first')
    assert.match(source, /finally \{.*resumeShared/)
  }
})
