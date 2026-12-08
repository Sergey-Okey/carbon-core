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
  assert.equal(hits(write, /\bcatch\b/g), 1, 'в пути записи ровно один catch — тот, что перебрасывает ошибку')
  assert.match(write, /catch \(error\) \{\s*resetDatabasePool\(\)\s*throw error\s*\}/)
  assert.doesNotMatch(write, /catch[^{]*\{[^}]*return/, 'ветка отказа не должна подменять ошибку успехом')

  assert.match(storage, /reason: 'blocked-empty-overwrite'/, 'тип ответа потерял причину отказа')
})

test('server: перед перезаписью непустого состояния сохраняется бэкап', async () => {
  const storage = await read('server/utils/syncStorage.ts')
  const write = block(storage, 'export async function writeSyncState(')

  assert.match(
    write,
    /if \(previousFilled\) \{\s*await saveUserBackup\(userId, \{[\s\S]{0,200}workspace: previous,/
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

  assert.equal(hits(settings, /const expectedUserId = await verifyBackupUserId\(\)/g), 2)
  assert.equal(hits(settings, /userId:\s*expectedUserId/g), 2)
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

test('app.vue: ответ blocked-empty-overwrite возвращает облачное состояние в сторы', async () => {
  const app = await read('app.vue')
  const apply = block(app, 'function applyCloudWorkspace(')
  const restore = block(app, 'function restoreCloudStateAfterBlock(')
  const push = block(app, 'async function pushToCloud(')



  assert.match(
    app,
    /import\s*\{[\s\S]{0,120}?\bemptyWorkspaceStores\b[\s\S]{0,120}?\bpersistWorkspaceStores\b[\s\S]{0,120}?\}\s*from\s*["']~\/utils\/emptyWorkspace["']/
  )
  assert.match(apply, /tasksStore\.sanitizeLoadedTasks\(\)/)
  assert.match(apply, /branchesStore\.hydrateBoardsAfterSync\(\)/)

  assert.match(restore, /applyCloudWorkspace\(state, expectedUserId\)/)
  assert.match(apply, /authStore\.currentUser\?\.id !== expectedUserId/)
  assert.match(restore, /persistWorkspaceStores\(\)/)
  assert.match(restore, /lastSyncedFingerprint = restoredFingerprint/)

  assert.match(push, /result\.persisted === false/)
  assert.match(push, /result\.reason === "blocked-empty-overwrite"/)
  assert.match(push, /restoreCloudStateAfterBlock\(\s*result\.state\b/)
  assert.match(push, /syncStatus\.setState\("synced"\)/)

  const blockedIndex = push.indexOf('blocked-empty-overwrite')
  const throwIndex = push.indexOf('throw new Error("Sync not persisted")')
  assert.ok(blockedIndex !== -1 && throwIndex !== -1 && blockedIndex < throwIndex)
})

test('app.vue: intent reset уходит ровно из двух веток', async () => {
  const app = await read('app.vue')

  assert.equal(
    hits(app, /intent: "reset"/g),
    2,
    'сброс облака разрешён только импорту бэкапа и сбросу из настроек'
  )
  assert.match(app, /sessionStorage\.getItem\("cof-workspace-reset"\) === "1"/)
  assert.match(
    app,
    /consumeBackupImportFlag\(\)\) \{[\s\S]{0,300}await pushToCloud\(\{ intent: "reset" \}\)/,
    'импорт бэкапа обязан объявлять reset'
  )
  assert.match(
    app,
    /if \(workspaceReset\) \{\s*await pushToCloud\(\{ intent: "reset" \}\)/,
    'сброс из настроек обязан объявлять reset'
  )
})

test('app.vue: push после опустошения воркспейса идёт только с intent или после облака', async () => {
  const app = await read('app.vue')
  const calls = [...app.matchAll(/pushToCloud\(/g)].map((match) => match.index)
  let guarded = 0

  for (const index of calls) {
    const before = app.slice(Math.max(0, index - 1000), index)
    if (!before.includes('emptyWorkspaceStores(')) continue
    if (app.slice(index, index + 120).includes('intent: "reset"')) continue
    guarded += 1
    assert.ok(
      before.includes('applyCloudWorkspace('),
      'push после опустошения обязан быть reset или идти после применения облачного состояния'
    )
  }

  assert.ok(guarded >= 1, 'проверка не нашла push после опустошения — тест потерял смысл')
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
  assert.match(handler, /accessStore\.isDemo \|\| !settingsStore\.autoBackup/)
  assert.match(handler, /saveAutoBackup\(\)/)
})
