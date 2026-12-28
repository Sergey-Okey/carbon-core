import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { selectContextWidget: widget, parseContextWidget, shouldRenderSummaryWidget } = await jiti.import('../server/utils/timiContextWidget.ts')
const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')
test('контекстные виджеты появляются по просьбе или по теме разговора, но не как меню', () => {
  assert.equal(widget('Тими, покажи календарь', null, [], true), 'calendar')
  assert.equal(widget('Что сделать сегодня первым?', 'tasks', [], true), 'tasks')
  assert.equal(widget('А можно подробнее?', 'habits', ['Мне нужны привычки на неделю'], true), 'habits')
  assert.equal(widget('Привет, как дела?', 'tasks', ['Покажи задачи'], true), null)
  assert.equal(widget('Как приготовить суп?', 'tasks', [], true), null)
  assert.equal(widget('Покажи календарь, но только текст', 'calendar', [], true), null)
  assert.equal(widget('Покажи календарь', 'calendar', [], false), null)
  assert.equal(parseContextWidget('files'), null)
  assert.equal(normalizeReply('{"message":"Показываю","liveWidget":"stats"}').liveWidget, 'stats')
  assert.equal(shouldRenderSummaryWidget('Спасибо!'), false)
  assert.equal(shouldRenderSummaryWidget('Покажи мои напоминания'), true)
})

test('generic live widget cannot silently replace an explicitly different scope', () => {
  for (const [q, proposal, history] of [
    ['Покажи задачи на завтра', null, []], ['Покажи просроченные задачи', null, []],
    ['Покажи открытые задачи', null, []], ['Покажи задачи на доске Бизнес', 'tasks', []],
    ['А на завтра', 'tasks', ['Покажи задачи']], ['Покажи календарь на завтра', 'calendar', []],
    ['Покажи статистику по доске Бизнес', 'stats', []], ['Покажи это', 'tasks', ['Покажи задачи на завтра']],
    ['Покажи задачи по всем доскам', 'tasks', []], ['Покажи статистику за 30 дней', 'stats', []],
    ['Покажи статистику за 5 дней', 'stats', []],
  ]) assert.equal(widget(q, proposal, history, true), null, q)
  for (const [q, proposal, history, expected] of [
    ['Покажи задачи', 'tasks', [], 'tasks'], ['Покажи задачи на сегодня', null, [], 'tasks'],
    ['Покажи календарь', null, [], 'calendar'], ['Покажи календарь на сегодня', 'calendar', [], 'calendar'],
    ['А можно подробнее?', 'habits', ['Мне нужны привычки на неделю'], 'habits'],
    ['Покажи это', 'tasks', ['Покажи календарь', 'Что сделать сегодня первым?'], 'tasks'],
    ['Покажи статистику за 7 дней', 'stats', [], 'stats'],
  ]) assert.equal(widget(q, proposal, history, true), expected, q)
})
