import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

const storeFunc = (src, name) => {
  const match = src.match(
    new RegExp(`(async )?function ${name}\\([\\s\\S]*?\\n    \\}`),
  )
  assert.ok(match, `в сторе нет функции ${name}`)
  return match[0]
}

const panelFunc = (src, name) => {
  const match = src.match(new RegExp(`(async )?function ${name}\\([\\s\\S]*?\\n\\}`))
  assert.ok(match, `нет функции ${name}`)
  return match[0]
}

test('cloud mode is resolved through the existing auth store mechanism', async () => {
  const store = await read('stores/notifications.store.ts')
  assert.match(store, /from '~\/stores\/auth\.store'/)
  const guard = storeFunc(store, 'isCloudMode')
  assert.match(guard, /authMode !== 'local'/)
  assert.match(guard, /auth\.isAuthenticated/)
  assert.match(guard, /import\.meta\.client/)
})

test('every cloud call in the store is gated by the local-mode guard', async () => {
  const store = await read('stores/notifications.store.ts')
  const fetchSites = store.match(/\$fetch\(/g) || []
  assert.ok(fetchSites.length >= 3, 'ожидается запрос к ленте, отметке и удалению')

  for (const name of ['refreshInbox', 'postRead', 'deleteFeedItem', 'deleteFeedAll']) {
    const body = storeFunc(store, name)
    assert.match(body, /if \(!isCloudMode\(\)\) return/, `${name} без защиты локального режима`)
  }

  const fetchBodies = ['refreshInbox', 'postRead', 'deleteFeedItem', 'deleteFeedAll']
    .map((name) => storeFunc(store, name))
    .join('\n')
  const fetchCount = (fetchBodies.match(/\$fetch\(/g) || []).length
  assert.equal(fetchCount, fetchSites.length, 'вне защищённых функций не должно быть запросов')
})

test('no feed polling timers live in the store', async () => {
  const store = await read('stores/notifications.store.ts')
  assert.doesNotMatch(store, /setInterval/, 'лента не поллитится по таймеру')
  assert.doesNotMatch(storeFunc(store, 'refreshInbox'), /setTimeout/)
  assert.doesNotMatch(storeFunc(store, 'postRead'), /setTimeout/)
})

test('mark-read travels through the notifications read endpoint', async () => {
  const store = await read('stores/notifications.store.ts')
  const post = storeFunc(store, 'postRead')
  assert.match(post, /\$fetch\('\/api\/notifications\/read'/)
  assert.match(post, /method: 'POST'/)

  assert.match(storeFunc(store, 'markRead'), /void postRead\(\{ ids: \[id\] \}\)/)
  assert.match(storeFunc(store, 'markAllRead'), /void postRead\(\{ all: true \}\)/)
})

test('removal and clearing hit the delete endpoint', async () => {
  const store = await read('stores/notifications.store.ts')
  const one = storeFunc(store, 'deleteFeedItem')
  assert.match(one, /\$fetch\('\/api\/notifications'/)
  assert.match(one, /method: 'DELETE'/)
  assert.match(one, /query: \{ id \}/)

  const all = storeFunc(store, 'deleteFeedAll')
  assert.match(all, /\$fetch\('\/api\/notifications'/)
  assert.match(all, /method: 'DELETE'/)

  assert.match(storeFunc(store, 'removeInboxItem'), /void deleteFeedItem\(id\)/)
  assert.match(storeFunc(store, 'clearInbox'), /void deleteFeedAll\(\)/)
})

test('server errors stay silent in the interface', async () => {
  const store = await read('stores/notifications.store.ts')
  for (const name of ['refreshInbox', 'postRead', 'deleteFeedItem', 'deleteFeedAll']) {
    const body = storeFunc(store, name)
    assert.match(body, /browserLog\.warn/, `${name} обязан логировать ошибку без throw`)
    assert.doesNotMatch(body, /throw /, `${name} не должен бросать ошибку в UI`)
  }
})

test('local persistence keeps only the local inbox', async () => {
  const store = await read('stores/notifications.store.ts')
  assert.match(store, /key: 'carbon-notifications'/)
  assert.match(store, /pick: \['inbox'\]/)
  assert.doesNotMatch(store, /pick: \[[^\]]*feed/)
})

test('history and unread switch to the server feed only in cloud mode', async () => {
  const store = await read('stores/notifications.store.ts')
  const history = store.match(/const history = computed[\s\S]*?\n    \)/)
  assert.ok(history, 'нет computed history')
  assert.match(history[0], /isCloudMode\(\) \? feed\.value : inbox\.value/)

  const unread = store.match(/const unreadCount = computed\([\s\S]*?\n    \)/)
  assert.ok(unread, 'нет computed unreadCount')
  assert.match(unread[0], /isCloudMode\(\) \? serverUnread\.value/)

  const composable = await read('composables/useNotification.ts')
  assert.match(composable, /notificationHistory: history/)
  assert.match(composable, /historyLoading: feedLoading/)
  assert.match(composable, /refreshHistory: store\.refreshInbox/)
})

test('the panel pulls the feed on open and after state-changing actions', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  const toggle = panelFunc(panel, 'togglePanel')
  const openIndex = toggle.indexOf('isOpen.value = next')
  const refreshIndex = toggle.indexOf('await refreshHistory()')
  const readIndex = toggle.indexOf('markAllRead()')
  assert.ok(openIndex >= 0 && refreshIndex > openIndex, 'нет загрузки ленты при открытии')
  assert.ok(readIndex > refreshIndex, 'markAllRead обязан идти после загрузки ленты')

  assert.match(panel, /@click\.stop="togglePanel"/)
  for (const name of ['acceptFromNotice', 'declineFromNotice', 'openBoardFromNotice']) {
    assert.match(panelFunc(panel, name), /await refreshHistory\(\)/, `${name} не обновляет ленту`)
  }
})

test('the panel renders a loading state without touching the mobile geometry', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.match(panel, /v-if="historyLoading && !totalCount"/)
  assert.match(panel, /<AppSpinner shape="circle" label="Загрузка уведомлений" \/>/)
  assert.match(panel, /v-else-if="totalCount"/)
  assert.match(panel, /<EmptyState\r?\n            v-else/)
  assert.match(panel, /border-radius: 0 0 var\(--radius-agent\) var\(--radius-agent\);/)
})

test('the push channel is fired only from the settings toggle click', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const toggle = panelFunc(settings, 'toggleNotifications')
  assert.match(toggle, /pushChannel\.enable\(\)/)
  assert.match(toggle, /pushChannel\.disable\(\)/)

  const withoutToggle = settings.replace(toggle, '')
  assert.doesNotMatch(withoutToggle, /\.enable\(\)/, 'канал включается только по действию пользователя')
  assert.doesNotMatch(withoutToggle, /\.disable\(\)/, 'канал выключается только по действию пользователя')

  const mounted = settings.match(/onMounted\(\(\) => \{[\s\S]*?\n\}\)/)
  assert.ok(mounted, 'нет onMounted в настройках')
  assert.doesNotMatch(mounted[0], /pushChannel/)
  assert.match(panelFunc(settings, 'detectPushState'), /getSubscription\(\)/)
})

test('the notifications switch is glued to settings.notificationsEnabled', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const on = settings.match(/const notificationsOn = computed\([\s\S]*?\n\)/)
  assert.ok(on, 'нет computed notificationsOn')
  assert.match(on[0], /settingsStore\.notificationsEnabled/)
  assert.match(on[0], /pushActive\.value/)

  const toggle = panelFunc(settings, 'toggleNotifications')
  assert.match(toggle, /settingsStore\.setNotificationsEnabled\(checked\)/)

  assert.match(settings, /:model-value="notificationsOn"/)
  assert.match(settings, /@update:model-value="toggleNotifications"/)
  assert.doesNotMatch(
    settings,
    /:model-value="settingsStore\.notificationsEnabled"/,
    'второго тумблера уведомлений быть не должно',
  )
  assert.equal(
    (settings.match(/:model-value="notificationsOn"/g) || []).length,
    1,
    'рубильник уведомлений должен быть единственный',
  )
})

test('the unread signal subscription is cloud-only and unsubscribes on unmount', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.match(panel, /\.onSignal\(handlePushSignal\)/)

  const start = panelFunc(panel, 'startPushSignal')
  assert.match(start, /isCloudMode\(\)/, 'в локальном режиме подписки быть не должно')
  assert.doesNotMatch(start, /\.enable\(|\.disable\(/, 'подписка не управляет push-каналом')

  const unmount = panel.match(/onBeforeUnmount\(\(\) => \{[\s\S]*?\n\}\)/)
  assert.ok(unmount, 'нет onBeforeUnmount в панели')
  assert.match(unmount[0], /stopPushSignal\?\.\(\)/, 'подписка не от unsubscribe при выгрузке')
})

test('the push signal changes only the unread number', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  const handler = panelFunc(panel, 'handlePushSignal')
  assert.match(handler, /applyUnreadSignal\(signal\.unread\)/)
  assert.match(handler, /if \(isOpen\.value\) void refreshHistory\(\)/)
  assert.doesNotMatch(handler, /markRead|markAllRead/, 'сигнал не отмечает прочитанное')
  assert.doesNotMatch(handler, /feed\.value|inbox\.value/, 'сигнал не правит ленту руками')

  const store = await read('stores/notifications.store.ts')
  const apply = storeFunc(store, 'applyUnreadSignal')
  assert.match(apply, /serverUnread\.value = unread/)
  assert.doesNotMatch(apply, /markRead|postRead|feed\.value/, 'signal-обработчик стора трогает только число')
  assert.doesNotMatch(apply, /\$fetch\(/)
})

test('the live counter never opens or closes the push channel anywhere', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.doesNotMatch(panel, /\.enable\(\)|\.disable\(\)/, 'панель не дёргает канал')

  const composable = await read('composables/useNotification.ts')
  assert.doesNotMatch(composable, /pushChannel|onSignal/, 'композабл не знает про канал')

  const settings = await read('components/settings/SettingsPanel.vue')
  const toggle = panelFunc(settings, 'toggleNotifications')
  assert.doesNotMatch(settings.replace(toggle, ''), /\.enable\(\)|\.disable\(\)/)
})

test('failed unsubscribe restores the previous toggle state instead of lying off', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const toggle = panelFunc(settings, 'toggleNotifications')
  const disableTail = toggle.slice(toggle.indexOf('pushChannel.disable()'))
  assert.match(
    disableTail,
    /if \(!result\.ok\) \{[\s\S]*?setNotificationsEnabled\(previousEnabled\)[\s\S]*?pushActive\.value = previousActive/,
    'при отказе отписки тумблер обязан вернуться к прежнему состоянию',
  )
  assert.doesNotMatch(disableTail, /pushActive\.value = false\s*\n\s*if \(!result\.ok\)/)
})

test('final push copy from the editor is set verbatim', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  assert.match(settings, /<em>События в приложении и push на это устройство<\/em>/)
  assert.match(settings, /'Браузер блокирует push — разрешите уведомления в настройках сайта'/)
  assert.match(settings, /'Push сейчас недоступен — попробуйте позже'/)
  assert.match(settings, /'Не удалось отключить push на этом устройстве — попробуйте ещё раз'/)
  assert.match(settings, /'Браузер не поддерживает push-уведомления'/, 'unsupported не менялся')
  assert.match(settings, /'Push-уведомления включены'/, 'успех не менялся')

  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.match(panel, /label="Загрузка уведомлений"/)
  assert.match(panel, /description="Пока нет уведомлений"/, 'пустое состояние не менялось')
})
