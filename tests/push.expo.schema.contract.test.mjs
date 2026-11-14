import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

const funcBody = (src, name) => {
  const match = src.match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}`))
  assert.ok(match, `в исходнике нет функции ${name}`)
  return match[0]
}

test('cof_push_devices lives in the all-core ensure block with the contract columns', async () => {
  const schema = await read('server/utils/ensureSchema.ts')
  const blockStart = schema.indexOf("ensureSchemaOnce('all-core'")
  assert.ok(blockStart >= 0, 'нет блока ensureSchemaOnce(all-core)')
  const block = schema.slice(blockStart)
  assert.match(block, /await ensurePushDevicesTable\(sql\)/, 'all-core не создаёт таблицу устройств')

  const ensure = funcBody(schema, 'ensurePushDevicesTable')
  assert.match(ensure, /CREATE TABLE IF NOT EXISTS cof_push_devices \(/)
  assert.match(ensure, /user_id TEXT NOT NULL/)
  assert.match(ensure, /token TEXT NOT NULL UNIQUE/)
  assert.match(ensure, /platform TEXT NOT NULL/)
  assert.match(ensure, /CHECK \(platform IN \('ios', 'android'\)\)/)
  assert.match(ensure, /created_at TIMESTAMPTZ NOT NULL DEFAULT NOW\(\)/)
  assert.match(ensure, /updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW\(\)/)
  assert.match(ensure, /CREATE INDEX IF NOT EXISTS cof_push_devices_user_idx/)
  assert.match(ensure, /ON cof_push_devices \(user_id\)/)
})

test('device token belongs to one user and rebinds on repeat subscribe', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const add = funcBody(storage, 'addPushDevice')
  assert.match(add, /INSERT INTO cof_push_devices \(user_id, token, platform\)/)
  assert.match(add, /VALUES \(\$\{owner\}, \$\{deviceToken\}, \$\{devicePlatform\}\)/)
  assert.match(add, /ON CONFLICT \(token\) DO UPDATE SET/)
  assert.match(add, /user_id = EXCLUDED\.user_id/)
  assert.match(add, /platform = EXCLUDED\.platform/)
  assert.match(add, /updated_at = NOW\(\)/)
  assert.match(add, /DEVICE_PLATFORMS\.has\(devicePlatform\)/)
  assert.match(storage, /const DEVICE_PLATFORMS = new Set<string>\(\['ios', 'android'\]\)/)
  assert.match(storage, /const DEVICE_TOKEN_MAX = 256/)
  assert.match(add, /clampText\(token, DEVICE_TOKEN_MAX\)/)
})

test('device mutators are ownership scoped and readers filter by user id', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  assert.match(
    funcBody(storage, 'removePushDevice'),
    /DELETE FROM cof_push_devices\s+WHERE user_id = \$\{owner\} AND token = \$\{target\}/,
    'removePushDevice обязан удалять только свою запись',
  )
  assert.match(
    funcBody(storage, 'listPushDeviceTokens'),
    /SELECT token\s+FROM cof_push_devices\s+WHERE user_id = \$\{owner\}/,
  )
  assert.match(
    funcBody(storage, 'dropPushDeviceByToken'),
    /DELETE FROM cof_push_devices\s+WHERE token = \$\{target\}/,
    'просроченный токен снимается по токену после ответа Expo',
  )
})

test('device queries stay parameterized without string building', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  for (const name of ['addPushDevice', 'removePushDevice', 'listPushDeviceTokens', 'dropPushDeviceByToken']) {
    const body = funcBody(storage, name)
    assert.doesNotMatch(body, /sql\s*\(/, `${name}: только tagged-template sql`)
    assert.doesNotMatch(body, /\.query\(/, `${name}: без прямых query`)
    assert.doesNotMatch(body, /'\s*\+\s*(owner|target|deviceToken)/, `${name}: без конкатенации`)
    assert.doesNotMatch(body, /(owner|target|deviceToken)\s*\+\s*'/, `${name}: без конкатенации`)
  }
})

test('account deletion erases device tokens together with the account', async () => {
  const auth = await read('server/utils/authStorage.ts')
  assert.match(auth, /import \{[^}]*ensurePushDevicesTable[^}]*\} from '\.\/ensureSchema'/)
  const remove = funcBody(auth, 'deleteAccount')
  const ensureAt = remove.indexOf('ensurePushDevicesTable(sql)')
  const deleteAt = remove.indexOf('DELETE FROM cof_push_devices WHERE user_id = ${id}')
  const userAt = remove.indexOf('DELETE FROM cof_users WHERE id = ${id}')
  assert.ok(ensureAt > -1, 'deleteAccount не гарантирует таблицу устройств')
  assert.ok(deleteAt > ensureAt, 'очистка токенов идёт после ensure таблицы')
  assert.ok(userAt > deleteAt, 'токены устройств удаляются до удаления аккаунта')
})