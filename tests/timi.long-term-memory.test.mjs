import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { extractStableUserFacts, parseTimiUserMemoryCommand, safeTimiUserFact } =
  await jiti.import('../server/utils/timiLongTermMemory.ts')

test('extracts only explicit enduring first-person facts', () => {
  assert.deepEqual(extractStableUserFacts('Меня зовут Сергей. Мне 25 лет. Я живу в Орле.'), {
    name: 'Сергей', age: '25', city: 'Орле',
  })
  assert.deepEqual(extractStableUserFacts('Поездка в Казань в июле. Бюджет 50 тысяч. Нужно найти отель.'), {})
  assert.deepEqual(extractStableUserFacts('Моя долгосрочная цель: развить собственный продукт.'), {
    goal: 'развить собственный продукт',
  })
})

test('explicit commands can inspect, save, update and forget supported fields', () => {
  assert.deepEqual(parseTimiUserMemoryCommand('Что ты обо мне помнишь?'), { kind: 'show' })
  assert.deepEqual(parseTimiUserMemoryCommand('Запомни: имя — Сергей'), { kind: 'save', field: 'name', value: 'Сергей' })
  assert.deepEqual(parseTimiUserMemoryCommand('Запомни: возраст — 25'), { kind: 'save', field: 'age', value: '25' })
  assert.deepEqual(parseTimiUserMemoryCommand('Запомни, что меня зовут Сергей'), { kind: 'save', field: 'name', value: 'Сергей' })
  assert.deepEqual(parseTimiUserMemoryCommand('Обнови: мне 26 лет'), { kind: 'save', field: 'age', value: '26' })
  assert.deepEqual(parseTimiUserMemoryCommand('Забудь мой город'), { kind: 'forget', field: 'city' })
  assert.equal(parseTimiUserMemoryCommand('Запомни: пароль — secret').kind, 'invalid')
  assert.equal(parseTimiUserMemoryCommand('Забудь мой стиль поддержки'), null)
})

test('rejects secrets, sensitive personal details and invalid ages', () => {
  assert.equal(safeTimiUserFact('age', '250'), null)
  assert.equal(safeTimiUserFact('name', 'sk-12345678901234567890'), null)
  assert.equal(safeTimiUserFact('profession', 'мой доход 100000 рублей'), null)
})

test('memory commands do not steal board actions and do not infer examples or private values', () => {
  for (const command of ['Обнови задачу на доске', 'Измени этап', 'Обнови цель проекта', 'Запомни: обычное время — вечером']) {
    assert.equal(parseTimiUserMemoryCommand(command), null, command)
  }
  for (const message of ['Например, меня зовут Иван', 'Я сейчас живу в Москве', 'Я живу в Москве. Это пример', 'Меня зовут Иван, телефон +79001234567', 'Я работаю над задачей']) {
    assert.deepEqual(extractStableUserFacts(message), {}, message)
  }
  assert.equal(safeTimiUserFact('name', 'ivan@example.com'), null)
  assert.equal(safeTimiUserFact('city', 'Москва, адрес Тверская 12'), null)
})

test('forget cutoff removes incomplete old turns and ordinary history cannot reintroduce durable facts', async () => {
  const { filterTimiHistoryMemory } = await jiti.import('../server/utils/timiLongTermMemory.ts')
  const history = [
    { role: 'user', content: 'Меня зовут Иван' },
    { role: 'assistant', content: 'Приятно познакомиться, Иван' },
    { role: 'user', content: 'Что дальше?' },
    { role: 'assistant', content: 'Планирование' },
    { role: 'user', content: 'Новый вопрос' },
    { role: 'assistant', content: 'Новый ответ' },
  ]
  const times = [{ index: 0, createdAt: '2026-01-01T00:00:00Z' }, { index: 2, createdAt: '2026-01-01T00:00:00Z' }, { index: 4, createdAt: '2026-01-03T00:00:00Z' }]
  assert.deepEqual(filterTimiHistoryMemory(history, times).history, history.slice(2))
  assert.deepEqual(filterTimiHistoryMemory(history, times, '2026-01-02T00:00:00Z').history, history.slice(4))
  assert.deepEqual(filterTimiHistoryMemory(history, [], '2026-01-02T00:00:00Z').history, [])
})

test('backup parsing preserves valid fact provenance and rejects malformed or unsafe facts', async () => {
  const { parseServerBackup } = await jiti.import('../server/utils/backupStorage.ts')
  const base = { version: 2, exportedAt: '2026-01-01T00:00:00Z', workspace: {}, ai: { chats: [], memory: [] } }
  const fact = { field: 'name', value: 'Анна', source: 'explicit', confidence: 1, observedAt: '2026-01-01T00:00:00.000Z' }
  const result = parseServerBackup({ ...base, ai: { ...base.ai, facts: [fact, { ...fact, field: 'city', value: 'ivan@example.com' }, { ...fact, field: 'age', value: '35', observedAt: 'not-a-date' }] } })
  assert.deepEqual(result.ai.facts, [fact])
  const legacy = parseServerBackup({ ...base, ai: { ...base.ai, memory: ['legacy'] } })
  assert.deepEqual(legacy.ai.facts, [])
})

test('combined ordinary clauses save canonical independent facts, never examples', () => {
  for (const [input, expected] of [
    ['Меня зовут Ирина и мне 28 лет', {name:'Ирина', age:'28'}],
    ['Меня зовут Ирина, мне 28 лет', {name:'Ирина', age:'28'}],
    ['Меня зовут Ирина и я живу в Орле', {name:'Ирина', city:'Орле'}],
    ['Я работаю дизайнером, мне 30 лет', {profession:'дизайнером', age:'30'}],
    ['Меня зовут Ирина и я не работаю', {name:'Ирина'}],
    ['Например. Меня зовут Ирина. Мне 28 лет.', {}],
    ['Например, меня зовут Ирина и мне 28 лет', {}],
    ['Например, меня зовут Ирина. Мне 28 лет.', {}],
    ['Представь, меня зовут Ирина и мне 28 лет', {}],
    ['Меня зовут Ирина, телефон +79001234567', {}],
    ['Я живу в Москве. Это пример', {}],
    ['Я работаю над задачей', {}],
  ]) assert.deepEqual(extractStableUserFacts(input), expected, input)
  for (const input of [
    'Запомни: меня зовут Ирина и мне 28 лет',
    'Запомни: Меня зовут Ирина. Мне 28 лет.',
    'Запомни: профессия — дизайнер, мне 30 лет',
    'Запомни: профессия — дизайнер; возраст — 30',
  ]) assert.equal(parseTimiUserMemoryCommand(input).kind, 'invalid', input)
  assert.deepEqual(parseTimiUserMemoryCommand('Запомни: профессия — дизайнер'), {kind:'save',field:'profession',value:'дизайнер'})
})
