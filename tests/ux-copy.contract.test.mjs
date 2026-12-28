import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'

const root = new URL('../', import.meta.url)
const read = path => readFile(new URL(path, root), 'utf8')

test('public auth email copy acknowledges the request without asserting an account exists or delivery succeeded', async () => {
  const panel = await read('components/auth/AuthPanel.vue')
  for (const [name, next] of [
    ['resendEmailVerification', 'requestPasswordReset'],
    ['requestPasswordReset', 'confirmPasswordReset'],
  ]) {
    const start = panel.indexOf('async function ' + name)
    const end = panel.indexOf('async function ' + next, start)
    assert.ok(start >= 0 && end > start)
    const body = panel.slice(start, end)
    assert.doesNotMatch(body, /response\.sent|письмо.*уже отправлено|Новый код отправлен/)
    assert.match(body, /Запрос принят/)
    assert.match(body, /«Спам»/)
  }
  assert.doesNotMatch(panel, /Код отправлен на|Мы отправили код подтверждения/)
  assert.match(panel, /Если кода нет, запросите новый/)
})

test('plans describe Timi only in premium copy without changing free quota', async () => {
  const [plans, fog, quota, endpoint] = await Promise.all([
    read('components/base/SubscriptionPlans.vue'), read('components/ui/feedback/SubscriptionFog.vue'),
    read('server/utils/timiDemoQuota.ts'), read('server/api/ai/demo-quota.get.ts')
  ])
  const free = plans.slice(plans.indexOf('const freeFeatures'), plans.indexOf('const premiumFeatures'))
  const paid = plans.slice(plans.indexOf('const premiumFeatures'), plans.indexOf('const activeLabel'))
  assert.match(quota, /const limit = 3\b/)
  assert.match(quota, /const windowMs = 3 \* 60 \* 60 \* 1000/)
  assert.match(endpoint, /remaining: null/)
  assert.doesNotMatch(free, /Тими/)
  assert.match(paid, /Умный ассистент Тими/)
  assert.doesNotMatch(paid, /голос и фото|без базового лимита/)
  assert.match(fog, /href="\/subscription">Сравнить тарифы</)
})

test('workspace reset warning includes calendar and preference loss', async () => {
  const [settings, empty] = await Promise.all([
    read('components/settings/SettingsPanel.vue'), read('utils/emptyWorkspace.ts')
  ])
  assert.match(empty, /useCalendarEventsStore\(\)\.\$patch\(\{ events: \[\], \.\.\.\(options\.foreignWorkspace \? \{ calendarReminderLinks: \[\] \} : \{\}\) \}\)/)
  assert.match(empty, /if \(!options\.keepInbox\) useNotificationsStore\(\)\.clearLocalInbox\(\)/)
  assert.doesNotMatch(empty, /useNotificationsStore\(\)\.clearInbox\(\)/, 'local workspace reset must never delete server notification history')
  assert.match(settings, /includePrefs: true/)
  assert.match(settings, /Удалит задачи, доски, события календаря, теги, награды, уведомления и прогресс\. Сбросит настройки\./)
  assert.match(settings, /Удалить задачи, доски, события календаря, теги, награды, уведомления и прогресс и сбросить настройки\?/)
})
