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
