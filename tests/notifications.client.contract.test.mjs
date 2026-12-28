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

const bannerFunc = (src, name) => {
  const match = src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`))
  assert.ok(match, `в баннере нет функции ${name}`)
  return match[0]
}

const indexOfOrFailish = (haystack, needle) => {
  const index = haystack.indexOf(needle)
  assert.notEqual(index, -1, `нет «${needle}»`)
  return index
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
  assert.ok(fetchSites.length >= 5, 'ожидается запрос к ленте, отметке, удалению, сиду и глушению правил')

  for (const name of ['refreshInbox', 'postRead', 'deleteFeedItem', 'deleteFeedAll', 'seedReminderRules', 'muteReminderRules']) {
    const body = storeFunc(store, name)
    assert.match(body, /if \(!isCloudMode\(\)\) return/, `${name} без защиты локального режима`)
  }

  const fetchBodies = ['refreshInbox', 'postRead', 'deleteFeedItem', 'deleteFeedAll', 'seedReminderRules', 'muteReminderRules']
    .map((name) => storeFunc(store, name))
    .join('\n')
  const fetchCount = (fetchBodies.match(/\$fetch\(/g) || []).length
  assert.equal(fetchCount, fetchSites.length, 'вне защищённых функций не должно быть запросов')
})

test('no feed polling timers live in the store', async () => {
  const store = await read('stores/notifications.store.ts')
  assert.doesNotMatch(storeFunc(store, 'refreshInbox'), /setInterval/)
  assert.doesNotMatch(storeFunc(store, 'refreshInbox'), /setTimeout/)
  assert.doesNotMatch(storeFunc(store, 'postRead'), /setTimeout/)
  assert.match(store, /window\.setInterval\(\(\) => \{\s*\n\s*fireDueReminders\(\)/, 'таймер только у напоминаний')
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
  for (const name of ['refreshInbox', 'postRead', 'deleteFeedItem', 'deleteFeedAll', 'seedReminderRules', 'muteReminderRules']) {
    const body = storeFunc(store, name)
    assert.match(body, /browserLog\.warn/, `${name} обязан логировать ошибку без throw`)
    assert.doesNotMatch(body, /throw /, `${name} не должен бросать ошибку в UI`)
  }
})

test('local persistence keeps only the local inbox, reminders and the seed marker', async () => {
  const store = await read('stores/notifications.store.ts')
  assert.match(store, /key: 'carbon-notifications'/)
  assert.match(store, /pick: \['inbox', 'rulesSeededFor', 'reminders'\]/)
  assert.doesNotMatch(store, /pick: \[[^\]]*feed/)
})

test('reminders schedule, fire and survive a reload', async () => {
  const store = await read('stores/notifications.store.ts')
  assert.match(store, /const reminders = ref<Reminder\[\]>\(\[\]\)/)
  assert.match(store, /const REMINDER_TICK_MS = 30_000/)

  const schedule = storeFunc(store, 'scheduleReminder')
  assert.match(schedule, /text\.trim\(\)/)
  assert.match(schedule, /Math\.round\(input\.at\)/)
  assert.match(schedule, /reminders\.value = \[\.\.\.reminders\.value, reminder\]\.sort/)

  const fire = storeFunc(store, 'fireDueReminders')
  assert.match(fire, /reminders\.value\.filter\(\(item\) => item\.at <= now\)/)
  assert.match(fire, /Пропущенное напоминание/)
  assert.match(fire, /toast\(\{/, 'напоминание — тост, а не запись в истории')
  assert.doesNotMatch(fire, /important: true/, 'напоминание больше не поднимает важность')
  assert.doesNotMatch(fire, /\bpush\(\{/, 'напоминание не пишется в историю')

  const start = storeFunc(store, 'startReminderTicker')
  assert.match(start, /window\.setInterval/)
  assert.match(store, /state\.startReminderTicker\(\)/)
  assert.match(store, /state\.reminders = \(Array\.isArray\(state\.reminders\)/)
})

test('history and unread switch to the server feed only in cloud mode', async () => {
  const store = await read('stores/notifications.store.ts')
  const history = store.match(/const history = computed[\s\S]*?\n {4}\)/)
  assert.ok(history, 'нет computed history')
  assert.match(history[0], /isCloudMode\(\) \? feed\.value : inbox\.value/)

  const unread = store.match(/const unreadCount = computed\([\s\S]*?\n {4}\)/)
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
  assert.ok(openIndex >= 0 && refreshIndex > openIndex, 'нет загрузки ленты при открытии')
  assert.doesNotMatch(toggle, /markAllRead|markRead/, 'окно не помечает непросмотренное прочитанным')
  assert.match(panel, /@click="markAllRead"/)
  assert.match(panel, /groupInboxNotifications\(notificationHistory.value\)/)

  assert.match(panel, /@click\.stop="togglePanel"/)
  for (const name of ['acceptFromNotice', 'declineFromNotice', 'openBoardFromNotice']) {
    assert.match(panelFunc(panel, name), /await refreshHistory\(\)/, `${name} не обновляет ленту`)
  }
})

test('the panel renders a loading state while the mobile sheet opens from the top', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.match(panel, /v-if="historyLoading && !totalCount"/)
  assert.match(panel, /class="panel-state panel-state--loading"/)
  assert.match(panel, /v-for="row in SKELETON_ROWS"/)
  assert.match(panel, /class="panel-state__row"/)
  assert.match(panel, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?panel-state--loading :deep\(\.skeleton\) \{\s*animation: none;/)
  assert.match(panel, /v-else-if="totalCount"/)
  assert.match(panel, /<EmptyState\r?\n {12}v-else/)
  assert.match(panel, /inset-block-start: var\(--header-sheet-offset\);\s*inset-block-end: auto;\s*inset-inline: var\(--popover-safe-left\) var\(--popover-safe-right\);/)
  assert.match(panel, /max-block-size: min\(78dvh, max\(0px, calc\(100dvh - var\(--header-sheet-offset\) - var\(--popover-safe-bottom\)\)\)\);/)
  assert.match(panel, /border-radius: var\(--radius-lg\);/)
  assert.match(panel, /:aria-modal="mobile \|\| undefined"/)
  assert.match(panel, /@keydown\.tab="keepMobileFocus"/)
  assert.match(panel, /@keydown\.esc\.stop\.prevent="closeAndRestoreFocus"/)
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

test('the push signal refreshes the feed without duplicating an OS notification', async () => {
  const panel = await read('components/base/header/NotificationCenter.vue')
  const handler = panelFunc(panel, 'handlePushSignal')
  assert.doesNotMatch(handler, /applyUnreadSignal|signal\.unread/, 'непривязанный push не меняет счётчик чужого аккаунта')
  assert.match(handler, /void refreshHistory\(\)/, 'лента обновляется и при закрытой панели')
  assert.doesNotMatch(handler, /if \(isOpen\.value\)/, 'обновление не зависит от открытой панели')
  assert.doesNotMatch(handler, /pushNotification|toast\(/, 'системное уведомление не дублируется в ленту')
  assert.doesNotMatch(handler, /markRead|markAllRead/, 'сигнал не отмечает прочитанное')

  const store = await read('stores/notifications.store.ts')
  const refresh = storeFunc(store, 'refreshInbox')
  assert.match(refresh, /headers: ownerHeaders\(owner\)/)
  assert.match(refresh, /if \(!current\(\)\) return false/)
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
  assert.match(settings, /<AppSettingsRow label="Получать уведомления" :hint="notificationStatus">/)
  assert.match(settings, /notificationsOn\.value \? 'В приложении и на этом устройстве' : 'На этом устройстве выключены'/)
  assert.match(settings, /'Браузер блокирует push — разрешите уведомления в настройках сайта'/)
  assert.match(settings, /'Push сейчас недоступен — попробуйте позже'/)
  assert.match(settings, /'Не удалось отключить push на этом устройстве — попробуйте ещё раз'/)
  assert.match(settings, /'Браузер не поддерживает push-уведомления'/, 'unsupported не менялся')
  assert.match(settings, /'Push-уведомления включены'/, 'успех не менялся')

  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.match(panel, /label="Загрузка уведомлений"/)
  assert.match(panel, /title="Уведомлений нет"/, 'пустое состояние получило заголовок')
  assert.doesNotMatch(panel, /description="Важные события и напоминания появятся здесь\."/)
})

test('the reminder seed mirrors the owner schedule into the rules endpoint', async () => {
  const store = await read('stores/notifications.store.ts')
  const schedule = store.match(/const reminderRuleSchedule = \[[\s\S]*?\n\]/)
  assert.ok(schedule, 'нет расписания правил напоминаний')
  assert.match(schedule[0], /'daily-plan', atTime: '09:00'/)
  assert.match(schedule[0], /'habit-check', atTime: '20:00', enabled: false/)
  assert.doesNotMatch(schedule[0], /focus-checkin/, 'правило focus-checkin удалено из расписания')
  assert.match(schedule[0], /'weekly-review', atTime: '18:00', weekdayMask: REMINDER_SUNDAY_MASK, enabled: false/)
  assert.doesNotMatch(store, /REMINDER_WEEKDAYS_MASK/, 'маска будних дней осталась без правила')
  assert.match(store, /const REMINDER_SUNDAY_MASK = 1/)

  const seed = storeFunc(store, 'seedReminderRules')
  assert.match(seed, /\$fetch\('\/api\/notifications\/rules'/)
  assert.match(seed, /method: 'PUT'/)
  assert.match(seed, /getBackendFetchOptions\(\)/)
  assert.match(seed, /if \(!isEnabled\(\)\) return/, 'при выключенных уведомлениях правил создавать нельзя')
  assert.match(seed, /useAccessStore\(\)\.isDemo/, 'демо-режим не дёргает правила')
  assert.match(seed, /reminderRuleSchedule\.map/)
  assert.match(store, /Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/)
})

test('the seed fires once per user and never rewrites itself on renders', async () => {
  const store = await read('stores/notifications.store.ts')
  const seed = storeFunc(store, 'seedReminderRules')
  assert.match(seed, /if \(rulesSeededFor\.value === seedKey \|\| rulesSeeding\) return/)
  assert.match(seed, /rulesSeeding = true/)
  assert.match(seed, /rulesSeeding = false/)
  const fetchAt = seed.indexOf('await $fetch')
  const flagAt = seed.indexOf('rulesSeededFor.value = seedKey')
  assert.ok(flagAt > fetchAt, 'флаг ставится только после успешного запроса')
  assert.doesNotMatch(seed, /setInterval/)
})

test('the seed is fired from the settings toggle and from the header load only', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const toggle = panelFunc(settings, 'toggleNotifications')
  assert.match(
    toggle,
    /if \(checked && cloudMode\.value\) void seedReminderRules\(\)/,
    'включённому облачному тумблеру сидим правила',
  )
  assert.match(
    toggle,
    /success\('Push-уведомления включены'\)\s*\n\s*void seedReminderRules\(\)/,
    'успешная подписка на push сидит правила',
  )
  const disableTail = toggle.slice(toggle.indexOf('pushChannel.disable()'))
  assert.doesNotMatch(disableTail, /seedReminderRules/, 'на выключении правила не шлём')

  const panel = await read('components/base/header/NotificationCenter.vue')
  const mounted = panel.match(/onMounted\(\(\) => \{[\s\S]*?\n\}\)/)
  assert.ok(mounted, 'нет onMounted в панели')
  assert.match(mounted[0], /void seedReminderRules\(\)/, 'загрузка приложения дописывает правила')

  const composable = await read('composables/useNotification.ts')
  assert.match(composable, /seedReminderRules: store\.seedReminderRules/)
})

test('the mute mirrors the seed schedule with enabled off and clears the seed marker', async () => {
  const store = await read('stores/notifications.store.ts')
  const mute = storeFunc(store, 'muteReminderRules')
  assert.match(mute, /\$fetch\('\/api\/notifications\/rules'/)
  assert.match(mute, /method: 'PUT'/)
  assert.match(mute, /getBackendFetchOptions\(\)/)
  assert.match(mute, /useAccessStore\(\)\.isDemo/, 'демо-режим не дёргает правила')
  assert.doesNotMatch(mute, /if \(!isEnabled\(\)\) return/, 'глушение не зависит от локального тумблера')
  assert.match(mute, /reminderRuleSchedule\.map/)
  assert.match(mute, /enabled: false/)
  assert.match(mute, /browserLog\.warn/, 'ошибка глушения логируется без throw')
  assert.doesNotMatch(mute, /throw /)

  const seed = storeFunc(store, 'seedReminderRules')
  assert.equal((seed.match(/enabled:/g) || []).length, 0, 'сид идёт по дефолту сервера — enabled: true')
})

test('the mute and the seed share one mutex and the flag cycle closes', async () => {
  const store = await read('stores/notifications.store.ts')
  const mute = storeFunc(store, 'muteReminderRules')
  assert.match(mute, /if \(rulesSeeding\) return/)
  assert.match(mute, /rulesSeeding = true/)
  assert.match(mute, /rulesSeeding = false/)
  assert.match(mute, /cloudOwner\(\)/)
  assert.match(storeFunc(store, 'cloudOwner'), /useAuthStore\(\)\.currentUser\?\.id/)
  assert.match(mute, /headers: ownerHeaders\(userId\)/)

  const fetchAt = mute.indexOf('await $fetch')
  const resetAt = mute.indexOf("rulesSeededFor.value = ''")
  assert.ok(fetchAt >= 0 && resetAt > fetchAt, 'флаг сида сбрасывается только после успешного запроса')

  const seed = storeFunc(store, 'seedReminderRules')
  assert.match(seed, /if \(rulesSeededFor\.value === seedKey \|\| rulesSeeding\) return/)
  assert.doesNotMatch(seed, /rulesSeededFor\.value = ''/, 'сид флаг не сбрасывает, а проставляет')

  assert.match(store, /pick: \['inbox', 'rulesSeededFor', 'reminders'\]/)
})

test('the settings toggle mutes rules only on a successful disable', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const toggle = panelFunc(settings, 'toggleNotifications')

  const guardBranch = toggle.slice(
    toggle.indexOf('if (!pushChannel?.supported || !cloudMode.value)'),
    toggle.indexOf('if (checked) {'),
  )
  assert.match(
    guardBranch,
    /if \(!checked && cloudMode\.value\) void muteReminderRules\(\)/,
    'без push-канала в облаке выключение тоже глушит правила',
  )

  const disableTail = toggle.slice(toggle.indexOf('pushChannel.disable()'))
  assert.match(
    disableTail,
    /pushActive\.value = false\s*\n\s*void muteReminderRules\(\)/,
    'глушим только после успешной отписки, иначе откатанный тумблер заглушит правила',
  )

  const enableBody = toggle.slice(0, toggle.indexOf('pushChannel.disable()'))
  const seedTail = enableBody.slice(enableBody.indexOf('settingsStore.setNotificationsEnabled(false)'))
  assert.doesNotMatch(seedTail, /muteReminderRules/, 'на откате включения правила не глушим')

  const composable = await read('composables/useNotification.ts')
  assert.match(composable, /muteReminderRules: store\.muteReminderRules/)
})

test('the consent panel pins itself after the glass mixin', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')
  const panel = banner.slice(
    indexOfOrFailish(banner, '.consent__panel {'),
    indexOfOrFailish(banner, '.consent__copy {'),
  )
  assert.ok(
    panel.indexOf('@include glass;') < panel.indexOf('position: fixed'),
    'position: fixed обязан идти после @include glass, иначе relative из миксина побеждает',
  )
  assert.match(panel, /inset-block-end: var\(--consent-bottom\)/)
  assert.match(panel, /z-index: calc\(var\(--z-sticky\) \+ 50\)/)
  const measure = bannerFunc(banner, 'measureReserve')
  assert.ok(
    measure.indexOf('publishClearance()') < measure.indexOf("if (props.placement !== 'landing'"),
    'резерв приземления остаётся, а клиренс публикуется всегда',
  )
})

test('the toast stack sits at the bottom on desktop and becomes a full-width top row on mobile', async () => {
  const toast = await read('components/base/ToastContainer.vue')
  assert.match(
    toast,
    /inset-block-end: calc\(\s*max\(var\(--board-dock-end\), var\(--consent-clearance, 0px\)\) \+ var\(--space-2\)/,
    'снизу переживаем док и плашку согласия через существующие токены',
  )
  assert.match(toast, /inset-inline-end: max\(var\(--space-4\), env\(safe-area-inset-right, 0px\)\)/)
  assert.match(toast, /align-items: flex-end/)
  assert.doesNotMatch(toast, /inset-block-start: calc\(env\(safe-area-inset-top, 0px\) \+ 72px\)/)

  const containerMobile = toast.match(/\.toast-container\.toast-container \{[\s\S]*?@include mobile \{([\s\S]*?)\n {2}\}/)
  assert.ok(containerMobile, 'мобильный блок контейнера не найден')
  assert.match(
    containerMobile[1],
    /inset-block-start: var\(\s*--app-main-pad-top,\s*calc\(env\(safe-area-inset-top, 0px\) \+ var\(--space-11\) \+ var\(--space-4\)\)\s*\)/,
    'на мобиле тост отбит от шапки через --app-main-pad-top с fallback для auth/admin, где переменной нет',
  )
  assert.match(containerMobile[1], /inset-block-end: auto/)
  assert.match(containerMobile[1], /inset-inline-start: max\(var\(--space-3\), env\(safe-area-inset-left, 0px\)\)/)
  assert.match(containerMobile[1], /inset-inline-end: max\(var\(--space-3\), env\(safe-area-inset-right, 0px\)\)/)
  assert.match(containerMobile[1], /align-items: stretch/, 'плашки растянуты на всю ширину с общим левым краем')

  const plateMobile = toast.match(/\.toast \{[\s\S]*?@include mobile \{([\s\S]*?)\n {2}\}/)
  assert.ok(plateMobile, 'мобильный блок плашки не найден')
  const plateBase = plateMobile[0].slice(0, plateMobile[0].indexOf('@include mobile'))
  assert.match(toast, /<TimiAvatar v-if="isReminder\(notif\.title\)"/)
  assert.match(plateBase, /align-self: stretch/, 'плашка тянется на всю ширину строки из базового правила')
  assert.match(plateBase, /inline-size: 100%/, 'ширина плашки — 100% ширины строки контейнера')
  assert.match(plateBase, /border-radius: var\(--radius-lg\)/, 'на мобиле строка-сообщение со скруглением панели, не пилюля')
  assert.doesNotMatch(plateMobile[1], /border-radius:/, 'пилюля --radius-full на мобиле убрана')
  assert.match(toast, /\.toast \{[\s\S]*?border-radius: var\(--radius-lg\)/, 'десктоп остаётся скруглённой панелью')
})

test('the pill structures content by meaning and never invents progress', async () => {
  const toast = await read('components/base/ToastContainer.vue')
  assert.match(
    toast,
    /v-if="notif\.title \|\| notif\.state\?\.status \|\| notif\.state\?\.steps\.length"[\s\S]{0,40}class="head"/,
    'шапка рендерится только когда в ней есть что показать — пустую строку над текстом пилюля не рисует',
  )
  assert.match(
    toast,
    /v-if="notif\.title \|\| notif\.state\?\.status" class="title"/,
    'левый слот не рисуется пустым: без заголовка и статуса в нём просто нет содержимого',
  )
  assert.match(
    toast,
    /\{\{ toastTitle\(notif\.title\) \?\? notif\.state\?\.status \}\}/,
    'левый слот шапки берёт заголовок, а без него — статус состояния, и ничего не выдумывает',
  )
  assert.match(toast, /class="message">\{\{ notif\.message \}\}/, 'текст остаётся в каждой плашке')
  assert.match(
    toast,
    /v-if="notif\.state && notif\.state\.steps\.length"/,
    'ряд состояния рендерится только при реальных шагах',
  )
  assert.doesNotMatch(toast, /v-if="notif\.type"/, 'состояние не навешивается на тип плашки')
  assert.match(
    toast,
    /class="head-count"\s*>\s*\{\{ doneCount\(notif\) \}\} из \{\{ notif\.state\.steps\.length \}\}/,
    'счётчик «N из M» считается из переданных шагов и живёт в шапке, а не выдумывается',
  )
  assert.doesNotMatch(
    toast,
    /foot-count/,
    'в футе счётчика больше нет — он переехал в правый слот шапки, иначе дублировался бы',
  )
  assert.match(
    toast,
    /v-if="notif\.title && notif\.state\.status" class="foot"/,
    'фут рендерится только при паре заголовок+статус: вне пары он повторял бы шапку, а без статуса рисовал бы пустую строку',
  )
  assert.match(toast, /aria-live="polite"/)
  assert.match(toast, /role="status"/)
  assert.match(toast, /@click="removeNotification\(notif\.id\)"/)
  assert.match(toast, /@click\.stop="runAction\(notif\)"/)
  assert.match(toast, /\.toast-move \{/)
  assert.match(toast, /z-index: var\(--z-toast\)/)
})

test('the expanded pill stacks head, body and dots like the island mockup', async () => {
  const toast = await read('components/base/ToastContainer.vue')

  const headAt = indexOfOrFailish(toast, 'class="head"')
  const messageAt = indexOfOrFailish(toast, 'class="message"')
  const stateAt = indexOfOrFailish(toast, 'class="state"')
  assert.ok(headAt < messageAt, 'шапка обязана идти первым элементом .copy, до текста')
  assert.ok(messageAt < stateAt, 'блок с точками шагов идёт после текста — три слоя макета')

  assert.match(
    toast,
    /'is-card': cardToastIds\.has\(notif\.id\) \|\| Boolean\(notif\.state && notif\.state\.steps\.length\)/,
    'наличие шагов само раскрывает карточку: однострочное тело с прогрессом всё равно трёхслойное',
  )

  const headBlock = toast.match(/\.head \{([\s\S]*?)\n {2}\}/)
  assert.ok(headBlock, 'блок .head не найден')
  assert.match(headBlock[1], /display: flex/, 'шапка — flex, чтобы слоты легли по краям')
  assert.match(headBlock[1], /justify-content: space-between/, 'метка слева, значение справа — как в макете')
  assert.match(headBlock[1], /gap: var\(--space-2\)/, 'зазор шапки только через токен')

  const headCountBlock = toast.match(/\.head-count \{([\s\S]*?)\n {2}\}/)
  assert.ok(headCountBlock, 'блок .head-count не найден')
  assert.match(headCountBlock[1], /font-size: var\(--text-xs\)/, 'правый слот шапки — мелкий кегль')
  assert.match(headCountBlock[1], /font-weight: var\(--weight-semibold\)/, 'значение читается акцентно')
  assert.match(headCountBlock[1], /color: var\(--color-text-secondary\)/, 'значение вторичное, не перетягивает текст')

  const cardTitleBlock = toast.match(/&\.is-card \.title \{([\s\S]*?)\n {2}\}/)
  assert.ok(cardTitleBlock, 'карточный режим .title не найден')
  assert.match(cardTitleBlock[1], /font-size: var\(--text-sm\)/, 'в карточке заголовок крупнее компактного')
  assert.match(cardTitleBlock[1], /font-weight: var\(--weight-semibold\)/, 'заголовок полужирный')
  assert.match(cardTitleBlock[1], /color: var\(--color-text-primary\)/, 'в карточке заголовок — главный текст')

  const stepsBlock = toast.match(/\.steps \{([\s\S]*?)\n {4}\}/)
  assert.ok(stepsBlock, 'блок .steps не найден')
  assert.match(stepsBlock[1], /display: flex/, 'точки — flex-ряд')
  assert.match(stepsBlock[1], /flex-wrap: wrap/, 'точки переносятся в новый ряд, как матрица из макета')
  assert.match(stepsBlock[1], /row-gap: var\(--space-2\)/, 'межрядный зазор через токен')
  assert.doesNotMatch(
    toast,
    /::before/,
    'коннектор .step + .step::before удалён: он растягивал линию через перенесённый ряд',
  )
})

test('toast and overlays use shared motion tokens and respect reduced motion', async () => {
  const toast = await read('components/base/ToastContainer.vue')
  const ui = await read('assets/styles/mixins.scss')
  const motion = await read('assets/styles/tokens/_motion.scss')
  assert.match(toast, /@include ui-surface-motion\(toast,/)
  assert.match(toast, /--ui-motion-offset: 0 calc\(-1 \* var\(--motion-offset-popover\)\)/)
  assert.match(ui, /@mixin ui-surface-motion/)
  assert.match(ui, /translate: var\(--ui-motion-offset,/)
  assert.match(ui, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?translate: none/)
  assert.match(motion, /--transition-surface-out:/)
  assert.doesNotMatch(toast, /transition: all/)
})

test('the message keeps four lines and the row keeps a single radius', async () => {
  const toast = await read('components/base/ToastContainer.vue')

  const messageBlock = toast.match(/\.message \{([\s\S]*?)\n {2}\}/)
  assert.ok(messageBlock, 'блок .message не найден')
  assert.match(
    messageBlock[1],
    /@include text-clamp\(4\)/,
    'текст обрезается после четырёх строк — раньше половина смысла напоминания пропадала',
  )
  assert.doesNotMatch(
    messageBlock[1],
    /@include text-clamp\(2\)/,
    'двухстрочный кламп возвращать нельзя: 220-символьное напоминание терял ~2.5 строки',
  )
  assert.match(
    messageBlock[1],
    /line-height: var\(--leading-normal\)/,
    'четыре строки читаются плотнее при нормальном межстрочном, а не tight',
  )
  assert.match(messageBlock[1], /overflow-wrap: anywhere/, 'длинные слова по-прежнему переносятся')

  const titleBlock = toast.match(/\.title \{([\s\S]*?)\n {2}\}/)
  assert.ok(titleBlock, 'блок .title не найден')
  assert.match(titleBlock[1], /@include text-ellipsis/, 'заголовок остаётся в одну строку и не съедает бюджет текста')

  const footBlock = toast.match(/\.foot \{([\s\S]*?)\n {4}\}/)
  assert.ok(footBlock, 'блок .state .foot не найден')
  assert.match(
    footBlock[1],
    /@include text-ellipsis/,
    'строка состояния обязана быть одной линией: иначе многошаговые тосты расползались вторым рядом и раздували блок',
  )
  assert.doesNotMatch(
    footBlock[1],
    /flex-wrap: wrap/,
    'перенос по рядам убран — именно он превращал фут в вторую строку',
  )

  const plateMobile = toast.match(/\.toast \{[\s\S]*?@include mobile \{([\s\S]*?)\n {2}\}/)
  assert.ok(plateMobile, 'мобильный блок плашки не найден')
  const plateBase = plateMobile[0].slice(0, plateMobile[0].indexOf('@include mobile'))
  assert.match(
    plateBase,
    /border-radius: var\(--radius-lg\)/,
    'строка-сообщение держит радиус панели и на мобиле',
  )
  assert.doesNotMatch(
    plateMobile[1],
    /border-radius: var\(--radius-full\)/,
    'пилюля --radius-full на мобиле убрана: тост действия читается как сообщение, а не как постер',
  )
  assert.match(
    plateBase,
    /padding: var\(--space-2\) var\(--space-3\)/,
    'паддинг строки компактнее по вертикали, оба размера из токенов',
  )
  assert.match(
    plateMobile[1],
    /&\.is-card \.copy \{ padding-block: var\(--space-1\)/,
    'дополнительное место для текста карточки',
  )
  assert.doesNotMatch(plateMobile[1], /border-radius:/)

  assert.match(
    toast,
    /\.toast \{[\s\S]*?min-height: var\(--touch-target\)[\s\S]*?border-radius: var\(--radius-lg\);/,
    'десктопная панель слева снизу держит зону касания --touch-target и --radius-lg независимо от числа строк',
  )
  assert.match(
    toast,
    /'is-card': cardToastIds\.has\(notif\.id\)/,
    'класс карточки живёт на корне плашки — у каждого тоста свой сигнал',
  )
  assert.match(toast, /new ResizeObserver\(/, 'замер происходит вне цикла рендера, колбэком наблюдателя')
  assert.match(
    toast,
    /querySelector\('\.message'\)/,
    'наблюдатель висит на .message, а не на корне блока: высота корня зависела от min-height, заголовка и фута, а не от текста',
  )
  assert.match(toast, /borderBoxSize/, 'считается border-box высота текста, трансформация появления её не искажает')
  assert.match(
    toast,
    /getComputedStyle\(entry\.target\)\.lineHeight/,
    'одна линия берётся из line-height того же элемента, поэтому 320px и 390px дают одинаковое состояние при одинаковом количестве строк',
  )
  assert.match(
    toast,
    /height > lineHeight \* 1\.5/,
    'карточкой становится только две и больше строк — множитель линии, а не пиксельный порог',
  )
  assert.doesNotMatch(
    toast,
    /measureControlToken|controlTokenHeight|is-tall|tallToastIds/,
    'пробник высоты токена и старый «высокий» класс убраны: сигнал по высоте блока не работал на мобилке',
  )
  assert.doesNotMatch(toast, /height > \d+px|\d+px < height/, 'числовых px-порогов в сравнении высоты быть не должно')
  assert.match(toast, /@click="removeNotification\(notif\.id\)"/, 'тап по-прежнему закрывает пилюлю — раскрытия по тапу нет')
})

test('toast title and state are carried by the store instead of a post-hoc patch', async () => {
  const types = await read('types/notification.types.ts')
  assert.match(
    types,
    /interface ToastNotification \{[\s\S]*?title\?: string[\s\S]*?state\?: ToastState/,
    'поля необязательные — старые вызовы toast(...) не ломаются',
  )
  assert.match(
    types,
    /type ToastOptions = \{[\s\S]*?title\?: string[\s\S]*?state\?: ToastState/,
    'opts прокидываются через тот же необязательный контракт',
  )
  assert.match(types, /type ToastStepStatus = 'done' \| 'current' \| 'upcoming'/)

  const store = await read('stores/notifications.store.ts')
  const enqueue = storeFunc(store, 'enqueueToast')
  assert.match(
    enqueue,
    /const title = item\.title\?\.trim\(\)/,
    'заголовок нормализуется на входе, пустой не превращается в строку',
  )
  assert.match(
    enqueue,
    /if \(title\) toastItem\.title = title/,
    'тост получает заголовок в момент создания, а не постфактум',
  )
  assert.match(
    enqueue,
    /if \(item\.state\?\.steps\.length\) toastItem\.state = item\.state/,
    'ряд состоянияруется только при реально переданных шагах',
  )
  const toastFn = storeFunc(store, 'toast')
  assert.match(
    toastFn,
    /title: options\.title,\s*\n\s*state: options\.state,/,
    'публичный toast прокидывает структуру в enqueueToast',
  )

  const composable = await read('composables/useNotification.ts')
  assert.doesNotMatch(
    composable,
    /decorateToast/,
    'доклейка полей после создания тоста больше не нужна',
  )
  assert.match(composable, /toast: store\.toast/, 'наружу уходит стор: он единственный владелец тоста')
  assert.match(
    composable,
    /title: notification\.title,\s*\n\s*state: notification\.state,/,
    'addNotification прокидывает структуру в стор штатным вызовом',
  )
})

test('a pushed notice shows its title over the real body, reminders included', async () => {
  const store = await read('stores/notifications.store.ts')
  const pushFn = storeFunc(store, 'push')
  assert.doesNotMatch(
    pushFn,
    /message: title \|\| message/,
    'тост не должен терять тело уведомления ради заголовка',
  )
  assert.match(
    pushFn,
    /enqueueToast\(\{[\s\S]*?title,\s*\n\s*message,/,
    'заголовок и тело едут в пилюлю раздельно',
  )

  const fire = storeFunc(store, 'fireDueReminders')
  assert.match(fire, /message: reminder\.text/, 'текст напоминания — тело, а не заголовок')
  assert.match(fire, /title: late \? 'Пропущенное напоминание' : 'Напоминание'/)
  assert.match(fire, /toast\(\{/, 'напоминание доставляется тостом без записи в ленту')

  const panel = await read('components/base/header/NotificationCenter.vue')
  const handler = panelFunc(panel, 'handlePushSignal')
  assert.doesNotMatch(handler, /pushNotification|toast\(/, 'push-сигнал обновляет только ленту')
})


test('clearance снимает только тот экземпляр, чьё значение стоит в документе', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')
  const clear = bannerFunc(banner, 'clearClearance')

  assert.match(
    banner,
    /let publishedClearance: string \| null = null/,
    'на SPA-переходе новый экземпляр монтируется раньше размонтирования старого, поэтому снимает значение только его владелец',
  )
  assert.ok(
    clear.indexOf('getPropertyValue(clearanceVar) === publishedClearance') <
      clear.indexOf('removeProperty(clearanceVar)'),
    'сравнение опубликованного значения стоит до снятия',
  )
  assert.doesNotMatch(
    banner,
    /documentElement\.style\.removeProperty\(clearanceVar\)/,
    'безусловного снятия в компоненте не осталось',
  )

  const publish = bannerFunc(banner, 'publishClearance')
  assert.ok(publish.includes('publishedClearance = next'), 'публикация закрепляет владение значением')

  const unmount = banner.slice(
    indexOfOrFailish(banner, 'onBeforeUnmount(() => {'),
    indexOfOrFailish(banner, 'function accept()'),
  )
  assert.match(unmount, /clearClearance\(\)/, 'на unmount клиренс по-прежнему чистится')
  assert.doesNotMatch(unmount, /removeProperty\(/, 'но только через защищённый clearClearance')

  assert.match(
    banner,
    /<Transition name="consent" @after-leave="dropReserve">/,
    'убранная плашка остаётся владельцем своего значения, поэтому снятие проходит',
  )
  assert.ok(bannerFunc(banner, 'dropReserve').includes('clearClearance()'))
  assert.ok(
    publish.indexOf('clearClearance()') < publish.indexOf('const bottomGap'),
    'невидимая плашка снимает клиренс до измерения',
  )
})

test('actual service worker messages reach inbox and open the correct screen on tap', async () => {
  const plugin = await read('plugins/push.client.ts')
  const panel = await read('components/base/header/NotificationCenter.vue')
  assert.match(plugin, /navigator\.serviceWorker\.addEventListener\('message', listener\)/)
  assert.match(plugin, /navigator\.serviceWorker\.removeEventListener\('message', listener\)/)
  assert.doesNotMatch(plugin, /window\.addEventListener\('message', listener\)/)
  assert.match(panel, /navigator\.serviceWorker\?\.addEventListener\('message', handlePushOpen\)/)
  assert.match(panel, /event\.data\?\.type === 'cof:open-notifications'/)
  assert.match(panel, /route\.query\.notifications !== '1'/)
})