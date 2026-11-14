import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

const funcBody = (src, name) => {
  const match = src.match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}`))
  assert.ok(match, `в исходнике нет функции ${name}`)
  return match[0]
}

// Колонки, по которым таблица хранит данные пользователя. Новая таблица с любой
// из них обязана попасть в каскад deleteAccount, иначе этот тест падает.
const LINK_COLUMNS = ['user_id', 'owner_id', 'requester_id', 'addressee_id', 'email']

async function scanUserTables() {
  const dir = join(root, 'server', 'utils')
  const files = (await readdir(dir)).filter((file) => file.endsWith('.ts'))
  const createRe = /CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\)\s*`/g
  const tables = new Map()
  for (const file of files) {
    const src = await read(join('server', 'utils', file))
    for (const match of src.matchAll(createRe)) {
      const [, name, body] = match
      const links = new Set()
      for (const column of LINK_COLUMNS) {
        if (new RegExp(`^\\s*${column}\\s`, 'm').test(body)) links.add(column)
      }
      if (!links.size) continue
      const merged = tables.get(name) || new Set()
      for (const link of links) merged.add(link)
      tables.set(name, merged)
    }
  }
  return tables
}

const KNOWN_CHILD_TABLES = [
  'cof_sync_state',
  'cof_user_backups',
  'cof_shared_boards',
  'cof_shared_board_members',
  'cof_friendships',
  'cof_board_presence',
  'cof_notifications',
  'cof_push_subscriptions',
  'cof_push_devices',
  'cof_notification_rules',
  'cof_reminders',
  'cof_ai_chats',
  'cof_ai_messages',
  'cof_ai_memory',
  'cof_pending_registrations',
  'cof_password_reset_tokens',
  'cof_subscriptions',
]

test('schema scan finds every user-linked table and no false positives', async () => {
  const tables = await scanUserTables()
  for (const name of KNOWN_CHILD_TABLES) {
    assert.ok(tables.has(name), `скан схемы не нашёл пользовательскую таблицу ${name}`)
  }
  assert.ok(tables.has('cof_users'), 'скан схемы не нашёл cof_users')
  assert.ok(!tables.has('cof_admins'), 'cof_admins не связан с аккаунтами и не должен попадать в каскад')
  assert.ok(!tables.has('cof_reviews'), 'cof_reviews публичные и не должны попадать в каскад')
  assert.deepEqual([...tables.get('cof_push_devices')], ['user_id'])
  assert.deepEqual([...tables.get('cof_shared_boards')], ['owner_id'])
  assert.deepEqual([...tables.get('cof_subscriptions')], ['email'])
  assert.deepEqual([...tables.get('cof_friendships')].sort(), ['addressee_id', 'requester_id'])
})

test('deleteAccount erases every user-linked table from the schema', async () => {
  const tables = await scanUserTables()
  const auth = await read('server/utils/authStorage.ts')
  const ai = await read('server/utils/aiMemory.ts')
  const remove = funcBody(auth, 'deleteAccount')
  const aiRemove = funcBody(ai, 'deleteAllAiData')
  assert.match(remove, /await deleteAllAiData\(id\)/, 'AI-данные удаляются через deleteAllAiData')

  const deleted = new Set([...remove.matchAll(/DELETE FROM (\w+)/g)].map((m) => m[1]))
  const aiDeleted = new Set([...aiRemove.matchAll(/DELETE FROM (\w+)/g)].map((m) => m[1]))
  const covered = new Set([...deleted, ...aiDeleted])

  for (const name of tables.keys()) {
    if (name === 'cof_users') continue
    assert.ok(
      covered.has(name),
      `таблица ${name} хранит данные пользователя, но каскад deleteAccount её не чистит`,
    )
  }
  for (const name of covered) {
    assert.ok(
      name === 'cof_users' || tables.has(name),
      `каскад удаляет ${name}, которой нет среди пользовательских таблиц схемы`,
    )
  }
})

test('cascade deletes children before parents and the account row last', async () => {
  const auth = await read('server/utils/authStorage.ts')
  const ai = await read('server/utils/aiMemory.ts')
  const remove = funcBody(auth, 'deleteAccount')
  const aiRemove = funcBody(ai, 'deleteAllAiData')

  const at = (table) => {
    const index = remove.indexOf(`DELETE FROM ${table}`)
    assert.ok(index > -1, `в deleteAccount нет DELETE FROM ${table}`)
    return index
  }
  const usersAt = at('cof_users')
  for (const match of remove.matchAll(/DELETE FROM (\w+)/g)) {
    if (match[1] === 'cof_users') continue
    assert.ok(match.index < usersAt, `${match[1]} удаляется после cof_users`)
  }
  assert.ok(remove.indexOf('deleteAllAiData(id)') < usersAt, 'AI-данные удаляются после cof_users')
  assert.ok(at('cof_shared_board_members') < at('cof_shared_boards'), 'участники досок удаляются после досок')
  assert.ok(at('cof_board_presence') < at('cof_shared_boards'), 'presence удаляется после досок')

  const messagesAt = aiRemove.indexOf('DELETE FROM cof_ai_messages')
  const chatsAt = aiRemove.indexOf('DELETE FROM cof_ai_chats')
  assert.ok(messagesAt > -1 && chatsAt > -1 && messagesAt < chatsAt, 'AI-сообщения удаляются после чатов')
})

test('email-keyed tables are erased by the account email looked up before deletion', async () => {
  const auth = await read('server/utils/authStorage.ts')
  const remove = funcBody(auth, 'deleteAccount')
  const lookupAt = remove.indexOf('SELECT email FROM cof_users WHERE id = ${id}')
  assert.ok(lookupAt > -1, 'deleteAccount не читает email аккаунта до удаления')
  assert.match(remove, /\.toLowerCase\(\)/, 'email нормализуется перед поиском по email-таблицам')
  for (const table of ['cof_pending_registrations', 'cof_subscriptions']) {
    const deleteAt = remove.indexOf(`DELETE FROM ${table} WHERE email = \${email}`)
    assert.ok(deleteAt > lookupAt, `${table} чистится по email после чтения email аккаунта`)
  }
  assert.match(
    remove,
    /DELETE FROM cof_friendships WHERE requester_id = \$\{id\} OR addressee_id = \$\{id\}/,
    'дружба удаляется с обеих сторон',
  )
})

test('cascade ensures the full lazy schema before deleting', async () => {
  const auth = await read('server/utils/authStorage.ts')
  const remove = funcBody(auth, 'deleteAccount')
  assert.match(remove, /await ensureAllSchemas\(\)/, 'нет ensureAllSchemas: ленивые таблицы могут не существовать')
  assert.match(remove, /await ensureEmailVerificationTable\(sql\)/)
  assert.match(remove, /await ensurePasswordResetTable\(sql\)/)
  assert.match(remove, /await ensureSubscriptionsTable\(sql\)/)
  const subscriptions = await read('server/utils/subscriptionStorage.ts')
  assert.match(subscriptions, /export async function ensureSubscriptionsTable\(/)
})

test('cascade queries stay parameterized without string building', async () => {
  const auth = await read('server/utils/authStorage.ts')
  const remove = funcBody(auth, 'deleteAccount')
  assert.doesNotMatch(remove, /sql\s*\(/, 'только tagged-template sql')
  assert.doesNotMatch(remove, /\.query\(/, 'без прямых query')
  assert.doesNotMatch(remove, /'\s*\+\s*(id|email)/, 'без конкатенации')
  assert.doesNotMatch(remove, /(id|email)\s*\+\s*'/, 'без конкатенации')
})