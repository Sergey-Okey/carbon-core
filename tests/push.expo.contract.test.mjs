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

test('expo-subscribe requires a bearer session before any storage work', async () => {
  const src = await read('server/api/push/expo-subscribe.post.ts')
  assert.match(src, /requireCloudRuntime\(\)/)
  assert.match(src, /readOAuthSession\(event\)/)
  assert.match(src, /if \(!session\?\.id\)/)
  assert.match(src, /statusCode: 401/)
  assert.match(src, /isDatabaseConfigured\(\)/)
  assert.match(src, /statusCode: 503/)
  assert.ok(
    src.indexOf('readOAuthSession(event)') < src.indexOf('addPushDevice('),
    'проверка сессии предшествует записи',
  )
  assert.doesNotMatch(src, /getRequestIP|x-forwarded-for/i, 'IP берёт на себя rateLimit')
})

test('expo-subscribe enforces its own rate limit scope', async () => {
  const src = await read('server/api/push/expo-subscribe.post.ts')
  assert.match(src, /enforceRateLimit\(event, `push:expo-subscribe:\$\{session\.id\}`, 10, 60_000\)/)
  const unsubscribe = await read('server/api/push/expo-unsubscribe.post.ts')
  assert.match(unsubscribe, /enforceRateLimit\(event, `push:expo-unsubscribe:\$\{session\.id\}`, 10, 60_000\)/)
  assert.ok(
    src.indexOf('enforceRateLimit(') < src.indexOf('addPushDevice('),
    'лимит считается до дорогой операции',
  )
})

test('expo-subscribe accepts only the contract token shape and platform', async () => {
  const src = await read('server/api/push/expo-subscribe.post.ts')
  assert.match(src, /const TOKEN_MAX = 256/)
  assert.match(src, /token\.length > TOKEN_MAX/)
  assert.match(src, /const PLATFORMS = new Set\(\['ios', 'android'\]\)/)
  assert.match(src, /PLATFORMS\.has\(platform\)/)
  assert.match(src, /addPushDevice\(session\.id, token, platform\)/)

  const literal = src.match(/const TOKEN_SHAPE = (\/[^\n]+\/)\n/)
  assert.ok(literal, 'нет литерала TOKEN_SHAPE')
  const shape = new RegExp(literal[1].slice(1, -1))
  for (const good of [
    'ExponentPushToken[abc123_-XYZ]',
    'ExpoPushToken[abc123]',
    `ExponentPushToken[${'a'.repeat(237)}]`,
  ]) {
    assert.ok(shape.test(good), `валидный токен отвергнут: ${good.slice(0, 40)}`)
    assert.ok(good.length <= 256)
  }
  for (const bad of [
    '',
    'ExponentPushToken[]',
    'ExpoPushToken[ab c]',
    'ExpoPushToken[ab.c]',
    'exponentpushtoken[abc]',
    'ExponentPushToken[abc]extra',
    'prefixExpoPushToken[abc]',
    'ExponentPushToken[abc',
    `ExponentPushToken[${'a'.repeat(238)}]`,
  ]) {
    assert.ok(!shape.test(bad) || bad.length > 256, `невалидный токен принят: ${bad.slice(0, 40)}`)
  }
})

test('expo-subscribe answers 204 and fails closed on storage errors', async () => {
  const src = await read('server/api/push/expo-subscribe.post.ts')
  assert.match(src, /setResponseStatus\(event, 204\)/)
  assert.match(src, /return null/)
  assert.match(src, /catch \{\s*stored = false\s*\}/)
  assert.match(src, /if \(!stored\)/)
  assert.match(src, /statusCode: 503, statusMessage: 'Could not store push device'/)
})

test('expo-unsubscribe removes only the caller record and answers 204', async () => {
  const src = await read('server/api/push/expo-unsubscribe.post.ts')
  assert.match(src, /requireCloudRuntime\(\)/)
  assert.match(src, /if \(!session\?\.id\)/)
  assert.match(src, /statusCode: 401/)
  assert.match(src, /removePushDevice\(session\.id, target\)/)
  assert.doesNotMatch(src, /dropPushDeviceByToken/, 'нельзя удалять чужую запись по одному токену')
  assert.match(src, /const TOKEN_MAX = 256/)
  assert.match(src, /target\.length > TOKEN_MAX/)
  assert.match(src, /setResponseStatus\(event, 204\)/)
  assert.match(src, /return null/)
  assert.match(src, /statusCode: 503, statusMessage: 'Could not remove push device'/)
  assert.doesNotMatch(src, /getRequestIP|x-forwarded-for/i)
})

test('expo sender posts to the Expo Push API in chunks of 100 with a timeout', async () => {
  const src = await read('server/utils/expoPush.ts')
  assert.match(src, /const EXPO_SEND_URL = 'https:\/\/exp\.host\/--\/api\/v2\/push\/send'/)
  assert.match(src, /const CHUNK_SIZE = 100/)
  assert.match(src, /tokens\.slice\(start, start \+ CHUNK_SIZE\)/)
  assert.match(src, /start \+= CHUNK_SIZE/)
  assert.match(src, /method: 'POST'/)
  assert.match(src, /'content-type': 'application\/json'/)
  assert.match(src, /AbortSignal\.timeout\(sendTimeoutMs\)/)
  assert.match(src, /const sendTimeoutMs = envInt\('EXPO_PUSH_TIMEOUT_MS', 8_000\)/)
  assert.match(src, /const ttlSeconds = envInt\('EXPO_PUSH_TTL_SECONDS', 3_600\)/)
})

test('DeviceNotRegistered tickets drop the stored token', async () => {
  const src = await read('server/utils/expoPush.ts')
  assert.match(src, /ticket\?\.details\?\.error === 'DeviceNotRegistered'/)
  assert.match(src, /dropPushDeviceByToken\(chunk\[index\]\)/)
  assert.match(src, /summary\.dropped \+= 1/)
  assert.match(src, /ticket\?\.status === 'ok'/)
  assert.match(src, /summary\.sent \+= 1/)
  assert.match(src, /summary\.failed \+= 1/)
})

test('expo copy goes through the same presentation policy as VAPID', async () => {
  const src = await read('server/utils/expoPush.ts')
  assert.match(src, /pushPresentationFor\(options\.kind, options\.title, options\.body\)/)
  assert.match(src, /presentation\.title\.slice\(0, TITLE_MAX\)/)
  assert.match(src, /presentation\.body\.slice\(0, BODY_MAX\)/)
  assert.match(src, /tag: presentation\.tag/)
  assert.match(src, /const TITLE_MAX = 160/)
  assert.match(src, /const BODY_MAX = 400/)
  const messages = src.match(/const messages = chunk\.map\(\(token\) => \(\{[\s\S]*?\}\)\)/)
  assert.ok(messages, 'сообщения собираются из чанка токенов')
  assert.match(messages[0], /to: token/)
  assert.match(messages[0], /\btitle,/)
  assert.match(messages[0], /\bbody,/)
  assert.ok(!messages[0].includes('options.body'), 'сырой текст напоминания не уходит в Expo')
  assert.ok(!messages[0].includes('process.env'), 'пейлоад не знает про секреты')
})

test('expo channel never throws into the web channel or the trigger request', async () => {
  const src = await read('server/utils/expoPush.ts')
  const send = funcBody(src, 'sendExpoPushSignal')
  assert.match(send, /try \{\s*tokens = await listPushDeviceTokens\(owner\)\s*\} catch \{\s*return summary\s*\}/)
  assert.match(send, /catch \{\s*summary\.failed \+= chunk\.length\s*continue\s*\}/)
  assert.match(send, /markPushSent\(options\.notificationId\)\.catch\(\(\) => false\)/)
  assert.match(send, /dropPushDeviceByToken\(chunk\[index\]\)\.catch\(\(\) => false\)/)
  assert.match(send, /if \(!response\.ok\)/)
})

test('expo access token is optional and comes only from the environment', async () => {
  const src = await read('server/utils/expoPush.ts')
  assert.match(src, /process\.env\.EXPO_PUSH_ACCESS_TOKEN/)
  assert.match(src, /accessToken \? \{ authorization: `Bearer \$\{accessToken\}` \} : \{\}/)
  assert.doesNotMatch(src, /Bearer [A-Za-z0-9_-]{20,}/, 'никаких захардкоженных токенов')
})

test('sendBudgetedPush sends VAPID and Expo side by side and keeps the budget order', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const budget = funcBody(storage, 'sendBudgetedPush')
  assert.match(budget, /await import\('\.\/expoPush'\)/)
  assert.match(budget, /sendExpoPushSignal\(owner, unread, pushOptions\)/)
  assert.match(budget, /sendPushSignal\(owner, unread, pushOptions\)/)
  assert.ok(budget.indexOf('decidePush(') < budget.indexOf('sendPushSignal('))
  assert.ok(budget.indexOf('sendPushSignal(') < budget.indexOf('sendExpoPushSignal('))
  assert.ok(budget.indexOf('sendExpoPushSignal(') < budget.indexOf('recordPushSent('))
  assert.equal((storage.match(/sendPushSignal\(/g) || []).length, 1, 'VAPID остался единственным веб-каналом')
  assert.equal((storage.match(/sendExpoPushSignal\(/g) || []).length, 1, 'Expo вызывается только из бюджета')
})