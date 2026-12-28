import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { TIMI_SYSTEM_PROMPT } = await jiti.import('../server/utils/aiPrompt.ts')
const { guideNextStep } = await jiti.import('../server/utils/timiGuide.ts')

const board = {
  nowLocal: '2026-12-28T08:00',
  activeBoard: { id: 'a', name: 'Учебный пример' },
  boards: [{ id: 'a', name: 'Учебный пример', stages: [
    { id: 'open', title: 'Начать', status: 'active' },
    { id: 'later', title: 'Практика', status: 'pending' },
  ] }],
  planning: { activeStages: ['open'], partial: true, dependencies: [['open', 'later']] },
  tasks: [{ id: 'later-task', title: 'Практика', stageIds: ['later'], archived: true }],
}

test('personal reflection uses relevant evidence, not unsolicited board statistics', () => {
  assert.match(TIMI_SYSTEM_PROMPT, /Активная доска — лишь часть контекста, а не характеристика личности/u)
  assert.match(TIMI_SYSTEM_PROMPT, /связывай гипотезу с конкретным примером/u)
  assert.match(TIMI_SYSTEM_PROMPT, /один раз простыми словами/u)
  assert.match(TIMI_SYSTEM_PROMPT, /Не сокращай запрошенные планы и готовые тексты/u)
  assert.equal(guideNextStep('Какие у меня слабые стороны?', board), null)
  assert.equal(guideNextStep('Покажи статистику', board).intent, 'analytics')
  assert.equal(guideNextStep('Дай подробный отчёт', board).intent, 'analytics')
})

test('actual Timi text handler sends concise guidance to the provider, preserves requested detail and read-only routing', async t => {
  const originalFetch = globalThis.fetch
  const oldConfig = globalThis.useRuntimeConfig
  const oldEnv = { ...process.env }
  globalThis.useRuntimeConfig = () => ({ databaseUrl: '', runtimeMode: 'local', authSessionSecret: 'test-fixture-not-a-production-credential-for-signing' })
  Object.assign(process.env, { TIMI_AI_PROVIDER: '', TIMI_POLZA_API_KEY: '', POLZA_AI_API_KEY: '', AI_BASE_URL: '', OPENAI_BASE_URL: '', TIMI_AI_MODEL: 'gpt-5.4-mini', TIMI_OPENAI_API_KEY: 'test-fixture-not-a-real-key', AI_RATE_LIMIT_GUEST: '40' })
  const calls = []
  const answers = [
    'Похоже, сложнее всего начать. Ты сам говорил, что часто откладываешь первый шаг. Попробуй выделять на него 10 минут.',
    'Видимый план пока без открытого следующего шага. Вынеси ближайшую задачу из архива.',
    'В выборке видны два этапа.\n\n- Активный этап без задач.\n- Следующий этап ожидает.\n\nЭто неполные данные; итоговый процент не считаю.',
  ]
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), 'https://api.openai.com/v1/chat/completions')
    const request = JSON.parse(options.body)
    const message = answers[calls.length]
    calls.push(request)
    assert.ok(message, 'unexpected additional model call')
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ message, actions: [], question: null, options: [] }) } }] })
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
  const send = async (text, history = []) => {
    const response = await originalFetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, history, snapshot: board }) })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(body.reply.actions, [])
    assert.equal(body.reply.question, null)
    return body.reply.message
  }
  assert.equal(await send('Какие у меня слабые стороны?', [{ role: 'user', text: 'Часто откладываю первый шаг.' }, { role: 'assistant', text: 'Понял.' }]), answers[0])
  assert.equal(calls.length, 1)
  assert.match(JSON.stringify(calls[0].messages), /Активная доска — лишь часть контекста/u)
  assert.match(JSON.stringify(calls[0].messages), /Часто откладываю первый шаг/u)
  assert.doesNotMatch(JSON.stringify(calls[0].messages), /Ниже рассчитанные показатели запрошенной области/u)
  assert.equal(await send('Покажи статистику'), answers[1])
  assert.equal(calls.length, 2)
  const brief = JSON.stringify(calls[1].messages)
  assert.match(brief, /один-два значимых вывода/u)
  assert.match(brief, /Не перечисляй все счётчики/u)
  assert.match(brief, /Никаких изменений на доске/u)
  assert.equal(await send('Дай подробный отчёт'), answers[2])
  assert.equal(calls.length, 3)
  const detail = JSON.stringify(calls[2].messages)
  assert.match(detail, /Если просит отчёт, подробную статистику или сравнение/u)
  assert.match(detail, /не выводи итоговый процент завершения/u)
})

test('protocol keeps paragraph breaks, nested lists and headings while removing internal task labels', async () => {
  const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')
  const message = '## Итог\r\n\r\n**Следующий шаг:** выбрать задачу (TASK_DAY).\r\n\r\n- Первый пункт\r\n  - Вложенный пункт\r\n\r\n> Важный вывод.'
  const reply = normalizeReply(JSON.stringify({ message, actions: [] }))
  assert.equal(reply.message, '## Итог\n\n**Следующий шаг:** выбрать задачу.\n\n- Первый пункт\n  - Вложенный пункт\n\n> Важный вывод.')
  assert.deepEqual(reply.actions, [])
})
