import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'
import { pushPresentationFor } from '../server/utils/notificationPolicy.ts'

const jiti = createJiti(import.meta.url)
const { timiMomentum, generateTimiCheckIn } = await jiti.import('../server/utils/timiMomentum.ts')
const { parseGuideCheckIn } = await jiti.import('../server/utils/timiGuideCheckIn.ts')
const { guideNextStep } = await jiti.import('../server/utils/timiGuide.ts')
const now = new Date('2026-12-19T15:15:00Z')
const schedule = { atTime: '18:00', timezone: 'Europe/Moscow', weekdayMask: 127 }
const task = (id, fields) => ({ id, title: 'Не показывать: ' + id, done: false, type: 'TASK_DAY', ...fields })
const state = (tasks, completions = []) => ({ tasks: { tasks, completionLog: completions } })
const doneAt = (taskId, at = '2026-12-19T13:00:00Z') => ({ taskId, at: Date.parse(at), title: 'Не показывать', type: 'TASK_DAY' })

test('готовит факты о сроках, прогрессе и типе дела без названий', () => {
  const cases = [
    ['deadline', state([task('срок', { targetDate: '2026-12-19', targetTime: '19:00' }), task('поздно', { targetDate: '2026-12-10' })])],
    ['restart', state([task('срок', { targetDate: '2026-12-19', targetTime: '17:00' })])],
    ['win', state([task('готово', { done: true })], [doneAt('готово')])],
    ['review', state([task('сделано', { done: true })], [doneAt('сделано', '2026-12-16T13:00:00Z')]), { ...schedule, weekdayMask: 64 }],
    ['focus', state([task('один'), task('два')])],
    ['start', state([task('один')])],
  ]
  for (const [kind, data, at = schedule] of cases) {
    const guide = timiMomentum(data, now, at)
    assert.equal(guide.date, '2026-12-19')
    if (kind === 'deadline') assert.equal(guide.context.hasTimedDeadlineToday, true)
    if (kind === 'restart') assert.equal(guide.context.overdue, 1)
    if (kind === 'win') assert.equal(guide.context.completedToday, 1)
    if (kind === 'review') assert.equal(guide.context.completedLastSevenDays, 1)
    if (kind === 'focus') assert.equal(guide.context.openToday, 2)
    if (kind === 'start') assert.equal(guide.context.openToday, 1)
    assert.doesNotMatch(JSON.stringify(guide), /Не показывать/)
  }
})

test('пустая доска, общий или удалённый прогресс и переоткрытая задача не дают ложной похвалы', () => {
  const shared = task('общее', { done: true, sharedBoardIds: ['shared'] })
  const deleted = task('удалено', { done: true, deletedAt: 123 })
  assert.equal(timiMomentum(state([shared, deleted], [doneAt('общее'), doneAt('удалено')]), now, schedule), null)
  assert.equal(timiMomentum(state([]), now, schedule), null)
  assert.equal(timiMomentum(state([task('переоткрыта')], [doneAt('переоткрыта')]), now, schedule).context.completedToday, 0)
  assert.equal(timiMomentum(state([task('завтра', { targetDate: '2026-12-20' })]), now, schedule), null)
})

test('тихий сценарий не догоняет устаревшие подсказки, дата и варианты учитывают пояс', () => {
  const data = state([task('первая')])
  assert.equal(timiMomentum(data, now, { ...schedule, atTime: '18:16' }), null)
  assert.equal(timiMomentum(data, now, { ...schedule, atTime: '17:15' }), null)
  assert.equal(timiMomentum(data, now, { ...schedule, atTime: 'bad' }), null)
  assert.equal(timiMomentum(data, new Date('2026-12-19T21:15:00Z'), { ...schedule, atTime: '00:05' }).date, '2026-12-20')
  assert.equal(timiMomentum(data, now, schedule).context.timeOfDay, 'вечер')
})

test('команды поддержки используют существующий ритм и отключение', () => {
  assert.deepEqual(parseGuideCheckIn('Тими, поддерживай меня по будням в 09:00'), {
    kind: 'enable', atTime: '09:00', weekdayMask: 62, label: 'по будням',
  })
  assert.deepEqual(parseGuideCheckIn('Отключи напоминания Тими.'), { kind: 'disable' })
  assert.deepEqual(parseGuideCheckIn('Как настроить поддержку?'), { kind: 'help' })
  assert.equal(parseGuideCheckIn('Можешь меня поддержать?'), null)
})

test('поддержка и итоги в чате используют факты доски и не меняют её', () => {
  const board = {
    nowLocal: '2026-12-19T18:15',
    activeBoard: { id: 'a', name: 'Праздник' },
    boards: [{ id: 'a', stages: [{ id: 'x', title: 'Список гостей', status: 'completed' }] }],
    tasks: [{ id: 'task', title: 'Подобрать три площадки', onBoard: true }],
  }
  const support = guideNextStep('Тими, я застрял', board)
  assert.equal(support.intent, 'support')
  assert.equal(support.candidate.title, 'Подобрать три площадки')
  assert.equal(support.message, undefined)
  assert.equal(support.actions, undefined)
  const review = guideNextStep('Подведи итоги', board)
  assert.equal(review.visibleStages, 1)
  assert.equal(review.completedStages, 1)
  assert.deepEqual(review.completed, ['Список гостей'])
  assert.equal(review.actions, undefined)
})

test('планировщик использует ту же модель, передавая только признаки, и не подменяет её заготовкой', async (t) => {
  const request = []
  const old = globalThis.fetch
  t.after(() => { globalThis.fetch = old })
  let modelAnswer = { message: 'Перед звонком запиши один вопрос, на который нужно получить ответ.' }
  globalThis.fetch = async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions')
    request.push(JSON.parse(opts.body))
    return Response.json({ choices: [{ message: { content: JSON.stringify(modelAnswer) } }] })
  }
  const config = { model: 'existing-timi-model', apiKey: 'fixture-only', baseUrl: 'https://api.openai.com/v1', timeoutMs: 2000 }
  const data = state([task('Назвать нельзя', { title: 'Позвонить Марине +7 (999) 555-23-21' })])
  const guide = timiMomentum(data, now, schedule)
  assert.equal(guide.context.nextTaskType, 'общение')
  const result = await generateTimiCheckIn(config, guide.context, 'small-step')
  assert.equal(result, modelAnswer.message)
  assert.equal(request[0].model, 'existing-timi-model')
  assert.match(JSON.stringify(request[0].messages), /Один короткий, выполнимый шаг|общение/)
  assert.doesNotMatch(JSON.stringify(request[0].messages), /Марине|555-23-21|Назвать нельзя/)
  const push = pushPresentationFor('timi-guide-check-in', 'Тими · Поддержка', 'Открой уведомления COF, чтобы прочитать подсказку.')
  assert.doesNotMatch(push.body, /Перед звонком/)
  modelAnswer = { message: 'Продолжай в том же духе!' }
  assert.equal(await generateTimiCheckIn(config, guide.context, null), null)
  modelAnswer = { message: null }
  assert.equal(await generateTimiCheckIn(config, guide.context, null), null)
  modelAnswer = { message: 'Эту ссылку нельзя доставлять: https://example.test' }
  assert.equal(await generateTimiCheckIn(config, guide.context, null), null)
  modelAnswer = { message: 'Действие нельзя исполнять.', actions: [{ kind: 'deleteBoard' }] }
  assert.equal(await generateTimiCheckIn(config, guide.context, null), null)
})

test('наблюдение о времени опирается на отдельные дни и не путает общий прогресс с личным', () => {
  const personal = task('личное', { done: true })
  const shared = task('общее', { done: true, sharedBoardIds: ['board'] })
  const active = task('следующее')
  const history = ['15', '16', '17', '18'].map(day => doneAt('общее', '2026-12-' + day + 'T13:00:00Z'))
  history.push(doneAt('личное', '2026-12-17T06:00:00Z'), doneAt('личное', '2026-12-17T06:45:00Z'),
    doneAt('личное', '2026-12-18T07:00:00Z'))
  assert.equal(timiMomentum(state([personal, shared, active], history), now, schedule).context.observedCompletionPeriod, null)
  history.push(doneAt('личное', '2026-12-19T07:00:00Z'))
  assert.equal(timiMomentum(state([personal, shared, active], history), now, schedule).context.observedCompletionPeriod, 'утром')
})
