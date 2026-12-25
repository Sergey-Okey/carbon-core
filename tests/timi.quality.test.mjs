import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { TIMI_SYSTEM_PROMPT } = await jiti.import('../server/utils/aiPrompt.ts')
const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')
const { hasStageTaskBundle, needsStageTaskBundle, needsTimiAnswerExpansion, removeTimiPreamble } = await jiti.import('../server/utils/timiResponseQuality.ts')
const opener = 'Хорошая идея! Теперь давай разберемся, как создать онлайн-опрос в Google Forms.'
const useful = 'Начни с цели опроса: выбери одно решение, которое примешь по результатам. В форме добавь три вопроса: опыт, главная проблема и готовность попробовать решение. Затем проверь её на одном человеке.'

test('quality policy is not a one-to-three-sentence limit and does not replace answers with widgets', () => {
  assert.match(TIMI_SYSTEM_PROMPT, /самодостаточный ответ/u)
  assert.match(TIMI_SYSTEM_PROMPT, /конкретная польза/u)
  assert.doesNotMatch(TIMI_SYSTEM_PROMPT, /1–3 предложения/u)
})

test('only a content-free promise requires expansion; actual advice, question and greeting pass', () => {
  const r = (message, extra = {}) => normalizeReply(JSON.stringify({ message, ...extra }))
  assert.equal(needsTimiAnswerExpansion('Помоги создать опрос', r(opener)), true)
  assert.equal(needsTimiAnswerExpansion('Да', r(opener), true), true)
  assert.equal(needsTimiAnswerExpansion('До 1000 ₽', r('Хорошая экономия!'), true), true)
  assert.equal(needsTimiAnswerExpansion('Помоги создать опрос', r(useful)), false)
  assert.equal(needsTimiAnswerExpansion('Помоги создать опрос', r(opener, { question: 'Для кого опрос?' })), false)
  assert.equal(needsTimiAnswerExpansion('Привет', r('Отлично!')), false)
})

test('empty promises trigger the existing retry only for requests without an answer or action', () => {
  const prompt = 'Составь план исследования спроса'
  const message = 'Конечно, помогу!'
  const reply = normalizeReply(JSON.stringify({ message }))
  for (const text of [message, 'Давай разберёмся.', 'Конечно! Давайте разберемся…']) {
    assert.equal(needsTimiAnswerExpansion(prompt, { ...reply, message: text }), true)
  }
  for (const extra of [
    { question: 'Кого опрашиваем?' }, { message: 'Уже есть аудитория?' },
    { message: 'Конечно, помогу! Сначала опроси трёх клиентов.' },
    { actions: [{ kind: 'createTask', payload: { title: 'Проверить спрос' } }] },
    { widget: { type: 'checklist' } }, { liveWidget: 'tasks' }, { search: 'рынок' },
  ]) assert.equal(needsTimiAnswerExpansion(prompt, { ...reply, ...extra }), false)
  for (const input of ['Привет!', 'Как дела?', 'Повтори план', 'Расскажи ещё раз']) {
    assert.equal(needsTimiAnswerExpansion(input, reply, true), false)
  }
})

test('only an unchanged substantive answer after a changed brief requires another attempt', () => {
  const reply = normalizeReply(JSON.stringify({ message: useful }))
  for (const input of ['У меня только 15 минут', 'Сократи план', 'Бюджет до 500 рублей', 'А если без рекламы?']) {
    assert.equal(needsTimiAnswerExpansion(input, reply, true, useful), true)
    assert.equal(needsTimiAnswerExpansion(input, reply, true, useful + ' Изменение.'), false)
  }
  assert.equal(needsTimiAnswerExpansion('Повтори, у меня только 15 минут', reply, true, useful), false)
  assert.equal(needsTimiAnswerExpansion('Что ты предлагал?', reply, true, useful), false)
  assert.equal(needsTimiAnswerExpansion('А если округлить?', { ...reply, message: '15 ₽' }, true, '15 ₽'), false)
})

test('a new stage and its tasks must survive normalization together', () => {
  const request = 'Добавь только в текущую доску этап Проверить погоду с одной новой задачей Выбрать дату'
  assert.equal(needsStageTaskBundle(request), true)
  assert.equal(needsStageTaskBundle('Как добавить этап с одной задачей?'), false)
  const actions = (kind, payload) => normalizeReply(JSON.stringify({ message: 'Ответ', actions: [{kind, payload}] })).actions
  assert.equal(hasStageTaskBundle(actions('createTask', {title: 'Выбрать дату'})), false)
  assert.equal(hasStageTaskBundle(actions('createMilestone', {title: 'Проверить погоду'})), false)
  assert.equal(hasStageTaskBundle(actions('createMilestone', {title: 'Проверить погоду', tasks: ['Выбрать дату']})), true)
})

test('actual text route retries the empty opener once with history; uses bounded reasoning and no unwanted writes', async t => {
  const originalFetch = globalThis.fetch
  const oldConfig = globalThis.useRuntimeConfig
  const oldEnv = { ...process.env }
  globalThis.useRuntimeConfig = () => ({ databaseUrl: '', runtimeMode: 'local', authSessionSecret: 'test-fixture-not-a-production-credential-for-signing' })
  Object.assign(process.env, { TIMI_AI_PROVIDER: '', TIMI_POLZA_API_KEY: '', POLZA_AI_API_KEY: '', AI_BASE_URL: '', OPENAI_BASE_URL: '', TIMI_AI_MODEL: 'gpt-5.4-mini', TIMI_OPENAI_API_KEY: 'test-fixture-not-a-real-key', AI_RATE_LIMIT_GUEST: '40' })
  const calls = []
  const short = 'За 15 минут успеешь отправить знакомому один вопрос о его последней покупке.'
  const step = 'Опрос'
  const withStep = text => text + '\n1. ' + step
  const responses = [opener, 'Хорошая ниша! Хорошо. ' + useful, useful, useful, short]
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), 'https://api.openai.com/v1/chat/completions')
    const request = JSON.parse(options.body)
    calls.push(request)
    const message = responses.shift()
    if (request.tool_choice?.function?.name === 'submit_timi_result') {
      const args = {
        message, question: '', options: [], search: '', name: '', branch: '', write: 'none',
        stages: [{ title: step, description: '', tasks: [], parent: -1 }],
      }
      return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [
        { id: 'fixture', type: 'function', function: { name: 'submit_timi_result', arguments: JSON.stringify(args) } },
      ] } }] })
    }
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ message, actions: [] }) } }] })
  }
  t.after(() => {
    globalThis.fetch = originalFetch
    globalThis.useRuntimeConfig = oldConfig
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key]
    Object.assign(process.env, oldEnv)
  })
  const { default: handler } = await jiti.import('../server/api/ai/act.post.ts')
  const app = createApp()
  app.use('/act', handler)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const endpoint = `http://127.0.0.1:${server.address().port}/act`
  const send = async (text, previous = 'Каким способом?') => {
    const response = await originalFetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, history: [{ role: 'user', text: 'Хочу проверить спрос' }, { role: 'assistant', text: previous }] }) })
    assert.equal(response.status, 200)
    return response.json()
  }
  const result = await send('Помоги создать опрос')
  assert.equal(calls.length, 2)
  assert.equal(result.reply.message, useful)
  assert.deepEqual(result.reply.actions, [])
  assert.ok(calls.every(call => call.reasoning_effort === 'low' && call.max_completion_tokens === 4000))
  assert.match(JSON.stringify(calls[1].messages), /Каким способом\?/u)
  assert.match(JSON.stringify(calls[1].messages), /Выполни исходную просьбу сейчас/u)
  await send('Составь план исследования спроса')
  assert.equal(calls.length, 3)
  assert.equal(calls[2].reasoning_effort, 'medium')
  assert.equal(calls[2].max_completion_tokens, 24_576)
  const updated = await send('У меня только 15 минут', withStep(useful))
  assert.equal(calls.length, 5)
  assert.ok(calls.slice(2).every(call => call.tools[0].function.strict))
  assert.equal(updated.reply.message, withStep(short))
  assert.deepEqual(updated.reply.actions, [])
  assert.equal(updated.demoQuota.remaining, 0)
})

test('stock praise is not an answer; only a standalone preamble is removed from useful text', () => {
  const r = (message, extra = {}) => normalizeReply(JSON.stringify({ message, ...extra }))
  for (const message of ['Хорошая ниша!', 'Хорошо.', 'Отлично! Хорошая идея!', 'Хорошая идея, давай обсудим запуск.']) {
    assert.equal(needsTimiAnswerExpansion('Пикник в субботу', r(message)), true, message)
  }
  assert.equal(removeTimiPreamble('С чего начать?', r('Хорошая ниша! Хорошо. ' + useful)).message, useful)
  assert.equal(removeTimiPreamble('С чего начать?', r('Хорошо, сначала спроси клиента о последней покупке.')).message, 'Сначала спроси клиента о последней покупке.')
  assert.equal(removeTimiPreamble('Какая ниша подходит?', r('Хорошая ниша снижает стоимость первого теста.')).message, 'Хорошая ниша снижает стоимость первого теста.')
  assert.equal(removeTimiPreamble('Напиши письмо клиенту', r('Хорошо! Встречаемся в пятницу.')).message, 'Хорошо! Встречаемся в пятницу.')
  assert.equal(needsTimiAnswerExpansion('Напиши письмо клиенту', r('Хорошо!')), true)
  const question = r('Хорошо!', { question: 'Какой срок ты обещал клиенту?' })
  assert.equal(removeTimiPreamble('Поговори со мной о сроках', question).message, '')
  assert.equal(removeTimiPreamble('Поговори со мной о сроках', question).question, question.question)
})

test('Timi responds naturally, changes topic, verifies uncertain facts and never loops a delegated choice', () => {
  const r = (message, extra = {}) => normalizeReply(JSON.stringify({message, ...extra}))
  assert.match(TIMI_SYSTEM_PROMPT, /люб[ыа-яё]+ уместными эмодзи/u)
  assert.match(TIMI_SYSTEM_PROMPT, /Не выдумывай себе биографию/u)
  assert.match(TIMI_SYSTEM_PROMPT, /явно запрошенного поиска или проверки внешних сведений/u)
  assert.match(TIMI_SYSTEM_PROMPT, /Текущая просьба важнее выбранного режима/u)
  assert.match(TIMI_SYSTEM_PROMPT, /Не повторяй тот же вопрос/u)
  const question = r('Хорошо!', { question: 'Ты про какую сову?' })
  assert.equal(needsTimiAnswerExpansion('Ты мне скажи', question, true, 'Ты про какую сову?'), true)
  assert.equal(needsTimiAnswerExpansion('Да', r('Ты про какую сову?'), true, 'Ты про какую сову?'), true)
  assert.equal(needsTimiAnswerExpansion('Просто ответь', r('Конечно! 😊')), true)
  assert.equal(needsTimiAnswerExpansion('Привет', r('😊')), false)
  assert.equal(needsTimiAnswerExpansion('Ты мне скажи', r('Я бы выбрал этот вариант: он проще и дешевле. 😊')), false)
  assert.equal(needsTimiAnswerExpansion('Поищи, кто это', r('Проверю', { search: 'название персонажа' })), false)
})
